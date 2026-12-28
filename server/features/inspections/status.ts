import type { InspectionStatus, Prisma } from "../../generated/prisma/client";
import { audit } from "../../shared/audit";
import { prisma } from "../../shared/db";
import { conflict } from "../../shared/errors";

// The inspection state machine:
//
//   REQUESTED > ASSIGNED > CONFIRMED > IN_PROGRESS > COMPLETED
//   ASSIGNED | CONFIRMED > REQUESTED  (the officer declines; staff assign someone else)
//   REQUESTED | ASSIGNED | CONFIRMED > CANCELLED   (the renter or staff)
//   CONFIRMED > NO_SHOW             (the officer arrived and couldn't get in)
//
// Change an inspection's status only with transitionInspection. It refuses stale changes and
// writes the history and audit rows.

// Still waiting for, or in the middle of, a visit. A renter can have one of these per interest.
export const OPEN_INSPECTION: InspectionStatus[] = ["REQUESTED", "ASSIGNED", "CONFIRMED", "IN_PROGRESS"];

export async function transitionInspection(
  tx: Prisma.TransactionClient,
  input: {
    inspectionId: string;
    from: InspectionStatus | InspectionStatus[];
    to: InspectionStatus;
    actorId: string | null;
    reason?: string | null;
    data?: Omit<Prisma.InspectionUncheckedUpdateManyInput, "status" | "id">;
    detail?: Prisma.InputJsonObject;
  },
) {
  const allowed = Array.isArray(input.from) ? input.from : [input.from];
  const current = await tx.inspection.findUnique({ where: { id: input.inspectionId }, select: { status: true } });
  const stale = () => conflict("This inspection has changed since you loaded it. Refresh and try again.", "STALE_STATE");
  if (!current || !allowed.includes(current.status)) throw stale();
  const { count } = await tx.inspection.updateMany({
    where: { id: input.inspectionId, status: current.status },
    data: { ...input.data, status: input.to },
  });
  if (count !== 1) throw stale();
  await tx.inspectionStatusChange.create({
    data: { inspectionId: input.inspectionId, fromStatus: current.status, toStatus: input.to, actorId: input.actorId, reason: input.reason ?? null },
  });
  await audit(tx, {
    actorId: input.actorId,
    action: `inspection.${input.to.toLowerCase()}`,
    entityType: "Inspection",
    entityId: input.inspectionId,
    before: { status: current.status },
    after: { status: input.to, ...(input.detail ?? {}) },
  });
}

// Every status the inspection has been through, oldest first. Reasons stay internal.
export async function inspectionTimeline(inspectionId: string) {
  const rows = await prisma.inspectionStatusChange.findMany({
    where: { inspectionId },
    orderBy: { seq: "asc" },
    select: { toStatus: true, createdAt: true },
  });
  return rows.map((r) => ({ status: r.toStatus, at: r.createdAt }));
}
