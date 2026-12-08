import type { OfficerApplicationStatus, Prisma } from "../../generated/prisma/client";
import { audit } from "../../shared/audit";
import { conflict } from "../../shared/errors";

// An officer application moves PENDING > APPROVED | REJECTED, and APPROVED > REVOKED.
// Change its status only with transitionOfficerApplication: it refuses stale changes, keeps the
// OFFICER role in step with the status and writes the audit row.

type Tx = Prisma.TransactionClient;

async function setOfficerRole(tx: Tx, userId: string, on: boolean) {
  const role = await tx.role.upsert({ where: { name: "OFFICER" }, update: {}, create: { name: "OFFICER" } });
  const key = { userId, roleId: role.id };
  if (on) await tx.userRole.upsert({ where: { userId_roleId: key }, update: {}, create: key });
  else await tx.userRole.deleteMany({ where: key });
}

export async function transitionOfficerApplication(
  tx: Tx,
  input: { id: string; from: OfficerApplicationStatus; to: OfficerApplicationStatus; actorId: string; note: string | null },
) {
  const { count } = await tx.officerApplication.updateMany({
    where: { id: input.id, status: input.from },
    data: { status: input.to, reviewedById: input.actorId, reviewedAt: new Date(), reviewNote: input.note },
  });
  if (count !== 1) throw conflict("This application has changed since you loaded it. Refresh and try again.", "STALE_STATE");
  const application = await tx.officerApplication.findUniqueOrThrow({ where: { id: input.id } });
  if (input.to === "APPROVED") await setOfficerRole(tx, application.userId, true);
  if (input.to === "REVOKED") await setOfficerRole(tx, application.userId, false);
  await audit(tx, {
    actorId: input.actorId,
    action: `officer.${input.to.toLowerCase()}`,
    entityType: "OfficerApplication",
    entityId: input.id,
    before: { status: input.from },
    after: { status: input.to, ...(input.note ? { note: input.note } : {}) },
  });
  return application;
}
