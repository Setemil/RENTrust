// Fills a test database (local, or staging with ALLOW_SEED=true) with the accounts, listings and
// stories in ./seedData.ts. Safe to run again: anything already there is left alone, so testers'
// own changes on staging survive a re-run.
//
// Status changes go through the same helpers the app uses (setListingStatus, transitionInterest,
// transitionInspection, transitionOfficerApplication), so every record has the history, audit
// rows and notifications it would have had if people had clicked through the app.

import { prisma } from "../shared/db";
import { RoleName, type InspectionStatus, type ListingStatus, type Prisma } from "../generated/prisma/client";
import { hashPassword } from "../features/auth/users";
import { CONSENT_DOC_VERSION } from "../features/account/consent";
import { newPropertyCode, setListingStatus } from "../features/properties/listing";
import { recordInterestStatus, transitionInterest } from "../features/interests/status";
import { sendIntroduction } from "../features/interests/introduction";
import { transitionInspection } from "../features/inspections/status";
import { tell } from "../features/inspections/tell";
import { CHECKLIST } from "../features/inspections/view";
import { transitionOfficerApplication } from "../features/officers/status";
import { audit } from "../shared/audit";
import { runWithContext } from "../shared/context";
import { listingRef, personName, storedPhone } from "../shared/format";
import { distanceM } from "../shared/gps";
import { notify, notifyAdmins } from "../shared/notify";
import { PINS, interests, listings, officers, saved, users, type SeedInspection, type SeedInterest, type SeedListing, type SeedOfficer, type SeedUser } from "./seedData";

// Every account uses the same password: SEED_PASSWORD if set (always set it for a hosted
// environment, since the default is published in the README), otherwise "rentrust-test".
const PASSWORD = process.env.SEED_PASSWORD || "rentrust-test";
// Who reviews checks and moderates listings, and who handles officers and inspections.
const ADMIN = "admin@rentrust.test";
const STAFF = "staff@rentrust.test";
const PROVIDER = "RENTrust review (test)";
// A remote database (staging) can take a while over one story's many small writes.
const TX = { timeout: 60_000, maxWait: 15_000 };

type Tx = Prisma.TransactionClient;
type Ids = Record<string, string>;

// 10am Lagos time (9am UTC), `days` from today. Negative for the past.
function daysFromNow(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(9, 0, 0, 0);
  return d;
}

function idOf(ids: Ids, email: string) {
  const id = ids[email];
  if (!id) throw new Error(`Seed data names ${email}, which isn't in the users list`);
  return id;
}

// ---------- People ----------

const CHECK_STATUS = { VERIFIED: "APPROVED", PENDING: "PENDING", REJECTED: "REJECTED" } as const;

// The identity or business check behind the account's kycStatus, as staff see it on Checks.
async function seedCheck(tx: Tx, u: SeedUser, userId: string, adminId: string | undefined) {
  if (u.kyc === "NOT_STARTED") return;
  const status = CHECK_STATUS[u.kyc];
  const reviewed = status !== "PENDING";
  const v = await tx.verification.create({
    data: {
      subjectType: "USER",
      subjectId: userId,
      kind: u.userType === "ORG" ? "BUSINESS" : "IDENTITY",
      provider: PROVIDER,
      status,
      data: u.check ?? {},
      submittedById: userId,
      reviewedById: reviewed ? adminId : null,
      reviewedAt: reviewed ? new Date() : null,
      reviewNote: u.checkNote ?? null,
    },
  });
  await audit(tx, { actorId: userId, action: "verification.submitted", entityType: "Verification", entityId: v.id, after: { kind: v.kind, status: "PENDING", provider: PROVIDER } });
  if (reviewed) {
    await audit(tx, { actorId: adminId ?? null, action: `verification.${status.toLowerCase()}`, entityType: "Verification", entityId: v.id, before: { status: "PENDING" }, after: { status, subjectType: "USER", kind: v.kind } });
  }
}

