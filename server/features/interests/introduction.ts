import type { Prisma } from "../../generated/prisma/client";
import { listingRef, personName } from "../../shared/format";
import { log } from "../../shared/log";
import { notify } from "../../shared/notify";
import { transitionInterest } from "./status";

// The character report: a short introduction of the renter, sent to the landlord when the renter
// shows interest. For example:
//
//   "Ada Obi (identity verified), who works as an accountant at the Ikeja branch of Ovaltine, has
//    shown interest in your 2-bedroom home in Yaba."
//
// It uses only what the renter told RENTrust (their work details, marked as self-declared) and
// the result of their identity check. The renter agrees to it being shared when they show
// interest, and can read it themselves.

export const PROVIDER = "RENTrust";
const RETENTION_DAYS = 180;

export type Work = { occupation?: string; employer?: string; branch?: string };

type Seeker = { userType: string; profile: unknown; email: string; kycStatus: string };
type Property = { type: string; bedrooms: number; area: string };

// "an accountant", "a driver": occupations are free text, so the article is a best guess.
const withArticle = (word: string) => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;

// "who works as an accountant at the Ikeja branch of Ovaltine", or as much of it as is known.
function workClause({ occupation, employer, branch }: Work) {
  if (employer) return `who works ${occupation ? `as ${withArticle(occupation)} ` : ""}at ${branch ? `the ${branch} branch of ` : ""}${employer}`;
  if (occupation) return `who works as ${withArticle(occupation)}`;
  return "";
}

function propertyPhrase(p: Property) {
  if (p.type === "OFFICE") return `office space in ${p.area}`;
  const kind = p.type === "SHORT_LET" ? "short let" : "home";
  return p.bedrooms > 0 ? `${p.bedrooms}-bedroom ${kind} in ${p.area}` : `${kind} in ${p.area}`;
}

export function introduce(seeker: Seeker, property: Property) {
  const isOrg = seeker.userType === "ORG";
  const verified = seeker.kycStatus === "VERIFIED" ? (isOrg ? " (business verified)" : " (identity verified)") : "";
  const work = isOrg ? "" : workClause(((seeker.profile ?? {}) as { work?: Work }).work ?? {});
  const who = `${personName(seeker)}${verified}${work ? `, ${work},` : ""}`;
  return `${who} has shown interest in your ${propertyPhrase(property)}.`;
}

// Writes the introduction, marks the report ready and tells the landlord, in the caller's
// transaction (the one that creates the interest).
export async function sendIntroduction(
  tx: Prisma.TransactionClient,
  input: { interestId: string; seeker: Seeker & { id: string }; listing: { id: string; ref: number; property: Property & { listerId: string } } },
) {
  const { interestId, seeker, listing } = input;
  const introduction = introduce(seeker, listing.property);
  const work = ((seeker.profile ?? {}) as { work?: Work }).work ?? {};
  const now = new Date();
  await tx.characterReport.create({
    data: {
      interestId,
      provider: PROVIDER,
      status: "READY",
      source: "Details the renter gave RENTrust (self-declared) and their identity check",
      reportDate: now,
      verificationStatus: seeker.kycStatus === "VERIFIED" ? "Identity verified" : "Identity not verified",
      retainUntil: new Date(now.getTime() + RETENTION_DAYS * 864e5),
      payload: { introduction, name: personName(seeker), ...work, workSelfDeclared: true },
    },
  });
  await transitionInterest(tx, { interestId, from: "KYC_CONFIRMED", to: "REPORT_REQUESTED", actorId: seeker.id });
  await transitionInterest(tx, { interestId, from: "REPORT_REQUESTED", to: "REPORT_READY", actorId: null });
  log.info("introduction sent", { interestId, hasWork: Object.keys(work).length > 0 });
  await notify(tx, {
    userId: listing.property.listerId,
    event: "interest.new",
    title: `New interest in ${listingRef(listing.ref)}`,
    body: `${introduction} Open RENTrust to see their introduction and decide.`,
    link: `/app/enquiries/${interestId}`,
    relatedType: "Interest",
    relatedId: interestId,
    channels: ["IN_APP", "EMAIL"],
  });
}
