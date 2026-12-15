import type { Request, Response } from "express";
import { identityCleared } from "../../shared/identity";
import { audit } from "../../shared/audit";
import { hasRole } from "../../shared/auth";
import { prisma } from "../../shared/db";
import { readPosition } from "../../shared/gps";
import { destroyPhoto, isGenuineUpload, uploadSignature } from "../../shared/cloudinary";
import { photosConnected } from "../../shared/env";
import { HttpError, badRequest, conflict, forbidden, notFound } from "../../shared/errors";
import { listingRef } from "../../shared/format";
import { idParam, int, oneOf, str } from "../../shared/input";
import { notifyAdmins } from "../../shared/notify";
import { privateFiles, privateUpload, removePrivateFile, savePrivateFile } from "../../shared/privateFiles";
import { toast, type Toast } from "../../shared/toast";
import QRCode from "qrcode";
import { env } from "../../shared/env";
import { newPropertyCode, parseListing, parseProperty, parseTerms, photoOrder, setListingStatus, toPhotos } from "./listing";

// A landlord's or agent's own properties: create, edit, set terms, submit for review,
// pause and resume. Every property has exactly one listing.

// The documents that prove ownership (landlord) or authority to let (agent).
const EVIDENCE_TYPES = {
  OWNERSHIP: ["CERTIFICATE_OF_OCCUPANCY", "DEED_OF_ASSIGNMENT", "GOVERNORS_CONSENT", "SURVEY_PLAN", "OTHER"],
  MANDATE: ["LETTER_OF_AUTHORITY", "MANAGEMENT_AGREEMENT", "POWER_OF_ATTORNEY", "OTHER"],
} as const;

// What the lister may do to a listing's availability, and from which states.
const AVAILABILITY = {
  PAUSE: { from: ["LIVE"], to: "PAUSED" },
  RESUME: { from: ["PAUSED", "OCCUPIED"], to: "LIVE" },
  MARK_OCCUPIED: { from: ["LIVE", "PAUSED"], to: "OCCUPIED" },
} as const;


const MAX_PHOTOS = 12;
const MAX_DOCUMENTS = 6;
const photoFolder = (listingId: string) => `rentrust/listings/${listingId}`;

const propertyInclude = {
  listing: {
    include: {
      terms: { orderBy: { version: "desc" as const } },
      interests: { select: { status: true } },
      photos: { orderBy: photoOrder },
    },
  },
};

// Loads the property in the URL, and refuses if it isn't the signed-in user's.
async function loadOwn(req: Request) {
  const property = await prisma.property.findUnique({ where: { id: idParam(req) }, include: propertyInclude });
  if (!property) throw notFound("Property not found");
  if (property.listerId !== req.user!.id) throw forbidden();
  return property;
}

type Loaded = Awaited<ReturnType<typeof loadOwn>>;

// The property as the lister sees it: listing, terms history, interest counts and document check.
async function view(property: Loaded) {
  const verification = await prisma.verification.findFirst({
    where: { subjectType: "PROPERTY", subjectId: property.id },
    orderBy: { createdAt: "desc" },
    select: { kind: true, status: true, data: true, createdAt: true, reviewNote: true },
  });
  const { interests, photos, ...listing } = property.listing!;
  const interestCounts: Record<string, number> = {};
  for (const { status } of interests) interestCounts[status] = (interestCounts[status] ?? 0) + 1;
  return {
    ...property,
    listing: { ...listing, ref: listingRef(listing.ref), interestCounts, photos: toPhotos(photos) },
    photosEnabled: photosConnected,
    verification,
    documents: await privateFiles("PROPERTY_EVIDENCE", property.id),
  };
}

// Most handlers end the same way: reload the property and send it back, with an optional toast.
async function sendProperty(req: Request, res: Response, message?: Toast) {
  res.json({ property: await view(await loadOwn(req)), toast: message });
}

export async function listMine(req: Request, res: Response) {
  const properties = await prisma.property.findMany({
    where: { listerId: req.user!.id },
    include: propertyInclude,
    orderBy: { createdAt: "desc" },
  });
  res.json({ properties: await Promise.all(properties.map(view)) });
}

export async function getOne(req: Request, res: Response) {
  await sendProperty(req, res);
}

