import type { Request, Response } from "express";
import type { InterestStatus, Prisma } from "../../generated/prisma/client";
import { audit } from "../../shared/audit";
import { hasRole } from "../../shared/auth";
import { prisma } from "../../shared/db";
import { badRequest, conflict, forbidden, notFound } from "../../shared/errors";
import { listingRef, personName } from "../../shared/format";
import { clientIp, idParam, note, oneOf, str } from "../../shared/input";
import { notify } from "../../shared/notify";
import { toast } from "../../shared/toast";
import { CONSENT_DOC_VERSION } from "../account/consent";
import { workMissing } from "../account/work";
import { identityCleared } from "../../shared/identity";
import { isRemoved, listingInclude } from "../properties/listing";
import { transitionInspection } from "../inspections/status";
import { sendIntroduction } from "./introduction";
import { OPEN_STATUSES, interestSummary, recordInterestStatus, statusTimeline, transitionInterest } from "./status";

// A renter's interest in a listing, from "show interest" to the landlord's decision.
// Status changes go through ./status.ts; the character report (an introduction of the renter) is
// written by ./introduction.ts.

const include = {
  terms: true,
  report: { select: { id: true, status: true, reportDate: true, provider: true, payload: true } },
  seeker: true,
  listing: { include: { property: { include: { lister: true } } } },
  inspections: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, status: true, scheduledFor: true, officerId: true } },
} satisfies Prisma.InterestInclude;

type Loaded = Prisma.InterestGetPayload<{ include: typeof include }>;

async function load(id: string) {
  const interest = await prisma.interest.findUnique({ where: { id }, include });
  if (!interest) throw notFound("Interest not found");
  return interest;
}

function listingPart(i: Loaded) {
  const p = i.listing.property;
  return {
    id: i.listing.id,
    ref: listingRef(i.listing.ref),
    title: p.title,
    area: p.area,
    state: p.state,
    type: p.type,
    rentAmount: i.listing.rentAmount,
    rentPeriod: i.listing.rentPeriod,
  };
}

// The most recent inspection for this interest, if the renter has asked for one.
function latestInspection(i: Loaded) {
  const latest = i.inspections[0];
  return latest ? { id: latest.id, status: latest.status, scheduledFor: latest.scheduledFor } : null;
}

// The renter's view: never includes the landlord's internal reason or the report itself.
async function seekerView(i: Loaded) {
  return {
    ...interestSummary(i),
    message: i.message,
    listing: listingPart(i),
    lister: { name: personName(i.listing.property.lister), listedAs: i.listing.property.listedAs },
    reportStatus: i.report?.status ?? null,
    // The renter can always read exactly what the landlord was told about them.
    introduction: (i.report?.payload as { introduction?: string } | null)?.introduction ?? null,
    inspection: latestInspection(i),
    history: await statusTimeline(i.id),
  };
}

// The landlord's view: minimum renter detail, report status (content only via /report, which is logged).
async function listerView(i: Loaded) {
  const accesses = i.report
    ? await prisma.reportAccessLog.count({ where: { reportId: i.report.id } })
    : 0;
  return {
    ...interestSummary(i),
    message: i.message,
    decisionReason: i.decisionReason,
    listing: listingPart(i),
    seeker: {
      name: personName(i.seeker),
      accountType: i.seeker.userType,
      identityVerified: i.seeker.kycStatus === "VERIFIED",
    },
    report: i.report && { status: i.report.status, reportDate: i.report.reportDate, provider: i.report.provider, timesOpened: accesses },
    terms: { version: i.terms.version, content: i.terms.content },
    inspection: latestInspection(i),
    history: await statusTimeline(i.id),
  };
}