async function createUser(tx: Tx, u: SeedUser, passwordHash: string, adminId: string | undefined) {
  const contact = u.contactVerified !== false;
  const user = await tx.user.create({
    data: {
      email: u.email,
      phone: storedPhone(u.phone)!,
      passwordHash,
      userType: u.userType ?? "IND",
      profile: u.profile,
      emailVerified: contact,
      phoneVerified: contact,
      kycStatus: u.kyc,
      status: u.suspended ? "SUSPENDED" : "ACTIVE",
      roles: { create: { role: { connect: { name: u.role } } } },
      consents: contact
        ? { create: [{ kind: "TERMS_OF_SERVICE", docVersion: CONSENT_DOC_VERSION }, { kind: "PRIVACY_POLICY", docVersion: CONSENT_DOC_VERSION }] }
        : undefined,
    },
  });
  if (contact) {
    await audit(tx, { actorId: user.id, action: "user.consents_accepted", entityType: "User", entityId: user.id, after: { kinds: ["TERMS_OF_SERVICE", "PRIVACY_POLICY"], docVersion: CONSENT_DOC_VERSION } });
  }
  if (u.suspended) {
    await audit(tx, { actorId: adminId ?? null, action: "user.suspended", entityType: "User", entityId: user.id, after: { status: "SUSPENDED", note: u.suspended } });
  }
  return user;
}

// Existing accounts are left as they are: on staging, testers may have changed them.
async function seedUsers(): Promise<Ids> {
  for (const name of Object.values(RoleName)) {
    await prisma.role.upsert({ where: { name }, update: {}, create: { name } });
  }
  const passwordHash = await hashPassword(PASSWORD);
  const ids: Ids = {};
  for (const u of users) {
    const existing = await prisma.user.findUnique({ where: { email: u.email } });
    const user = existing ?? (await prisma.$transaction((tx) => createUser(tx, u, passwordHash, ids[ADMIN]), TX));
    ids[u.email] = user.id;
    // Older seeds made some accounts without a check; give them one so Checks matches kycStatus.
    const hasCheck = await prisma.verification.count({ where: { subjectType: "USER", subjectId: user.id } });
    if (!hasCheck) await prisma.$transaction((tx) => seedCheck(tx, u, user.id, u.email === ADMIN ? undefined : ids[ADMIN]), TX);
  }
  return ids;
}

// ---------- Officer applications ----------

async function seedOfficer(o: SeedOfficer, ids: Ids) {
  const userId = idOf(ids, o.officer);
  if (await prisma.officerApplication.count({ where: { userId } })) return;
  const staffId = idOf(ids, STAFF);
  await prisma.$transaction(async (tx) => {
    const application = await tx.officerApplication.create({ data: { userId, areas: o.areas, experience: o.experience, availability: o.availability } });
    await audit(tx, { actorId: userId, action: "officer.applied", entityType: "OfficerApplication", entityId: application.id, after: { areas: o.areas } });
    if (o.status === "PENDING") {
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      await notifyAdmins(tx, {
        event: "officer.applied",
        title: "New inspection officer application",
        body: `${personName(user)} applied to inspect properties in ${o.areas.map((a) => a.lga).join(", ")}.`,
        path: "/officers",
        relatedType: "OfficerApplication",
        relatedId: application.id,
      });
      return;
    }
    const decided = o.status === "REJECTED" ? "REJECTED" : "APPROVED";
    await transitionOfficerApplication(tx, { id: application.id, from: "PENDING", to: decided, actorId: staffId, note: decided === "REJECTED" ? o.note ?? null : null });
    if (o.status === "REVOKED") {
      await transitionOfficerApplication(tx, { id: application.id, from: "APPROVED", to: "REVOKED", actorId: staffId, note: o.note ?? null });
    }
    const message = {
      APPROVED: { title: "You're an inspection officer", body: "RENTrust will send you inspections in your areas." },
      REJECTED: { title: "Your inspection officer application", body: `RENTrust's note: ${o.note}` },
      REVOKED: { title: "Your inspection officer role has ended", body: `RENTrust's note: ${o.note}` },
    }[o.status];
    await notify(tx, { userId, event: `officer.${o.status.toLowerCase()}`, ...message, link: "/app/inspections", relatedType: "OfficerApplication", relatedId: application.id });
  }, TX);
}

// ---------- Properties and listings ----------