export async function create(req: Request, res: Response) {
  const user = req.user!;
  const body = req.body ?? {};
  const property = parseProperty(body.property ?? {});
  const listing = parseListing(body.listing ?? {});
  const terms = parseTerms(body.terms);

  const created = await prisma.$transaction(async (tx) => {
    const p = await tx.property.create({
      data: {
        ...property,
        code: newPropertyCode(),
        listerId: user.id,
        listedAs: hasRole(user, "AGENT") ? "AGENT" : "OWNER",
        listing: { create: { ...listing, terms: { create: { version: 1, content: terms } } } },
      },
      include: propertyInclude,
    });
    await audit(tx, { actorId: user.id, action: "property.created", entityType: "Property", entityId: p.id });
    return p;
  });
  res.status(201).json({ property: await view(created) });
}

// Details can change only while the listing is a draft; live listings go back through review.
export async function update(req: Request, res: Response) {
  const property = await loadOwn(req);
  if (property.listing!.status !== "DRAFT") {
    throw conflict("Only draft listings can be edited. Pause it and contact RENTrust to change a live listing.");
  }
  const body = req.body ?? {};
  const propertyData = parseProperty(body.property ?? {});
  const listingData = parseListing(body.listing ?? {});

  await prisma.$transaction(async (tx) => {
    await tx.property.update({ where: { id: property.id }, data: propertyData });
    await tx.listing.update({ where: { id: property.listing!.id }, data: listingData });
    await audit(tx, { actorId: req.user!.id, action: "property.updated", entityType: "Property", entityId: property.id });
  });
  await sendProperty(req, res);
}

// Terms are never edited: every change writes the next version. Renters who accepted an older
// version keep that record; new interest needs the current one.
export async function updateTerms(req: Request, res: Response) {
  const { listing } = await loadOwn(req);
  if (listing!.status === "SUSPENDED") throw conflict("This listing is suspended");
  const content = parseTerms(req.body);
  const version = (listing!.terms[0]?.version ?? 0) + 1;

  await prisma.$transaction(async (tx) => {
    const terms = await tx.landlordTerms.create({ data: { listingId: listing!.id, version, content } });
    await audit(tx, {
      actorId: req.user!.id,
      action: "terms.version_created",
      entityType: "LandlordTerms",
      entityId: terms.id,
      after: { listing: listingRef(listing!.ref), version },
    });
  });
  await sendProperty(req, res);
}

// The ownership or mandate evidence: the document type, its reference, and at least one uploaded
// copy, so the reviewer has the document itself in front of them.
async function evidenceFrom(body: any, propertyId: string, kind: "OWNERSHIP" | "MANDATE") {
  const documents = await prisma.privateFile.count({ where: { purpose: "PROPERTY_EVIDENCE", subjectId: propertyId } });
  if (!documents) throw badRequest("Upload a copy of the document first (a photo or a PDF)");
  return {
    documentType: oneOf(body.documentType, "Document type", EVIDENCE_TYPES[kind]),
    reference: str(body.reference, "Document reference", { max: 120 }),
    notes: str(body.notes, "Notes", { max: 500, optional: true }),
    documentCount: documents,
  };
}

// Sends a draft listing to RENTrust for review. The first time, the property's ownership or
// mandate documents go with it.
export async function submit(req: Request, res: Response) {
  const user = req.user!;
  const property = await loadOwn(req);
  const listing = property.listing!;
  if (listing.status !== "DRAFT") throw conflict("This listing has already been submitted");
  if (!identityCleared(user)) throw badRequest("Your own identity check must be verified before you list");
  if (property.lat === null) throw badRequest("Pin the property's location first: stand at the property and use your phone's GPS.", "PIN_REQUIRED");

  const kind = property.listedAs === "AGENT" ? "MANDATE" : "OWNERSHIP";
  const alreadyChecked = property.verificationStatus === "VERIFIED" || property.verificationStatus === "PENDING";
  const evidence = alreadyChecked ? null : await evidenceFrom(req.body ?? {}, property.id, kind);

  await prisma.$transaction(async (tx) => {
    if (evidence) {
      const v = await tx.verification.create({
        data: { subjectType: "PROPERTY", subjectId: property.id, kind, provider: "RENTrust review (test)", data: evidence, submittedById: user.id },
      });
      await tx.property.update({ where: { id: property.id }, data: { verificationStatus: "PENDING" } });
      await audit(tx, { actorId: user.id, action: "verification.submitted", entityType: "Verification", entityId: v.id, after: { kind } });
    }
    await setListingStatus(tx, { listing, to: "PENDING_REVIEW", action: "submitted", actorId: user.id, data: { reviewNote: null } });
    await notifyAdmins(tx, {
      event: "listing.submitted",
      title: `${listingRef(listing.ref)} is waiting for review`,
      body: `${property.title}, ${property.area}. ${evidence ? "Property documents need checking too." : ""}`.trim(),
      path: evidence ? "/checks" : "/listings",
      relatedType: "Listing",
      relatedId: listing.id,
    });
  });
  await sendProperty(req, res, toast.success(`${listingRef(listing.ref)} sent to RENTrust for review`));
}

