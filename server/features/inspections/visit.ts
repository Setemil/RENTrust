import type { Request, Response } from "express";
import { audit } from "../../shared/audit";
import { prisma } from "../../shared/db";
import { badRequest, conflict, forbidden } from "../../shared/errors";
import { distanceM, readPosition } from "../../shared/gps";
import { idParam, note, oneOf } from "../../shared/input";
import { notifyAdmins } from "../../shared/notify";
import { privateUpload, removePrivateFile, savePrivateFile } from "../../shared/privateFiles";
import { toast } from "../../shared/toast";
import { transitionInspection } from "./status";
import { tell } from "./tell";
import { CHECKLIST, MATCH_RADIUS_M, inspectionView, load } from "./view";

// The officer's side of an inspection: accept or decline the time, check in at the property with
// GPS, take photos, and file the report.

const MAX_PHOTOS = 12;

// Loads the inspection and makes sure the signed-in officer is the one assigned to it.
async function forOfficer(req: Request) {
  const inspection = await load(idParam(req));
  if (inspection.officerId !== req.user!.id) throw forbidden("This inspection isn't assigned to you");
  return inspection;
}

async function sendBack(res: Response, id: string, message: string) {
  res.json({ inspection: await inspectionView(await load(id), "officer"), toast: toast.success(message) });
}

export async function confirm(req: Request, res: Response) {
  const i = await forOfficer(req);
  await prisma.$transaction(async (tx) => {
    await transitionInspection(tx, { inspectionId: i.id, from: "ASSIGNED", to: "CONFIRMED", actorId: req.user!.id });
    await tell(tx, [i.requestedById, i.property.listerId], i.id, {
      event: "inspection.confirmed",
      title: `Inspection of ${i.property.title} confirmed`,
      body: "The officer confirmed the time. The landlord should make sure someone can let them in.",
      email: true,
    });
  });
  await sendBack(res, i.id, "Inspection confirmed");
}

// The officer can't make it: the inspection goes back to staff to assign again.
export async function decline(req: Request, res: Response) {
  const i = await forOfficer(req);
  const reason = note(req.body?.reason, "Reason");
  if (!reason) throw badRequest("Say why you can't take it, so staff can reassign it well");
  await prisma.$transaction(async (tx) => {
    await transitionInspection(tx, {
      inspectionId: i.id,
      from: ["ASSIGNED", "CONFIRMED"],
      to: "REQUESTED",
      actorId: req.user!.id,
      reason,
      data: { officerId: null, scheduledFor: null },
    });
    await notifyAdmins(tx, {
      event: "inspection.declined",
      title: `Officer declined the inspection of ${i.property.title}`,
      body: `Reason: ${reason}. Assign another officer.`,
      path: "/inspections",
      relatedType: "Inspection",
      relatedId: i.id,
    });
  });
  res.json({ inspection: null, toast: toast.info("Inspection handed back to RENTrust") });
}

// The visit starts with a GPS check-in. Close enough to the lister's pin, it confirms the
// property's location; further away, the visit still goes ahead and the distance is recorded.
export async function checkIn(req: Request, res: Response) {
  const i = await forOfficer(req);
  const here = readPosition(req.body);
  const p = i.property;
  const distance = p.lat !== null && p.lng !== null ? distanceM(here, { lat: p.lat, lng: p.lng }) : null;
  const matched = distance !== null && distance <= MATCH_RADIUS_M;
  await prisma.$transaction(async (tx) => {
    await transitionInspection(tx, {
      inspectionId: i.id,
      from: "CONFIRMED",
      to: "IN_PROGRESS",
      actorId: req.user!.id,
      data: { checkInLat: here.lat, checkInLng: here.lng, checkInAccuracyM: here.accuracyM, checkInDistanceM: distance, checkedInAt: new Date() },
      detail: { distanceM: distance, matched },
    });
    if (matched) {
      await tx.property.update({ where: { id: p.id }, data: { locationVerifiedAt: new Date() } });
      await audit(tx, { actorId: req.user!.id, action: "property.location_verified", entityType: "Property", entityId: p.id, after: { inspectionId: i.id, distanceM: distance } });
    }
  });
  const message = distance === null ? "Checked in" : matched ? `Checked in, ${distance} m from the pin: location confirmed` : `Checked in, ${distance} m from the pin`;
  await sendBack(res, i.id, message);
}