export async function create(req: Request, res: Response) {
  const user = req.user!;
  if (!hasRole(user, "SEEKER")) throw forbidden("Only renter accounts can show interest");
  const listingId = str(req.body?.listingId, "listingId");
  if (req.body?.consentCharacterReport !== true) {
    throw badRequest("Agree to RENTrust introducing you to the landlord");
  }
  const message = str(req.body?.message, "Message", { max: 1000, optional: true }) || null;

  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    include: listingInclude,
  });
  if (!listing || listing.status !== "LIVE" || isRemoved(listing)) throw notFound("This listing isn't available");
  if (listing.property.listerId === user.id) throw badRequest("You can't show interest in your own listing");

  // The gate (spec section 8): verified identity and the current terms version accepted.
  if (!identityCleared(user)) throw forbidden("Complete your identity check before showing interest");
  // Renters also complete their work details: they make the introduction the landlord reads.
  if (user.userType !== "ORG") {
    const missing = await workMissing(user);
    if (missing.length) throw forbidden(`Complete your work details first. Still needed: ${missing.join(", ")}`, "WORK_DETAILS_REQUIRED");
    const household = (user.profile as { householdSize?: number }).householdSize ?? 1;
    const max = listing.property.maxOccupants;
    if (max && household > max) throw forbidden(`This property is for at most ${max} ${max === 1 ? "person" : "people"}, and your household is ${household}`, "TOO_MANY_OCCUPANTS");
  }
  const terms = listing.terms[0];
  const acceptance = terms
    ? await prisma.termsAcceptance.findUnique({ where: { userId_termsId: { userId: user.id, termsId: terms.id } } })
    : null;
  if (!terms || !acceptance) throw forbidden("Read and accept the landlord's current terms first");

  const existing = await prisma.interest.findFirst({
    where: { listingId, seekerId: user.id, status: { in: OPEN_STATUSES } },
  });
  if (existing) throw conflict("You've already shown interest in this property");

  const interest = await prisma.$transaction(async (tx) => {
    const i = await tx.interest.create({
      data: {
        seekerId: user.id,
        listingId,
        termsId: terms.id,
        termsAcceptedAt: acceptance.acceptedAt,
        message,
        // The gate above already confirmed terms and KYC; the steps are recorded just below.
        status: "KYC_CONFIRMED",
      },
    });
    await tx.consent.create({
      data: { userId: user.id, kind: "CHARACTER_REPORT", docVersion: CONSENT_DOC_VERSION, ip: clientIp(req) },
    });
    // Put each step the gate confirmed on the record, in order.
    const step = { interestId: i.id, actorId: user.id };
    await recordInterestStatus(tx, { ...step, from: null, to: "INITIATED" });
    await recordInterestStatus(tx, { ...step, from: "INITIATED", to: "TERMS_ACCEPTED", detail: { termsVersion: terms.version } });
    await recordInterestStatus(tx, { ...step, from: "TERMS_ACCEPTED", to: "KYC_CONFIRMED" });
    await sendIntroduction(tx, { interestId: i.id, seeker: user, listing });
    return i;
  });

  res.status(201).json({ interest: await seekerView(await load(interest.id)) });
}

export async function listMine(req: Request, res: Response) {
  const interests = await prisma.interest.findMany({
    where: { seekerId: req.user!.id },
    include,
    orderBy: { createdAt: "desc" },
  });
  res.json({
    interests: interests.map((i) => ({
      ...interestSummary(i),
      listing: listingPart(i),
      reportStatus: i.report?.status ?? null,
    })),
  });
}

export async function listReceived(req: Request, res: Response) {
  const interests = await prisma.interest.findMany({
    where: { listing: { property: { listerId: req.user!.id } } },
    include,
    orderBy: { createdAt: "desc" },
  });
  res.json({
    interests: interests.map((i) => ({
      ...interestSummary(i),
      listing: listingPart(i),
      seeker: { name: personName(i.seeker), accountType: i.seeker.userType, identityVerified: i.seeker.kycStatus === "VERIFIED" },
      reportStatus: i.report?.status ?? null,
    })),
  });
}

export async function getOne(req: Request, res: Response) {
  const user = req.user!;
  const interest = await load(idParam(req));
  if (interest.seekerId === user.id) return res.json({ view: "seeker", interest: await seekerView(interest) });
  const isLister = interest.listing.property.listerId === user.id;
  if (isLister || hasRole(user, "ADMIN")) {
    return res.json({ view: "lister", canDecide: isLister, interest: await listerView(interest) });
  }
  throw forbidden();
}

// Opening the report is logged every time (spec section 9). The landlord's first look moves the
// interest to AWAITING_DECISION.
export async function openReport(req: Request, res: Response) {
  const user = req.user!;
  const interest = await load(idParam(req));
  const isLister = interest.listing.property.listerId === user.id;
  if (!isLister && !hasRole(user, "ADMIN")) throw forbidden();
  const report = await prisma.characterReport.findUnique({ where: { interestId: interest.id } });
  if (!report || report.status !== "READY") throw conflict("The report isn't ready yet");

  await prisma.$transaction(async (tx) => {
    await tx.reportAccessLog.create({ data: { reportId: report.id, accessedById: user.id, ip: clientIp(req) } });
    await audit(tx, { actorId: user.id, action: "report.accessed", entityType: "CharacterReport", entityId: report.id });
    if (isLister && interest.status === "REPORT_READY") {
      await transitionInterest(tx, { interestId: interest.id, from: "REPORT_READY", to: "AWAITING_DECISION", actorId: user.id });
    }
  });

  const accesses = await prisma.reportAccessLog.findMany({
    where: { reportId: report.id },
    orderBy: { accessedAt: "desc" },
    take: 20,
    include: { accessedBy: true },
  });
  res.json({
    report: {
      provider: report.provider,
      providerRef: report.providerRef,
      source: report.source,
      reportDate: report.reportDate,
      verificationStatus: report.verificationStatus,
      retainUntil: report.retainUntil,
      payload: report.payload,
    },
    accessLog: accesses.map((a) => ({ at: a.accessedAt, by: personName(a.accessedBy) })),
  });
}