// What staff tell the lister after each moderation step (as features/admin/handlers.ts does).
async function moderate(tx: Tx, listing: { id: string; ref: number; status: ListingStatus }, propertyId: string, listerId: string, action: "approve" | "reject" | "suspend", adminId: string, note?: string) {
  const to = { approve: "LIVE", reject: "DRAFT", suspend: "SUSPENDED" } as const;
  const ref = listingRef(listing.ref);
  const message = {
    approve: { title: `${ref} is live`, body: "Verified renters can now find it in the marketplace." },
    reject: { title: `${ref} needs changes before it goes live`, body: `RENTrust's note: ${note}` },
    suspend: { title: `${ref} has been suspended`, body: `RENTrust's note: ${note}` },
  }[action];
  await setListingStatus(tx, {
    listing,
    to: to[action],
    action,
    actorId: adminId,
    note,
    data: { reviewNote: action === "approve" ? null : note, ...(action === "approve" ? { publishedAt: new Date() } : {}) },
  });
  await notify(tx, { userId: listerId, event: `listing.${action}`, ...message, link: `/app/properties/${propertyId}`, relatedType: "Listing", relatedId: listing.id, channels: ["IN_APP", "EMAIL"] });
}

// The lister sends the draft in with their ownership or mandate documents; staff may approve the documents.
async function submitForReview(tx: Tx, l: SeedListing, property: { id: string; title: string; area: string; listedAs: string }, listing: { id: string; ref: number }, ownerId: string, adminId: string) {
  const agent = property.listedAs === "AGENT";
  const kind = agent ? "MANDATE" : "OWNERSHIP";
  const v = await tx.verification.create({
    data: {
      subjectType: "PROPERTY",
      subjectId: property.id,
      kind,
      provider: PROVIDER,
      status: l.propertyVerified ? "APPROVED" : "PENDING",
      data: agent
        ? { documentType: "LETTER_OF_AUTHORITY", reference: `LOA/TEST/${listing.ref}`, documentCount: 0 }
        : { documentType: "CERTIFICATE_OF_OCCUPANCY", reference: `C of O LA/TEST/${listing.ref}`, documentCount: 0 },
      submittedById: ownerId,
      reviewedById: l.propertyVerified ? adminId : null,
      reviewedAt: l.propertyVerified ? new Date() : null,
    },
  });
  await audit(tx, { actorId: ownerId, action: "verification.submitted", entityType: "Verification", entityId: v.id, after: { kind } });
  await setListingStatus(tx, { listing: { id: listing.id, status: "DRAFT" }, to: "PENDING_REVIEW", action: "submitted", actorId: ownerId });
  await notifyAdmins(tx, {
    event: "listing.submitted",
    title: `${listingRef(listing.ref)} is waiting for review`,
    body: `${property.title}, ${property.area}. Property documents need checking too.`,
    path: "/checks",
    relatedType: "Listing",
    relatedId: listing.id,
  });
  await tx.property.update({ where: { id: property.id }, data: { verificationStatus: l.propertyVerified ? "VERIFIED" : "PENDING" } });
  if (l.propertyVerified) {
    await audit(tx, { actorId: adminId, action: "verification.approved", entityType: "Verification", entityId: v.id, before: { status: "PENDING" }, after: { status: "APPROVED", subjectType: "PROPERTY", kind } });
  }
}

// Creates the property as a draft and walks it to its status the way the lister and staff would.
// A listing is known by its lister and title, so a re-run skips it.
async function seedListing(l: SeedListing, ids: Ids) {
  const ownerId = idOf(ids, l.owner);
  if (await prisma.property.count({ where: { listerId: ownerId, title: l.property.title } })) return;
  const adminId = idOf(ids, ADMIN);
  const owner = users.find((u) => u.email === l.owner)!;
  const pin = PINS[l.property.area];
  await prisma.$transaction(async (tx) => {
    const property = await tx.property.create({
      data: {
        ...l.property,
        code: newPropertyCode(),
        ...(pin ? { lat: pin[0], lng: pin[1], pinAccuracyM: 12, pinnedAt: new Date() } : {}),
        listerId: ownerId,
        listedAs: owner.role === "AGENT" ? "AGENT" : "OWNER",
        listing: { create: { ...l.listing, otherCharges: l.listing.otherCharges ?? [], status: "DRAFT", terms: { create: { version: 1, content: l.terms } } } },
      },
      include: { listing: true },
    });
    const listing = property.listing!;
    await audit(tx, { actorId: ownerId, action: "property.created", entityType: "Property", entityId: property.id });
    if (l.status === "DRAFT") return;

    await submitForReview(tx, l, property, listing, ownerId, adminId);
    const pending = { ...listing, status: "PENDING_REVIEW" as const };
    if (l.status === "PENDING_REVIEW") return;
    if (l.status === "REJECTED") return moderate(tx, pending, property.id, ownerId, "reject", adminId, l.note);

    await moderate(tx, pending, property.id, ownerId, "approve", adminId);
    const live = { id: listing.id, status: "LIVE" as const };
    if (l.status === "PAUSED") await setListingStatus(tx, { listing: live, to: "PAUSED", action: "pause", actorId: ownerId });
    if (l.status === "OCCUPIED") await setListingStatus(tx, { listing: live, to: "OCCUPIED", action: "mark_occupied", actorId: ownerId });
    if (l.status === "SUSPENDED") await moderate(tx, { ...listing, status: "LIVE" }, property.id, ownerId, "suspend", adminId, l.note);
  }, TX);
}

