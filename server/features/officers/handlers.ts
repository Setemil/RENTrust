import type { Request, Response } from "express";
import { identityCleared } from "../../shared/identity";
import type { OfficerApplicationStatus, Prisma } from "../../generated/prisma/client";
import { audit } from "../../shared/audit";
import { prisma } from "../../shared/db";
import { badRequest, conflict, forbidden, notFound } from "../../shared/errors";
import { personName } from "../../shared/format";
import { idParam, note, oneOf, str } from "../../shared/input";
import { notify, notifyAdmins } from "../../shared/notify";
import { toast } from "../../shared/toast";
import { transitionOfficerApplication } from "./status";

// Inspection officers: a verified person applies with the areas they cover, an admin approves
// (which gives them the OFFICER role) or rejects, and can revoke an approval later.

export type Area = { state: string; lga: string };

// The states and LGAs an officer covers, as [{ state, lga }].
function readAreas(value: unknown): Area[] {
  if (!Array.isArray(value) || value.length === 0) throw badRequest("Add at least one area you can visit");
  if (value.length > 10) throw badRequest("Add at most 10 areas");
  return value.map((a) => ({ state: str(a?.state, "State", { max: 60 }), lga: str(a?.lga, "LGA", { max: 60 }) }));
}

export const areasOf = (application: { areas: Prisma.JsonValue }) => application.areas as Area[];

function view(a: Prisma.OfficerApplicationGetPayload<{ include: { user: true } }>) {
  return {
    id: a.id,
    status: a.status,
    areas: areasOf(a),
    experience: a.experience,
    availability: a.availability,
    reviewNote: a.reviewNote,
    reviewedAt: a.reviewedAt,
    createdAt: a.createdAt,
    applicant: { id: a.user.id, name: personName(a.user), email: a.user.email, phone: a.user.phone, identityVerified: a.user.kycStatus === "VERIFIED" },
  };
}

export async function apply(req: Request, res: Response) {
  const user = req.user!;
  if (user.userType !== "IND") throw forbidden("Inspection officers apply as individuals, not organisations");
  if (!identityCleared(user)) throw forbidden("Verify your identity before applying", "KYC_REQUIRED");
  const open = await prisma.officerApplication.findFirst({ where: { userId: user.id, status: { in: ["PENDING", "APPROVED"] } } });
  if (open) throw conflict(open.status === "PENDING" ? "Your application is already with RENTrust" : "You're already an inspection officer");
  const areas = readAreas(req.body?.areas);
  const experience = str(req.body?.experience, "Experience", { max: 1000 });
  const availability = str(req.body?.availability, "Availability", { max: 300 });

  const application = await prisma.$transaction(async (tx) => {
    const created = await tx.officerApplication.create({ data: { userId: user.id, areas, experience, availability }, include: { user: true } });
    await audit(tx, { actorId: user.id, action: "officer.applied", entityType: "OfficerApplication", entityId: created.id, after: { areas } });
    await notifyAdmins(tx, {
      event: "officer.applied",
      title: "New inspection officer application",
      body: `${personName(user)} applied to inspect properties in ${areas.map((a) => a.lga).join(", ")}.`,
      path: "/officers",
      relatedType: "OfficerApplication",
      relatedId: created.id,
    });
    return created;
  });
  res.status(201).json({ application: view(application), toast: toast.success("Application sent") });
}

// The signed-in person's latest application, or null.
export async function mine(req: Request, res: Response) {
  const application = await prisma.officerApplication.findFirst({
    where: { userId: req.user!.id },
    include: { user: true },
    orderBy: { createdAt: "desc" },
  });
  res.json({ application: application ? view(application) : null });
}

// Staff: applications by status, oldest pending first.
export async function list(req: Request, res: Response) {
  const status = req.query.status
    ? oneOf(req.query.status, "status", ["PENDING", "APPROVED", "REJECTED", "REVOKED"] as const)
    : "PENDING";
  const rows = await prisma.officerApplication.findMany({
    where: { status },
    include: { user: true },
    orderBy: { createdAt: status === "PENDING" ? "asc" : "desc" },
    take: 100,
  });
  res.json({ applications: rows.map(view) });
}

const MOVES = {
  APPROVE: { from: "PENDING", to: "APPROVED", toast: "Officer approved" },
  REJECT: { from: "PENDING", to: "REJECTED", toast: "Application rejected" },
  REVOKE: { from: "APPROVED", to: "REVOKED", toast: "Officer revoked" },
} as const satisfies Record<string, { from: OfficerApplicationStatus; to: OfficerApplicationStatus; toast: string }>;

const MESSAGES: Record<keyof typeof MOVES, { title: string; body: string }> = {
  APPROVE: { title: "You're an inspection officer", body: "RENTrust approved your application. Inspections assigned to you appear under Inspections." },
  REJECT: { title: "Your officer application", body: "RENTrust couldn't approve your application this time." },
  REVOKE: { title: "Your officer role has ended", body: "RENTrust has removed your inspection officer role." },
};

// Staff: approve, reject or revoke. A note is required to reject or revoke, and is sent to the person.
export async function review(req: Request, res: Response) {
  const admin = req.user!;
  const action = oneOf(req.body?.action, "action", ["APPROVE", "REJECT", "REVOKE"] as const);
  const reviewNote = note(req.body?.note);
  if (action !== "APPROVE" && !reviewNote) throw badRequest("Add a note saying why");
  const id = idParam(req);
  const existing = await prisma.officerApplication.findUnique({ where: { id } });
  if (!existing) throw notFound("Application not found");
  if (existing.userId === admin.id) throw forbidden("You can't review your own application");
  if (action === "REVOKE") {
    const busy = await prisma.inspection.count({ where: { officerId: existing.userId, status: { in: ["ASSIGNED", "CONFIRMED", "IN_PROGRESS"] } } });
    if (busy) throw conflict("This officer has open inspections. Reassign or cancel them first.");
  }
  const move = MOVES[action];
  await prisma.$transaction(async (tx) => {
    const application = await transitionOfficerApplication(tx, { id, from: move.from, to: move.to, actorId: admin.id, note: reviewNote });
    const message = MESSAGES[action];
    await notify(tx, {
      userId: application.userId,
      event: `officer.${move.to.toLowerCase()}`,
      title: message.title,
      body: reviewNote ? `${message.body} ${reviewNote}` : message.body,
      link: "/app/officer",
      relatedType: "OfficerApplication",
      relatedId: id,
      channels: ["IN_APP", "EMAIL"],
    });
  });
  const application = await prisma.officerApplication.findUniqueOrThrow({ where: { id }, include: { user: true } });
  res.json({ application: view(application), toast: toast.success(move.toast) });
}