export async function decide(req: Request, res: Response) {
  const user = req.user!;
  const interest = await load(idParam(req));
  if (interest.listing.property.listerId !== user.id) throw forbidden();
  if (interest.status !== "AWAITING_DECISION") {
    throw conflict(
      interest.status === "REPORT_READY" || interest.status === "REPORT_REQUESTED"
        ? "Open the character report before deciding"
        : "A decision has already been made",
    );
  }
  const decision = oneOf(req.body?.decision, "decision", ["APPROVE", "REJECT"] as const);
  const reason = note(req.body?.reason, "Reason");
  const status: InterestStatus = decision === "APPROVE" ? "APPROVED" : "REJECTED";
  const ref = listingRef(interest.listing.ref);
  const title = interest.listing.property.title;

  await prisma.$transaction(async (tx) => {
    await transitionInterest(tx, {
      interestId: interest.id,
      from: "AWAITING_DECISION",
      to: status,
      actorId: user.id,
      reason,
      data: { decisionReason: reason, decidedById: user.id, decidedAt: new Date() },
    });
    // The reason stays internal; the renter gets a neutral message either way.
    await notify(tx, {
      userId: interest.seekerId,
      event: `interest.${status.toLowerCase()}`,
      title: decision === "APPROVE" ? `Your interest in ${ref} was approved` : `Update on your interest in ${ref}`,
      body:
        decision === "APPROVE"
          ? `The landlord approved your interest in ${title}. You can now ask RENTrust to inspect the property before you commit.`
          : `The landlord has decided not to go ahead with your interest in ${title}. Your account and checks are unaffected, and you can keep browsing verified listings.`,
      link: `/app/interests/${interest.id}`,
      relatedType: "Interest",
      relatedId: interest.id,
      channels: ["IN_APP", "EMAIL", "SMS"],
    });
  });
  res.json({
    interest: await listerView(await load(interest.id)),
    toast: toast.success(decision === "APPROVE" ? `Interest in ${ref} approved` : `Interest in ${ref} declined`),
  });
}

// A renter can step back any time before a decision, and after an approval too.
const WITHDRAWABLE: InterestStatus[] = ["REPORT_REQUESTED", "REPORT_READY", "AWAITING_DECISION", "APPROVED"];

export async function withdraw(req: Request, res: Response) {
  const user = req.user!;
  const interest = await load(idParam(req));
  if (interest.seekerId !== user.id) throw forbidden();
  if (!WITHDRAWABLE.includes(interest.status)) throw conflict("This interest can no longer be withdrawn");
  const inspection = interest.inspections[0];
  if (inspection?.status === "IN_PROGRESS") throw conflict("An officer is inspecting the property right now. Withdraw once they've finished.");
  await prisma.$transaction(async (tx) => {
    await transitionInterest(tx, { interestId: interest.id, from: WITHDRAWABLE, to: "WITHDRAWN", actorId: user.id });
    // An inspection still waiting for its visit has no point any more.
    if (inspection && ["REQUESTED", "ASSIGNED", "CONFIRMED"].includes(inspection.status)) {
      await transitionInspection(tx, { inspectionId: inspection.id, from: inspection.status, to: "CANCELLED", actorId: user.id, reason: "Interest withdrawn" });
      if (inspection.officerId) {
        await notify(tx, {
          userId: inspection.officerId,
          event: "inspection.cancelled",
          title: `Inspection of ${interest.listing.property.title} cancelled`,
          body: "The renter withdrew their interest, so the inspection is off.",
          link: `/app/inspections/${inspection.id}`,
          relatedType: "Inspection",
          relatedId: inspection.id,
        });
      }
    }
    await notify(tx, {
      userId: interest.listing.property.listerId,
      event: "interest.withdrawn",
      title: `Interest in ${listingRef(interest.listing.ref)} withdrawn`,
      body: interest.status === "APPROVED" ? "The renter you approved has withdrawn. The property is free for others." : "The renter has withdrawn their interest. No decision is needed.",
      link: `/app/enquiries/${interest.id}`,
      relatedType: "Interest",
      relatedId: interest.id,
    });
  });
  res.json({ interest: await seekerView(await load(interest.id)), toast: toast.info("Interest withdrawn") });
}