// ---------- Interests and inspections ----------

type Story = {
  interestId: string;
  renterId: string;
  listerId: string;
  property: { id: string; title: string; area: string; lga: string; lat: number | null; lng: number | null };
  ref: number;
};

// The renter offers three times; past ones for visits that have already happened.
function slotsFor(status: InspectionStatus) {
  const start = ["REQUESTED", "ASSIGNED", "CONFIRMED"].includes(status) ? 3 : status === "IN_PROGRESS" ? 0 : -7;
  return [start, start + 1, start + 2].map((d) => daysFromNow(d).toISOString());
}

// An officer standing about 40 m from the lister's pin, close enough to confirm the location.
// Null when the property has no pin.
function checkInNear(property: Story["property"]) {
  if (property.lat === null || property.lng === null) return null;
  const here = { lat: property.lat + 0.0003, lng: property.lng + 0.0002 };
  return { checkInLat: here.lat, checkInLng: here.lng, checkInAccuracyM: 9, checkInDistanceM: distanceM(here, { lat: property.lat, lng: property.lng }), checkedInAt: new Date() };
}

// Walks an inspection from the renter's request to its resting status, step by step.
async function seedInspection(tx: Tx, s: Story, spec: SeedInspection, ids: Ids) {
  const staffId = idOf(ids, STAFF);
  const slots = slotsFor(spec.status);
  const created = await tx.inspection.create({ data: { interestId: s.interestId, propertyId: s.property.id, requestedById: s.renterId, slots } });
  const inspectionId = created.id;
  await tx.inspectionStatusChange.create({ data: { inspectionId, toStatus: "REQUESTED", actorId: s.renterId } });
  await audit(tx, { actorId: s.renterId, action: "inspection.requested", entityType: "Inspection", entityId: inspectionId, after: { status: "REQUESTED", slots } });
  await notifyAdmins(tx, {
    event: "inspection.requested",
    title: `Inspection requested for ${listingRef(s.ref)}`,
    body: `A renter asked for an inspection in ${s.property.area}, ${s.property.lga}. Assign an officer who covers the area.`,
    path: "/inspections",
    relatedType: "Inspection",
    relatedId: inspectionId,
  });
  const step = (from: InspectionStatus, to: InspectionStatus, actorId: string, extra: { reason?: string; data?: Prisma.InspectionUncheckedUpdateManyInput; detail?: Prisma.InputJsonObject } = {}) =>
    transitionInspection(tx, { inspectionId, from, to, actorId, ...extra });
  const title = s.property.title;

  if (spec.status === "REQUESTED") return;
  if (spec.status === "CANCELLED") {
    await step("REQUESTED", "CANCELLED", s.renterId, { reason: spec.reason });
    return tell(tx, [s.listerId], inspectionId, { event: "inspection.cancelled", title: `Inspection of ${title} cancelled`, body: "The renter cancelled this inspection." });
  }

  const officerId = idOf(ids, spec.officer ?? "");
  await step("REQUESTED", "ASSIGNED", staffId, { data: { officerId, scheduledFor: new Date(slots[0]) }, detail: { officerId, scheduledFor: slots[0] } });
  await tell(tx, [officerId], inspectionId, { event: "inspection.assigned", title: "New inspection for you", body: `${title}, ${s.property.area}, ${s.property.lga}. Confirm you can make the time, or decline so RENTrust can reassign it.`, email: true });
  if (spec.status === "ASSIGNED") return;

  await step("ASSIGNED", "CONFIRMED", officerId);
  await tell(tx, [s.renterId, s.listerId], inspectionId, { event: "inspection.confirmed", title: `Inspection of ${title} confirmed`, body: "The officer confirmed the time. The landlord should make sure someone can let them in.", email: true });
  if (spec.status === "CONFIRMED") return;

  if (spec.status === "NO_SHOW") {
    await step("CONFIRMED", "NO_SHOW", officerId, { reason: spec.reason });
    return tell(tx, [s.renterId, s.listerId], inspectionId, { event: "inspection.no_show", title: `Inspection of ${title} didn't happen`, body: "The officer couldn't get into the property at the agreed time. The renter can request a new inspection.", email: true });
  }

  const checkIn = checkInNear(s.property);
  await step("CONFIRMED", "IN_PROGRESS", officerId, { data: checkIn ?? {}, detail: { distanceM: checkIn?.checkInDistanceM ?? null, matched: Boolean(checkIn) } });
  if (checkIn) {
    await tx.property.update({ where: { id: s.property.id }, data: { locationVerifiedAt: new Date() } });
    await audit(tx, { actorId: officerId, action: "property.location_verified", entityType: "Property", entityId: s.property.id, after: { inspectionId, distanceM: checkIn.checkInDistanceM } });
  }
  if (spec.status === "IN_PROGRESS") return;

  const checklist = Object.fromEntries(CHECKLIST.map((item) => [item.key, spec.issues?.includes(item.key) ? "ISSUE" : "OK"]));
  await step("IN_PROGRESS", "COMPLETED", officerId, { data: { checklist, outcome: spec.outcome, notes: spec.notes, completedAt: new Date() }, detail: { outcome: spec.outcome ?? null } });
  await tell(tx, [s.renterId, s.listerId], inspectionId, { event: "inspection.completed", title: `Inspection report for ${title}`, body: "The officer filed their report. Open it to see the checklist, notes and photos.", email: true });
}

