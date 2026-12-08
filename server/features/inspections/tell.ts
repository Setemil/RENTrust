import type { Db } from "../../shared/audit";
import { notify } from "../../shared/notify";

// Sends one inspection update to several people (skipping empty slots), linking to the
// inspection in the main app. Email goes too when the person needs to act.
export async function tell(
  db: Db,
  userIds: (string | null)[],
  inspectionId: string,
  message: { event: string; title: string; body: string; email?: boolean },
) {
  const { email, ...rest } = message;
  for (const userId of new Set(userIds.filter((id): id is string => Boolean(id)))) {
    await notify(db, {
      ...rest,
      userId,
      link: `/app/inspections/${inspectionId}`,
      relatedType: "Inspection",
      relatedId: inspectionId,
      channels: email ? ["IN_APP", "EMAIL"] : ["IN_APP"],
    });
  }
}
