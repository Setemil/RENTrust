import type { Request, Response } from "express";
import type { InspectionStatus } from "../../generated/prisma/client";
import { audit } from "../../shared/audit";
import { prisma } from "../../shared/db";
import { badRequest, conflict, forbidden } from "../../shared/errors";
import { listingRef, personName } from "../../shared/format";
import { idParam, note, oneOf, str } from "../../shared/input";
import { notifyAdmins } from "../../shared/notify";
import { toast } from "../../shared/toast";
import { type Area, areasOf } from "../officers/handlers";
import { tell } from "./tell";
import { OPEN_INSPECTION, transitionInspection } from "./status";
import { include, inspectionView, load, viewerOf } from "./view";

// Inspections: a renter whose interest was approved asks for a visit, staff assign an officer,
// and the officer visits (./visit.ts). Status changes go through ./status.ts.

const DAY = 864e5;

// Two or three times the renter can make, from 12 hours to 60 days ahead.
function readSlots(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 3) throw badRequest("Offer two or three times that suit you");
  const now = Date.now();
  const slots = value.map((v) => {
    const at = new Date(str(v, "Time", { max: 40 }));
    if (Number.isNaN(at.getTime())) throw badRequest("One of the times isn't a valid date");
    if (at.getTime() < now + DAY / 2) throw badRequest("Offer times at least 12 hours from now");
    if (at.getTime() > now + 60 * DAY) throw badRequest("Offer times within the next 60 days");
    return at.toISOString();
  });
  if (new Set(slots).size !== slots.length) throw badRequest("Offer different times");
  return slots.sort();
}

export async function request(req: Request, res: Response) {
  const user = req.user!;
  const interestId = str(req.body?.interestId, "interestId", { max: 40 });
  const interest = await prisma.interest.findUnique({ where: { id: interestId }, include: { listing: { include: { property: true } } } });
  if (!interest || interest.seekerId !== user.id) throw forbidden();
  if (interest.status !== "APPROVED") throw conflict("You can request an inspection once the landlord approves your interest");
  const open = await prisma.inspection.findFirst({ where: { interestId, status: { in: OPEN_INSPECTION } } });
  if (open) throw conflict("You already have an inspection for this property");
  const slots = readSlots(req.body?.slots);
  const property = interest.listing.property;
  const ref = listingRef(interest.listing.ref);

  const id = await prisma.$transaction(async (tx) => {
    const created = await tx.inspection.create({ data: { interestId, propertyId: property.id, requestedById: user.id, slots } });
    await tx.inspectionStatusChange.create({ data: { inspectionId: created.id, toStatus: "REQUESTED", actorId: user.id } });
    await audit(tx, { actorId: user.id, action: "inspection.requested", entityType: "Inspection", entityId: created.id, after: { status: "REQUESTED", slots } });
    await notifyAdmins(tx, {
      event: "inspection.requested",
      title: `Inspection requested for ${ref}`,
      body: `${personName(user)} asked for an inspection in ${property.area}, ${property.lga}. Assign an officer who covers the area.`,
      path: "/inspections",
      relatedType: "Inspection",
      relatedId: created.id,
    });
    await tell(tx, [property.listerId], created.id, {
      event: "inspection.requested",
      title: `Inspection requested for ${ref}`,
      body: `The renter you approved asked RENTrust to inspect ${property.title}. We'll tell you when an officer is assigned and the time is set.`,
    });
    return created.id;
  });
  res.status(201).json({ inspection: await inspectionView(await load(id), "renter"), toast: toast.success("Inspection requested") });
}