// The landlord opens the introduction (logged), which moves the interest to AWAITING_DECISION.
async function openReport(tx: Tx, s: Story) {
  const report = await tx.characterReport.findUniqueOrThrow({ where: { interestId: s.interestId } });
  await tx.reportAccessLog.create({ data: { reportId: report.id, accessedById: s.listerId } });
  await audit(tx, { actorId: s.listerId, action: "report.accessed", entityType: "CharacterReport", entityId: report.id });
  await transitionInterest(tx, { interestId: s.interestId, from: "REPORT_READY", to: "AWAITING_DECISION", actorId: s.listerId });
}

async function decide(tx: Tx, s: Story, to: "APPROVED" | "REJECTED", reason: string | null) {
  await transitionInterest(tx, { interestId: s.interestId, from: "AWAITING_DECISION", to, actorId: s.listerId, reason, data: { decisionReason: reason, decidedById: s.listerId, decidedAt: new Date() } });
  const ref = listingRef(s.ref);
  await notify(tx, {
    userId: s.renterId,
    event: `interest.${to.toLowerCase()}`,
    title: to === "APPROVED" ? `Your interest in ${ref} was approved` : `Update on your interest in ${ref}`,
    body: to === "APPROVED"
      ? `The landlord approved your interest in ${s.property.title}. You can now ask RENTrust to inspect the property before you commit.`
      : `The landlord has decided not to go ahead with your interest in ${s.property.title}. Your account and checks are unaffected, and you can keep browsing verified listings.`,
    link: `/app/interests/${s.interestId}`,
    relatedType: "Interest",
    relatedId: s.interestId,
    channels: ["IN_APP", "EMAIL", "SMS"],
  });
}

async function withdraw(tx: Tx, s: Story) {
  await transitionInterest(tx, { interestId: s.interestId, from: "REPORT_READY", to: "WITHDRAWN", actorId: s.renterId });
  await notify(tx, { userId: s.listerId, event: "interest.withdrawn", title: `Interest in ${listingRef(s.ref)} withdrawn`, body: "The renter has withdrawn their interest. No decision is needed.", link: `/app/enquiries/${s.interestId}`, relatedType: "Interest", relatedId: s.interestId });
}