export async function setAvailability(req: Request, res: Response) {
  const listing = (await loadOwn(req)).listing!;
  const action = oneOf(req.body?.action, "action", ["PAUSE", "RESUME", "MARK_OCCUPIED"] as const);
  const { from, to } = AVAILABILITY[action];
  if (!(from as readonly string[]).includes(listing.status)) {
    throw conflict(`Can't do that while the listing is ${listing.status.toLowerCase().replace("_", " ")}`);
  }
  await prisma.$transaction((tx) => setListingStatus(tx, { listing, to, action: action.toLowerCase(), actorId: req.user!.id }));
  await sendProperty(req, res, toast.info(`${listingRef(listing.ref)} is now ${to.toLowerCase()}`));
}

// ---------- Photos ----------
// Photos change only while the listing is a draft, like its other details: a live listing's
// photos are part of what RENTrust reviewed.

function assertPhotosEditable(property: Loaded) {
  if (!photosConnected) throw new HttpError(503, "Photo uploads aren't set up yet", "PHOTOS_OFF");
  if (property.listing!.status !== "DRAFT") throw conflict("Photos can be changed only while the listing is a draft.");
}

function loadPhoto(property: Loaded, req: Request) {
  const photo = property.listing!.photos.find((p) => p.id === idParam(req, "photoId"));
  if (!photo) throw notFound("Photo not found");
  return photo;
}

// Step 1 of an upload: a signature that lets the browser send one photo straight to Cloudinary.
export async function photoUpload(req: Request, res: Response) {
  const property = await loadOwn(req);
  assertPhotosEditable(property);
  if (property.listing!.photos.length >= MAX_PHOTOS) throw conflict(`A listing can have up to ${MAX_PHOTOS} photos.`);
  res.json(uploadSignature(photoFolder(property.listing!.id)));
}

// Step 2: save the photo, once Cloudinary's reply proves the upload is real and in this listing's folder.
export async function addPhoto(req: Request, res: Response) {
  const property = await loadOwn(req);
  assertPhotosEditable(property);
  const listing = property.listing!;
  const body = req.body ?? {};
  const publicId = str(body.publicId, "publicId", { max: 300 });
  const version = int(body.version, "version", { min: 1 })!;
  const signature = str(body.signature, "signature", { max: 100 });
  if (!publicId.startsWith(photoFolder(listing.id) + "/") || !isGenuineUpload({ publicId, version, signature })) {
    throw badRequest("That upload couldn't be checked. Try adding the photo again.");
  }
  if (listing.photos.length >= MAX_PHOTOS) throw conflict(`A listing can have up to ${MAX_PHOTOS} photos.`);

  await prisma.$transaction(async (tx) => {
    const photo = await tx.listingPhoto.create({
      data: {
        listingId: listing.id,
        publicId,
        version,
        width: int(body.width, "width", { optional: true }),
        height: int(body.height, "height", { optional: true }),
        position: (listing.photos.at(-1)?.position ?? -1) + 1,
      },
    });
    await audit(tx, { actorId: req.user!.id, action: "listing.photo_added", entityType: "Listing", entityId: listing.id, after: { photoId: photo.id, publicId } });
  });
  await sendProperty(req, res);
}

export async function makeCover(req: Request, res: Response) {
  const property = await loadOwn(req);
  assertPhotosEditable(property);
  const photo = loadPhoto(property, req);
  const first = property.listing!.photos[0];
  await prisma.$transaction(async (tx) => {
    await tx.listingPhoto.update({ where: { id: photo.id }, data: { position: first.position - 1 } });
    await audit(tx, { actorId: req.user!.id, action: "listing.photo_cover", entityType: "Listing", entityId: property.listing!.id, after: { photoId: photo.id } });
  });
  await sendProperty(req, res, toast.success("Cover photo updated"));
}

