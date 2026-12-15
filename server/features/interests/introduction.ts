import type { Prisma } from "../../generated/prisma/client";
import { listingRef, personName } from "../../shared/format";
import { identityChecksEnabled } from "../../shared/env";
import { log } from "../../shared/log";
import { notify } from "../../shared/notify";
import type { Personal, Work } from "../account/work";
import { transitionInterest } from "./status";

// The character report: a short introduction of the renter, sent to the landlord when the renter
// shows interest. For example:
//
//   "Ada Obi (identity verified), a married woman, who works as an accountant at the Ikorodu branch
//    of Access Bank (workplace email confirmed), has shown interest in your 2-bedroom home in Yaba
//    for a household of 4."
//
// It uses what the renter told RENTrust (their work details), what RENTrust checked (identity,
// workplace email, business documents on file) and nothing else. The renter agrees to it being shared when they show
// interest, and can read it themselves.

export const PROVIDER = "RENTrust";
const RETENTION_DAYS = 180;

type Profile = { work?: Work } & Personal;
type Seeker = { userType: string; profile: unknown; email: string; kycStatus: string };
type Property = { type: string; bedrooms: number; area: string };

// "an accountant", "a driver": occupations are free text, so the article is a best guess.
const withArticle = (word: string) => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;

// "a married woman", or "" when neither is known.
function personClause({ gender, maritalStatus }: Personal) {
  const noun = gender === "FEMALE" ? "woman" : gender === "MALE" ? "man" : "person";
  const marital = maritalStatus === "MARRIED" ? "married" : maritalStatus === "SINGLE" ? "single" : "";
  return gender || marital ? `a ${marital ? marital + " " : ""}${noun}` : "";
}

// "who works as an accountant at the Ikeja branch of Ovaltine (workplace email confirmed)", or as
// much of it as is known. A free-provider address (Gmail and the like) proves nothing about the
// workplace, so only a company address counts as confirmed.
function workClause({ status, occupation, employer, branch, emailVerified, emailFree }: Work) {
  if (status === "RETIRED") return "who is retired";
  const role = occupation ? `as ${withArticle(occupation)}` : "";
  if (status === "SELF_EMPLOYED") return `who is self-employed${role ? ` ${role}` : ""}${employer ? ` with ${employer}` : ""} (business documents submitted)`;
  const where = employer ? `at ${branch ? `the ${branch} branch of ` : ""}${employer}` : "";
  const confirmed = emailVerified && !emailFree ? " (workplace email confirmed)" : "";
  if (!role && !where) return "";
  return `who works ${[role, where].filter(Boolean).join(" ")}${confirmed}`;
}

function propertyPhrase(p: Property) {
  if (p.type === "OFFICE") return `office space in ${p.area}`;
  const kind = p.type === "SHORT_LET" ? "short let" : "home";
  return p.bedrooms > 0 ? `${p.bedrooms}-bedroom ${kind} in ${p.area}` : `${kind} in ${p.area}`;
}

export function introduce(seeker: Seeker, property: Property) {
  const isOrg = seeker.userType === "ORG";
  const verified = seeker.kycStatus === "VERIFIED" ? (isOrg ? " (business verified)" : " (identity verified)") : "";
  const profile = (seeker.profile ?? {}) as Profile;
  const details = isOrg ? [] : [personClause(profile), workClause(profile.work ?? {})].filter(Boolean);
  const who = `${personName(seeker)}${verified}${details.length ? `, ${details.join(", ")},` : ""}`;
  const household = !isOrg && profile.householdSize ? ` for a household of ${profile.householdSize}` : "";
  return `${who} has shown interest in your ${propertyPhrase(property)}${household}.`;
}

// Writes the introduction, marks the report ready and tells the landlord, in the caller's
// transaction (the one that creates the interest).
export async function sendIntroduction(
  tx: Prisma.TransactionClient,
  input: { interestId: string; seeker: Seeker & { id: string }; listing: { id: string; ref: number; property: Property & { listerId: string } } },
) {
  const { interestId, seeker, listing } = input;
  const introduction = introduce(seeker, listing.property);
  const { work = {}, gender, maritalStatus, householdSize } = (seeker.profile ?? {}) as Profile;
  const now = new Date();
  await tx.characterReport.create({
    data: {
      interestId,
      provider: PROVIDER,
      status: "READY",
      source: "Details the renter gave RENTrust, their identity check and their workplace email or business documents",
      reportDate: now,
      verificationStatus: seeker.kycStatus === "VERIFIED" ? "Identity verified" : identityChecksEnabled ? "Identity not verified" : "Identity check not yet available",
      retainUntil: new Date(now.getTime() + RETENTION_DAYS * 864e5),
      payload: {
        introduction,
        name: personName(seeker),
        gender,
        maritalStatus,
        householdSize,
        employment: work.status,
        occupation: work.occupation,
        employer: work.employer,
        branch: work.branch,
        workAddress: work.address,
        workEmailConfirmed: work.emailVerified === true && !work.emailFree,
        businessDocumentsSubmitted: work.status === "SELF_EMPLOYED",
      },
    },
  });
  await transitionInterest(tx, { interestId, from: "KYC_CONFIRMED", to: "REPORT_REQUESTED", actorId: seeker.id });
  await transitionInterest(tx, { interestId, from: "REPORT_REQUESTED", to: "REPORT_READY", actorId: null });
  log.info("introduction sent", { interestId, employment: work.status ?? null });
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