// A seeded listing by its title, from its own lister (a tester on staging may reuse a title).
async function findSeedListing(title: string, ids: Ids) {
  const owner = listings.find((l) => l.property.title === title)?.owner;
  const listing = owner && (await prisma.listing.findFirst({
    where: { property: { title, listerId: idOf(ids, owner) } },
    include: { property: true, terms: { orderBy: { version: "desc" }, take: 1 } },
  }));
  if (!listing) throw new Error(`Seed data points at a listing that doesn't exist: ${title}`);
  return listing;
}

// The renter accepts the terms and shows interest (as features/interests/handlers.ts create
// does), then the story carries on to its resting status. One interest per renter and listing.
async function seedInterest(s: SeedInterest, ids: Ids) {
  const renterId = idOf(ids, s.renter);
  const listing = await findSeedListing(s.listing, ids);
  if (await prisma.interest.count({ where: { seekerId: renterId, listingId: listing.id } })) return;
  const seeker = await prisma.user.findUniqueOrThrow({ where: { id: renterId } });
  const terms = listing.terms[0];

  await prisma.$transaction(async (tx) => {
    const acceptance = await tx.termsAcceptance.upsert({ where: { userId_termsId: { userId: renterId, termsId: terms.id } }, update: {}, create: { userId: renterId, termsId: terms.id } });
    await audit(tx, { actorId: renterId, action: "terms.accepted", entityType: "LandlordTerms", entityId: terms.id, after: { version: terms.version } });
    const interest = await tx.interest.create({ data: { seekerId: renterId, listingId: listing.id, termsId: terms.id, termsAcceptedAt: acceptance.acceptedAt, message: s.message ?? null, status: "KYC_CONFIRMED" } });
    await tx.consent.create({ data: { userId: renterId, kind: "CHARACTER_REPORT", docVersion: CONSENT_DOC_VERSION } });
    const first = { interestId: interest.id, actorId: renterId };
    await recordInterestStatus(tx, { ...first, from: null, to: "INITIATED" });
    await recordInterestStatus(tx, { ...first, from: "INITIATED", to: "TERMS_ACCEPTED", detail: { termsVersion: terms.version } });
    await recordInterestStatus(tx, { ...first, from: "TERMS_ACCEPTED", to: "KYC_CONFIRMED" });
    await sendIntroduction(tx, { interestId: interest.id, seeker, listing });

    const story: Story = { interestId: interest.id, renterId, listerId: listing.property.listerId, property: listing.property, ref: listing.ref };
    if (s.status === "REPORT_READY") return;
    if (s.status === "WITHDRAWN") return withdraw(tx, story);
    await openReport(tx, story);
    if (s.status === "AWAITING_DECISION") return;
    await decide(tx, story, s.status, s.reason ?? null);
    if (s.inspection) await seedInspection(tx, story, s.inspection, ids);
  }, TX);
}

async function seedSaved(ids: Ids) {
  for (const s of saved) {
    const listing = await findSeedListing(s.listing, ids);
    const key = { userId: idOf(ids, s.renter), listingId: listing.id };
    await prisma.savedListing.upsert({ where: { userId_listingId: key }, update: {}, create: key });
  }
}

async function main() {
  // Test accounts with a known password must never land in the live database by accident.
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_SEED !== "true") {
    throw new Error("Refusing to seed with NODE_ENV=production. Set ALLOW_SEED=true if this really is a test database (staging).");
  }
  // Audit rows written by the seed carry this request ID, so the audit log shows where they came from.
  const context = { requestId: `seed-${new Date().toISOString()}`, ip: null, userAgent: "prisma/seed.ts" };
  await runWithContext(context, async () => {
    const ids = await seedUsers();
    for (const o of officers) await seedOfficer(o, ids);
    for (const l of listings) await seedListing(l, ids);
    for (const i of interests) await seedInterest(i, ids);
    await seedSaved(ids);
  });

  console.log(`Seeded ${users.length} test accounts, ${listings.length} listings, ${interests.length} interests and ${officers.length} officer applications (existing ones left as they were).`);
  console.log(process.env.SEED_PASSWORD ? "Password for every test account: the SEED_PASSWORD you set." : `Password for every test account: ${PASSWORD}`);
  for (const u of users) console.log(`  ${u.role.padEnd(8)} ${u.email.padEnd(32)} ${u.tryThis}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