export async function photoUpload(req: Request, res: Response) {
  const i = await forOfficer(req);
  if (i.status !== "IN_PROGRESS") throw conflict("Check in at the property before adding photos");
  res.json(privateUpload("INSPECTION_PHOTO", i.id));
}

export async function addPhoto(req: Request, res: Response) {
  const i = await forOfficer(req);
  if (i.status !== "IN_PROGRESS") throw conflict("Check in at the property before adding photos");
  const count = await prisma.privateFile.count({ where: { purpose: "INSPECTION_PHOTO", subjectId: i.id } });
  if (count >= MAX_PHOTOS) throw conflict(`An inspection can have up to ${MAX_PHOTOS} photos`);
  await savePrivateFile(prisma, { purpose: "INSPECTION_PHOTO", subjectId: i.id, uploadedById: req.user!.id, body: req.body });
  await sendBack(res, i.id, "Photo added");
}

export async function removePhoto(req: Request, res: Response) {
  const i = await forOfficer(req);
  if (i.status !== "IN_PROGRESS") throw conflict("Photos can't change once the report is filed");
  await removePrivateFile({ purpose: "INSPECTION_PHOTO", subjectId: i.id, fileId: idParam(req, "fileId"), actorId: req.user!.id });
  await sendBack(res, i.id, "Photo removed");
}

// The report: every checklist item marked, the overall outcome, and notes for anything amiss.
export async function complete(req: Request, res: Response) {
  const i = await forOfficer(req);
  if (i.status !== "IN_PROGRESS") throw conflict("Check in at the property before filing the report");
  const checklist: Record<string, string> = {};
  for (const item of CHECKLIST) checklist[item.key] = oneOf(req.body?.checklist?.[item.key], item.label, ["OK", "ISSUE", "NA"] as const);
  const outcome = oneOf(req.body?.outcome, "Outcome", ["MATCHES_LISTING", "MINOR_ISSUES", "DOES_NOT_MATCH"] as const);
  const notes = note(req.body?.notes, "Notes");
  if ((outcome !== "MATCHES_LISTING" || Object.values(checklist).includes("ISSUE")) && !notes) {
    throw badRequest("Describe the issues you found in the notes");
  }
  const photos = await prisma.privateFile.count({ where: { purpose: "INSPECTION_PHOTO", subjectId: i.id } });
  if (photos === 0) throw badRequest("Add at least one photo from the visit");
  await prisma.$transaction(async (tx) => {
    await transitionInspection(tx, {
      inspectionId: i.id,
      from: "IN_PROGRESS",
      to: "COMPLETED",
      actorId: req.user!.id,
      data: { checklist, outcome, notes, completedAt: new Date() },
      detail: { outcome },
    });
    await tell(tx, [i.requestedById, i.property.listerId], i.id, {
      event: "inspection.completed",
      title: `Inspection report for ${i.property.title}`,
      body: "The officer filed their report. Open it to see the checklist, notes and photos.",
      email: true,
    });
  });
  await sendBack(res, i.id, "Report filed");
}

// The officer went at the agreed time and couldn't get in.
export async function noShow(req: Request, res: Response) {
  const i = await forOfficer(req);
  const reason = note(req.body?.reason, "Reason");
  if (!reason) throw badRequest("Say what happened when you arrived");
  await prisma.$transaction(async (tx) => {
    await transitionInspection(tx, { inspectionId: i.id, from: "CONFIRMED", to: "NO_SHOW", actorId: req.user!.id, reason });
    await tell(tx, [i.requestedById, i.property.listerId], i.id, {
      event: "inspection.no_show",
      title: `Inspection of ${i.property.title} didn't happen`,
      body: "The officer couldn't get into the property at the agreed time. The renter can request a new inspection.",
      email: true,
    });
    await notifyAdmins(tx, {
      event: "inspection.no_show",
      title: `Officer couldn't get into ${i.property.title}`,
      body: reason,
      path: "/inspections",
      relatedType: "Inspection",
      relatedId: i.id,
    });
  });
  await sendBack(res, i.id, "Recorded that you couldn't get in");
}
