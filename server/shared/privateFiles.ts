import type { FilePurpose } from "../generated/prisma/client";
import { type Db, audit } from "./audit";
import { PRIVATE_FORMATS, destroyPhoto, isGenuineUpload, privateFileUrl, uploadSignature } from "./cloudinary";
import { prisma } from "./db";
import { photosConnected } from "./env";
import { HttpError, badRequest, notFound } from "./errors";
import { int, oneOf, str } from "./input";

// Private files: property documents, inspection photos and a renter's business documents. The upload works like listing photos
// (sign, browser uploads to Cloudinary, we check the reply), but the file is "authenticated" on
// Cloudinary and only ever shown through a link that expires. Who may upload or see a file is
// the calling feature's job; these helpers only store and list.

const FOLDER: Record<FilePurpose, string> = {
  PROPERTY_EVIDENCE: "properties",
  INSPECTION_PHOTO: "inspections",
  BUSINESS_CERTIFICATE: "work-certificates",
  STATUS_REPORT: "work-status-reports",
};
const folderFor = (purpose: FilePurpose, subjectId: string) => `rentrust/private/${FOLDER[purpose]}/${subjectId}`;

function assertUploadsOn() {
  if (!photosConnected) throw new HttpError(503, "File uploads aren't set up yet", "UPLOADS_OFF");
}

// Step 1: a signature that lets the browser send one private file straight to Cloudinary.
export function privateUpload(purpose: FilePurpose, subjectId: string) {
  assertUploadsOn();
  return uploadSignature(folderFor(purpose, subjectId), { isPrivate: true });
}

// Step 2: save the file once Cloudinary's reply proves the upload is real and in the right folder.
export async function savePrivateFile(db: Db, input: { purpose: FilePurpose; subjectId: string; uploadedById: string; body: any }) {
  assertUploadsOn();
  const { purpose, subjectId, uploadedById, body } = input;
  const publicId = str(body?.publicId, "publicId", { max: 300 });
  const version = int(body?.version, "version", { min: 1 })!;
  const signature = str(body?.signature, "signature", { max: 100 });
  const format = oneOf(body?.format, "format", PRIVATE_FORMATS);
  if (!publicId.startsWith(folderFor(purpose, subjectId) + "/") || !isGenuineUpload({ publicId, version, signature })) {
    throw badRequest("That upload couldn't be checked. Try adding the file again.");
  }
  const file = await db.privateFile.create({
    data: { purpose, subjectId, uploadedById, publicId, version, format, name: str(body?.name, "name", { max: 200, optional: true }) || null },
  });
  await audit(db, { actorId: uploadedById, action: "file.added", entityType: "PrivateFile", entityId: file.id, after: { purpose, subjectId } });
  return file;
}

// The files for one property or inspection, each with a fresh link that expires.
export async function privateFiles(purpose: FilePurpose, subjectId: string) {
  const files = await prisma.privateFile.findMany({ where: { purpose, subjectId }, orderBy: { createdAt: "asc" } });
  return files.map((f) => ({ id: f.id, name: f.name, format: f.format, createdAt: f.createdAt, url: privateFileUrl(f) }));
}

// Deletes one file of a property or inspection: the record (audited), then the copy on Cloudinary.
export async function removePrivateFile(input: { purpose: FilePurpose; subjectId: string; fileId: string; actorId: string }) {
  const file = await prisma.privateFile.findFirst({ where: { id: input.fileId, purpose: input.purpose, subjectId: input.subjectId } });
  if (!file) throw notFound("File not found");
  await prisma.$transaction(async (tx) => {
    await tx.privateFile.delete({ where: { id: file.id } });
    await audit(tx, { actorId: input.actorId, action: "file.removed", entityType: "PrivateFile", entityId: file.id, before: { purpose: file.purpose, subjectId: file.subjectId } });
  });
  await destroyPhoto(file.publicId, { isPrivate: true });
}