export async function removePhoto(req: Request, res: Response) {
  const property = await loadOwn(req);
  assertPhotosEditable(property);
  const photo = loadPhoto(property, req);
  await prisma.$transaction(async (tx) => {
    await tx.listingPhoto.delete({ where: { id: photo.id } });
    await audit(tx, { actorId: req.user!.id, action: "listing.photo_removed", entityType: "Listing", entityId: property.listing!.id, before: { photoId: photo.id, publicId: photo.publicId } });
  });
  await destroyPhoto(photo.publicId);
  await sendProperty(req, res, toast.info("Photo removed"));
}


// ---------- Location and code ----------

function pinFrom(body: any) {
  const { lat, lng, accuracyM } = readPosition(body);
  return { lat, lng, pinAccuracyM: accuracyM, pinnedAt: new Date() };
}

// The lister pins the property with their phone's GPS while standing at it. Like other details,
// the pin changes only while the listing is a draft; an officer's check-in later confirms it.
export async function setLocation(req: Request, res: Response) {
  const property = await loadOwn(req);
  if (property.listing!.status !== "DRAFT") throw conflict("The location can change only while the listing is a draft.");
  const pin = pinFrom(req.body);
  await prisma.$transaction(async (tx) => {
    await tx.property.update({ where: { id: property.id }, data: { ...pin, locationVerifiedAt: null } });
    await audit(tx, {
      actorId: req.user!.id,
      action: "property.pinned",
      entityType: "Property",
      entityId: property.id,
      before: property.lat === null ? undefined : { lat: property.lat, lng: property.lng },
      after: { lat: pin.lat, lng: pin.lng, accuracyM: pin.pinAccuracyM },
    });
  });
  await sendProperty(req, res, toast.success("Location pinned"));
}

// The property's QR code, for a sign or sticker at the property. Scanning it opens the listing in
// RENTrust (after sign-in). Only for live listings: a draft has nothing to open yet.
export async function qrCode(req: Request, res: Response) {
  const property = await loadOwn(req);
  if (property.listing!.status !== "LIVE") throw conflict("The QR code is ready once the listing is live.");
  const url = `${env.clientUrl}/p/${property.code}`;
  const colors = { dark: "#0e3b61", light: "#ffffff" };
  res.json({
    code: property.code,
    url,
    svg: await QRCode.toString(url, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: colors }),
    png: await QRCode.toDataURL(url, { margin: 2, width: 1024, errorCorrectionLevel: "M", color: colors }),
  });
}

// ---------- Ownership and mandate documents ----------
// Private files: only the lister and RENTrust staff see them. They can change until RENTrust
// starts checking them, and again if the check is sent back.

async function loadForDocuments(req: Request) {
  const property = await loadOwn(req);
  if (property.verificationStatus === "PENDING" || property.verificationStatus === "VERIFIED") {
    throw conflict("These documents are being checked or already verified, so they can't change now.");
  }
  return property;
}

export async function documentUpload(req: Request, res: Response) {
  const property = await loadForDocuments(req);
  res.json(privateUpload("PROPERTY_EVIDENCE", property.id));
}

export async function addDocument(req: Request, res: Response) {
  const property = await loadForDocuments(req);
  const count = await prisma.privateFile.count({ where: { purpose: "PROPERTY_EVIDENCE", subjectId: property.id } });
  if (count >= MAX_DOCUMENTS) throw conflict(`Add up to ${MAX_DOCUMENTS} documents.`);
  await prisma.$transaction((tx) => savePrivateFile(tx, { purpose: "PROPERTY_EVIDENCE", subjectId: property.id, uploadedById: req.user!.id, body: req.body }));
  await sendProperty(req, res, toast.success("Document added"));
}

export async function removeDocument(req: Request, res: Response) {
  const property = await loadForDocuments(req);
  await removePrivateFile({ purpose: "PROPERTY_EVIDENCE", subjectId: property.id, fileId: idParam(req, "fileId"), actorId: req.user!.id });
  await sendProperty(req, res, toast.info("Document removed"));
}