// The signed-in person's inspections: as renter, landlord or officer.
export async function listMine(req: Request, res: Response) {
  const user = req.user!;
  const rows = await prisma.inspection.findMany({
    where: { OR: [{ requestedById: user.id }, { officerId: user.id }, { property: { listerId: user.id } }] },
    include,
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  res.json({ inspections: await Promise.all(rows.map((i) => inspectionView(i, viewerOf(i, user)!))) });
}

export async function getOne(req: Request, res: Response) {
  const inspection = await load(idParam(req));
  const viewer = viewerOf(inspection, req.user!);
  if (!viewer) throw forbidden();
  res.json({ inspection: await inspectionView(inspection, viewer) });
}

// The renter or staff call it off before the visit starts.
export async function cancel(req: Request, res: Response) {
  const user = req.user!;
  const inspection = await load(idParam(req));
  const viewer = viewerOf(inspection, user);
  if (viewer !== "renter" && viewer !== "staff") throw forbidden();
  const reason = note(req.body?.reason, "Reason");
  const from: InspectionStatus[] = ["REQUESTED", "ASSIGNED", "CONFIRMED"];
  if (!from.includes(inspection.status)) throw conflict("This inspection can no longer be cancelled");
  await prisma.$transaction(async (tx) => {
    await transitionInspection(tx, { inspectionId: inspection.id, from, to: "CANCELLED", actorId: user.id, reason });
    const others = [inspection.property.listerId, inspection.officerId, viewer === "staff" ? inspection.requestedById : null];
    await tell(tx, others, inspection.id, {
      event: "inspection.cancelled",
      title: `Inspection of ${inspection.property.title} cancelled`,
      body: viewer === "staff" ? "RENTrust cancelled this inspection." : "The renter cancelled this inspection.",
    });
  });
  res.json({ inspection: await inspectionView(await load(inspection.id), viewer), toast: toast.info("Inspection cancelled") });
}

// Staff: every inspection in one status, oldest first while it still needs action.
export async function staffList(req: Request, res: Response) {
  const status = req.query.status ? oneOf(req.query.status, "status", ["REQUESTED", "ASSIGNED", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"] as const) : "REQUESTED";
  const rows = await prisma.inspection.findMany({
    where: { status },
    include,
    orderBy: { createdAt: OPEN_INSPECTION.includes(status) ? "asc" : "desc" },
    take: 100,
  });
  res.json({ inspections: await Promise.all(rows.map((i) => inspectionView(i, "staff"))) });
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const covers = (areas: Area[], p: { state: string; lga: string }) => areas.some((a) => same(a.state, p.state) && same(a.lga, p.lga));

// Staff: approved officers, those who cover the property's LGA first. Never the renter or landlord.
export async function officersFor(req: Request, res: Response) {
  const inspection = await load(idParam(req));
  const approved = await prisma.officerApplication.findMany({ where: { status: "APPROVED" }, include: { user: true } });
  const officers = approved
    .filter((a) => a.userId !== inspection.requestedById && a.userId !== inspection.property.listerId)
    .map((a) => ({ id: a.userId, name: personName(a.user), areas: areasOf(a), coversArea: covers(areasOf(a), inspection.property) }))
    .sort((a, b) => Number(b.coversArea) - Number(a.coversArea) || a.name.localeCompare(b.name));
  res.json({ officers });
}

// Staff: give the inspection to an approved officer at one of the renter's times.
export async function assign(req: Request, res: Response) {
  const admin = req.user!;
  const inspection = await load(idParam(req));
  const officerId = str(req.body?.officerId, "officerId", { max: 40 });
  const scheduledFor = str(req.body?.scheduledFor, "scheduledFor", { max: 40 });
  if (!(inspection.slots as string[]).includes(scheduledFor)) throw badRequest("Pick one of the times the renter offered");
  if (officerId === inspection.requestedById || officerId === inspection.property.listerId) throw badRequest("The officer can't be the renter or the landlord");
  const officer = await prisma.officerApplication.findFirst({ where: { userId: officerId, status: "APPROVED" }, include: { user: true } });
  if (!officer) throw badRequest("Pick an approved inspection officer");
  const when = new Date(scheduledFor);

  await prisma.$transaction(async (tx) => {
    await transitionInspection(tx, {
      inspectionId: inspection.id,
      from: "REQUESTED",
      to: "ASSIGNED",
      actorId: admin.id,
      data: { officerId, scheduledFor: when },
      detail: { officerId, scheduledFor },
    });
    const p = inspection.property;
    await tell(tx, [officerId], inspection.id, {
      event: "inspection.assigned",
      title: "New inspection for you",
      body: `${p.title}, ${p.area}, ${p.lga}. Confirm you can make the time, or decline so RENTrust can reassign it.`,
      email: true,
    });
    await tell(tx, [inspection.requestedById, p.listerId], inspection.id, {
      event: "inspection.assigned",
      title: `Inspection of ${p.title} scheduled`,
      body: `${personName(officer.user)} will inspect the property. We'll confirm once they accept the time.`,
    });
  });
  res.json({ inspection: await inspectionView(await load(inspection.id), "staff"), toast: toast.success("Officer assigned") });
}
