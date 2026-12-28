import type { Db } from "./audit";
import { emailConnected, env } from "./env";

type Channel = "IN_APP" | "EMAIL" | "SMS";

// Tells a user something happened. Writes one row per channel:
//
//   await notify(tx, { userId, event: "listing.approve", title: "RT-0001 is live", body: "…", link: "/app/…" });
//
// In-app is the default. An EMAIL row is QUEUED for shared/emailSender.ts when email is
// connected, and SIMULATED when it isn't. SMS has no gateway yet, so it is always SIMULATED.
// The one part of the character report that may go out is the renter's introduction (see
// interests/introduction.ts), which they agree to share. Nothing else from it ever goes in a
// title or body.
function statusFor(channel: Channel) {
  if (channel === "IN_APP") return "SENT" as const;
  if (channel === "EMAIL" && emailConnected) return "QUEUED" as const;
  return "SIMULATED" as const;
}

export async function notify(
  db: Db,
  input: {
    userId: string;
    event: string;
    title: string;
    body: string;
    link?: string;
    relatedType?: string;
    relatedId?: string;
    channels?: Channel[];
  },
) {
  const { channels = ["IN_APP"], ...message } = input;
  await db.notification.createMany({
    data: channels.map((channel) => ({
      ...message,
      channel,
      status: statusFor(channel),
    })),
  });
}

// Tells every admin something needs staff attention. `path` is a page on the staff site.
export async function notifyAdmins(
  db: Db,
  input: { event: string; title: string; body: string; path: string; relatedType?: string; relatedId?: string },
) {
  const admins = await db.userRole.findMany({ where: { role: { name: "ADMIN" } }, select: { userId: true } });
  const { path, ...message } = input;
  for (const { userId } of admins) {
    await notify(db, { ...message, userId, link: env.adminUrl + path, channels: ["IN_APP", "EMAIL"] });
  }
}
