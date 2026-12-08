import type { Prisma } from "../../generated/prisma/client";
import { hasRole } from "../../shared/auth";
import type { UserWithRoles } from "../auth/users";
import { prisma } from "../../shared/db";
import { notFound } from "../../shared/errors";
import { listingRef, personName } from "../../shared/format";
import { privateFiles } from "../../shared/privateFiles";
import { inspectionTimeline } from "./status";

// Loading an inspection, working out who is looking at it, and what each of them may see.

// The fixed checklist every officer completes. Each item is marked OK, ISSUE or NA.
export const CHECKLIST = [
  { key: "matchesListing", label: "Rooms, size and features match the listing" },
  { key: "matchesPhotos", label: "The property matches the listing photos" },
  { key: "water", label: "Water supply works" },
  { key: "power", label: "Power, wiring and fittings are safe" },
  { key: "structure", label: "Walls, roof and floors are sound, no damp or leaks" },
  { key: "access", label: "Access road, gate and security as described" },
] as const;

export const include = {
  property: { include: { lister: true, listing: true } },
  requestedBy: true,
  officer: true,
} satisfies Prisma.InspectionInclude;

export type Loaded = Prisma.InspectionGetPayload<{ include: typeof include }>;
export type Viewer = "renter" | "lister" | "officer" | "staff";

export async function load(id: string) {
  const inspection = await prisma.inspection.findUnique({ where: { id }, include });
  if (!inspection) throw notFound("Inspection not found");
  return inspection;
}

// Who the user is to this inspection, or null if they have no business seeing it.
export function viewerOf(i: Loaded, user: UserWithRoles): Viewer | null {
  if (i.officerId === user.id) return "officer";
  if (i.requestedById === user.id) return "renter";
  if (i.property.listerId === user.id) return "lister";
  if (hasRole(user, "ADMIN")) return "staff";
  return null;
}

// What each person sees. Pin coordinates go only to the officer and staff; the landlord's phone
// goes to the officer once they've confirmed the visit, so they can arrange access.
export async function inspectionView(i: Loaded, viewer: Viewer) {
  const p = i.property;
  const fieldWork = viewer === "officer" || viewer === "staff";
  const done = i.status === "COMPLETED";
  const showPhotos = done || fieldWork;
  const checklist = i.checklist as Record<string, string>;
  return {
    id: i.id,
    viewer,
    status: i.status,
    slots: i.slots as string[],
    scheduledFor: i.scheduledFor,
    createdAt: i.createdAt,
    interestId: i.interestId,
    property: {
      id: p.id,
      title: p.title,
      code: p.code,
      address: p.address,
      area: p.area,
      lga: p.lga,
      state: p.state,
      listingId: p.listing?.id ?? null,
      listingRef: p.listing ? listingRef(p.listing.ref) : null,
      pinned: p.lat !== null,
      ...(fieldWork ? { lat: p.lat, lng: p.lng } : {}),
    },
    renter: { name: personName(i.requestedBy) },
    lister: {
      name: personName(p.lister),
      listedAs: p.listedAs,
      ...(viewer === "officer" && ["CONFIRMED", "IN_PROGRESS"].includes(i.status) ? { phone: p.lister.phone } : {}),
    },
    officer: i.officer ? { name: personName(i.officer) } : null,
    checkIn: i.checkedInAt
      ? { at: i.checkedInAt, distanceM: i.checkInDistanceM, matched: i.checkInDistanceM === null ? null : i.checkInDistanceM <= MATCH_RADIUS_M }
      : null,
    checklist: CHECKLIST.map((item) => ({ ...item, result: checklist[item.key] ?? null })),
    notes: done || fieldWork ? i.notes : null,
    outcome: i.outcome,
    completedAt: i.completedAt,
    photos: showPhotos ? await privateFiles("INSPECTION_PHOTO", i.id) : [],
    history: await inspectionTimeline(i.id),
  };
}

// A check-in this close to the lister's pin confirms the location.
export const MATCH_RADIUS_M = 150;
