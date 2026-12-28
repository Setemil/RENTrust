// What the seed creates: the test accounts, their properties, and the stories that tie them
// together (interests, inspections, officer applications). prisma/seed.ts turns this into rows.
// docs/testing/seeded-accounts.md lists the same accounts for testers; keep the two in step.
//
// Everything here is made up. Emails end in .test (a reserved domain that never delivers, and the
// email sender skips it), phone numbers start 0800 000, NINs and CAC numbers are masked or
// obviously fake, and every address says "(test address)".

import type { InspectionOutcome, InspectionStatus, Prisma, RoleName } from "../generated/prisma/client";
import type { Personal, Work } from "../features/account/work";

// ---------- People ----------

export type SeedUser = {
  email: string;
  phone: string;
  role: RoleName;
  userType?: "IND" | "ORG";
  profile: Record<string, string | number | object>;
  // Where their identity or business check stands. NOT_STARTED means no check was submitted.
  kyc: "VERIFIED" | "PENDING" | "REJECTED" | "NOT_STARTED";
  // What they submitted for the check, as the staff Checks page shows it.
  check?: Prisma.InputJsonObject;
  // Why staff sent a REJECTED check back.
  checkNote?: string;
  // False for an account that hasn't confirmed its email and phone yet.
  contactVerified?: boolean;
  suspended?: string; // the reason, when staff have suspended the account
  // One line for testers: what this account is set up to try.
  tryThis: string;
};

// A passed NIN check, masked the way the app stores it. The digits are made up.
const nin = (last4: string, dateOfBirth: string, extra: Record<string, unknown> = {}): Prisma.InputJsonObject => ({
  idType: "NIN",
  idNumber: `•••••••${last4}`,
  dateOfBirth,
  checks: { selfieMatch: true, confidence: 97.6, nameMatches: true, dateOfBirthMatches: true },
  ...extra,
});

const cac = (registeredName: string, rcNumber: string, representativeName: string, representativeRole: string): Prisma.InputJsonObject => ({
  registeredName,
  rcNumber,
  representativeName,
  representativeRole,
  checks: { nameMatches: true, cacStatus: "ACTIVE" },
});

// A renter's profile complete enough to show interest (see workMissing in features/account/work.ts).
// A work email on the seed's made-up company domains counts as confirmed.
function renterProfile(personal: Required<Personal>, work: Work) {
  return { ...personal, work: work.email ? { ...work, emailVerified: true, emailFree: false } : work };
}

export const users: SeedUser[] = [
  // Staff. The admin comes first: the seed uses them as the reviewer of everything below.
  { email: "admin@rentrust.test", phone: "08000000001", role: "ADMIN", profile: { firstName: "Ada", lastName: "Admin" }, kyc: "VERIFIED", check: nin("0001", "1988-02-11"), tryThis: "Staff site: every queue has work in it (checks, listings, officers, inspections), plus users and the audit log" },
  { email: "staff@rentrust.test", phone: "08000000007", role: "ADMIN", profile: { firstName: "Funmilayo", lastName: "Ogunleye" }, kyc: "VERIFIED", check: nin("0007", "1990-09-03"), tryThis: "A second staff account, to see two reviewers in the audit log" },

  // Landlords and agents.
  { email: "landlord@rentrust.test", phone: "08000000002", role: "LANDLORD", profile: { firstName: "Bola", lastName: "Adeyemi" }, kyc: "VERIFIED", check: nin("0002", "1975-06-21"), tryThis: "Four listings, one waiting for review; an interest awaiting your decision; a completed inspection report" },
  { email: "agent@rentrust.test", phone: "08000000003", role: "AGENT", profile: { firstName: "Chidi", lastName: "Okafor" }, kyc: "VERIFIED", check: nin("0003", "1984-11-02"), tryThis: "List as an agent (mandate instead of ownership); two live Abuja listings" },
  { email: "kunle.landlord@rentrust.test", phone: "08000000008", role: "LANDLORD", profile: { firstName: "Kunle", lastName: "Balogun" }, kyc: "VERIFIED", check: nin("0008", "1969-03-14"), tryThis: "Open a new renter introduction (Surulere), resubmit a rejected listing (Ogba), resume a paused one (Ojodu)" },
  { email: "ngozi.landlord@rentrust.test", phone: "08000000009", role: "LANDLORD", profile: { firstName: "Ngozi", lastName: "Okonkwo" }, kyc: "VERIFIED", check: nin("0009", "1972-08-30"), tryThis: "A suspended listing (Mushin), an occupied one (Magodo), and inspections at every stage" },
  { email: "estate@rentrust.test", phone: "08000000010", role: "LANDLORD", userType: "ORG", profile: { orgName: "Harbour Point Properties Ltd" }, kyc: "VERIFIED", check: cac("Harbour Point Properties Ltd", "RC 0000101", "Tobi Martins", "Head of Lettings"), tryThis: "A company landlord (KYB): an office in Victoria Island with a company's interest awaiting decision, and a short let" },
  { email: "ifeoma.landlord@rentrust.test", phone: "08000000011", role: "LANDLORD", profile: { firstName: "Ifeoma", lastName: "Nwankwo" }, kyc: "PENDING", check: nin("0011", "1986-12-05", { checks: { selfieMatch: true, confidence: 91.2, nameMatches: false, dateOfBirthMatches: true }, nameOnRecord: "IFEOMA CHIOMA UDEH", dateOfBirthOnRecord: "1986-12-05" }), tryThis: "A landlord whose identity check is in review (married name differs from the record); a draft listing not yet submitted" },
  { email: "emeka.agent@rentrust.test", phone: "08000000012", role: "AGENT", profile: { firstName: "Emeka", lastName: "Nwosu" }, kyc: "REJECTED", check: nin("0012", "1991-04-17", { checks: { selfieMatch: false, confidence: 14.3, nameMatches: true, dateOfBirthMatches: true } }), checkNote: "Your selfie didn't match the photo on your NIN record. Take a new one facing the camera in good light, and try again.", tryThis: "An agent whose identity check was sent back; their Ilupeju listing waits for review with its mandate unchecked" },

  // Renters.
  { email: "renter@rentrust.test", phone: "08000000004", role: "SEEKER", profile: renterProfile({ firstName: "Tolu", lastName: "Bakare", gender: "MALE", maritalStatus: "SINGLE", householdSize: 1 }, { status: "EMPLOYED", occupation: "engineer", employer: "Seed Ltd", address: "1 Marina, Lagos Island (test address)", email: "tolu@seed-ltd.test" }), kyc: "VERIFIED", check: nin("0004", "1994-01-09"), tryThis: "A clean renter with no interests yet: run the full loop from the start" },
  { email: "company@rentrust.test", phone: "08000000005", role: "SEEKER", userType: "ORG", profile: { orgName: "Kestrel Logistics Ltd" }, kyc: "VERIFIED", check: cac("Kestrel Logistics Ltd", "RC 0000102", "Ngozi Eze", "Operations Director"), tryThis: "Rent as an organisation (KYB); an interest in a Victoria Island office awaiting the landlord" },
  { email: "newrenter@rentrust.test", phone: "08000000006", role: "SEEKER", profile: { firstName: "Halima", lastName: "Sani" }, kyc: "PENDING", check: { idType: "NIN", idNumber: "•••••••0006", dateOfBirth: "1998-07-23" }, tryThis: "The experience while an identity check is still in review" },
  { email: "amaka.renter@rentrust.test", phone: "08000000013", role: "SEEKER", profile: renterProfile({ firstName: "Amaka", lastName: "Eze", gender: "FEMALE", maritalStatus: "MARRIED", householdSize: 3 }, { status: "EMPLOYED", occupation: "accountant", employer: "Lagoon Microfinance Bank", branch: "Yaba", address: "22 Commercial Avenue, Yaba (test address)", email: "amaka.eze@lagoon-mfb.test" }), kyc: "VERIFIED", check: nin("0013", "1989-05-12"), tryThis: "Approved for the Yaba flat, with a finished inspection report to read" },
  { email: "segun.renter@rentrust.test", phone: "08000000014", role: "SEEKER", profile: renterProfile({ firstName: "Segun", lastName: "Olawale", gender: "MALE", maritalStatus: "SINGLE", householdSize: 1 }, { status: "EMPLOYED", occupation: "software developer", employer: "Brightline Payments Ltd", address: "5 Admiralty Way, Lekki (test address)", email: "segun@brightline-pay.test" }), kyc: "VERIFIED", check: nin("0014", "1996-10-28"), tryThis: "Waiting on a decision (Lekki); approved in Gbagada with the officer on site right now" },
  { email: "fatima.renter@rentrust.test", phone: "08000000015", role: "SEEKER", profile: renterProfile({ firstName: "Fatima", lastName: "Bello", gender: "FEMALE", maritalStatus: "MARRIED", householdSize: 4 }, { status: "EMPLOYED", occupation: "teacher", employer: "Sunrise Test School", address: "8 Bode Thomas Street, Surulere (test address)", email: "f.bello@sunrise-school.test" }), kyc: "VERIFIED", check: nin("0015", "1987-02-02"), tryThis: "Introduction sent for the Surulere flat; the landlord hasn't opened it yet" },
  { email: "chinedu.renter@rentrust.test", phone: "08000000016", role: "SEEKER", profile: renterProfile({ firstName: "Chinedu", lastName: "Obi", gender: "MALE", maritalStatus: "MARRIED", householdSize: 2 }, { status: "EMPLOYED", occupation: "pharmacist", employer: "Eko Health Pharmacy", address: "14 Ikorodu Road, Maryland (test address)", email: "chinedu@ekohealth.test" }), kyc: "VERIFIED", check: nin("0016", "1985-07-19"), tryThis: "Approved in Gbagada and waiting for staff to assign an inspector; moved into Magodo after its inspection" },
  { email: "yetunde.renter@rentrust.test", phone: "08000000017", role: "SEEKER", profile: renterProfile({ firstName: "Yetunde", lastName: "Adebayo", gender: "FEMALE", maritalStatus: "MARRIED", householdSize: 2 }, { status: "RETIRED" }), kyc: "VERIFIED", check: nin("0017", "1958-03-25"), tryThis: "A retired renter: one interest declined (Surulere), one inspection cancelled (Gwarinpa)" },
  { email: "ibrahim.renter@rentrust.test", phone: "08000000018", role: "SEEKER", profile: renterProfile({ firstName: "Ibrahim", lastName: "Musa", gender: "MALE", maritalStatus: "SINGLE", householdSize: 1 }, { status: "EMPLOYED", occupation: "civil engineer", employer: "Kaduna Road Works Ltd", address: "3 Awolowo Road, Ikoyi (test address)", email: "ibrahim.musa@kroadworks.test" }), kyc: "VERIFIED", check: nin("0018", "1993-06-06"), tryThis: "Withdrew from Ikoyi; approved in Ajah with an inspector assigned but not yet confirmed" },
  { email: "blessing.renter@rentrust.test", phone: "08000000019", role: "SEEKER", profile: renterProfile({ firstName: "Blessing", lastName: "Okoro", gender: "FEMALE", maritalStatus: "SINGLE", householdSize: 2 }, { status: "EMPLOYED", occupation: "nurse", employer: "Island Test Hospital", address: "1 Broad Street, Lagos Island (test address)", email: "blessing.okoro@island-hospital.test" }), kyc: "VERIFIED", check: nin("0019", "1995-12-14"), tryThis: "Approved in Ikoyi with a confirmed inspection coming up" },
  { email: "tunde.renter@rentrust.test", phone: "08000000020", role: "SEEKER", profile: renterProfile({ firstName: "Tunde", lastName: "Ajayi", gender: "MALE", maritalStatus: "MARRIED", householdSize: 3 }, { status: "EMPLOYED", occupation: "sales manager", employer: "Ajah Motors Test Ltd", address: "Km 20 Lekki-Epe Expressway, Ajah (test address)", email: "tunde@ajahmotors.test" }), kyc: "VERIFIED", check: nin("0020", "1983-09-09"), tryThis: "The officer couldn't get into the Ajah flat: request a new inspection" },
  { email: "kemi.renter@rentrust.test", phone: "08000000021", role: "SEEKER", profile: { firstName: "Kemi", lastName: "Oyelaran", gender: "FEMALE", maritalStatus: "SINGLE", householdSize: 1 }, kyc: "REJECTED", check: nin("0021", "1999-01-30", { checks: { selfieMatch: true, confidence: 95.0, nameMatches: true, dateOfBirthMatches: false }, dateOfBirthOnRecord: "1999-03-01" }), checkNote: "The date of birth you entered doesn't match your NIN record. Check it on your NIN slip and try again.", tryThis: "An identity check sent back by staff; work details not filled in yet" },
  { email: "dayo.renter@rentrust.test", phone: "08000000022", role: "SEEKER", profile: { firstName: "Dayo", lastName: "Akinola", gender: "MALE", maritalStatus: "SINGLE", householdSize: 1 }, kyc: "VERIFIED", check: nin("0022", "1992-11-11"), suspended: "Several listers reported abusive messages; suspended while staff look into it", tryThis: "A suspended account: sign-in is refused. Staff can reactivate it under Users" },
  { email: "uche.renter@rentrust.test", phone: "08000000023", role: "SEEKER", profile: { firstName: "Uche", lastName: "Ibe" }, kyc: "NOT_STARTED", contactVerified: false, tryThis: "Just registered: email and phone not confirmed, no terms accepted, no checks" },

  // Inspection officers. They register as renters and apply; approval adds the OFFICER role.
  { email: "officer@rentrust.test", phone: "08000000024", role: "SEEKER", profile: { firstName: "Olumide", lastName: "Johnson", gender: "MALE", maritalStatus: "MARRIED", householdSize: 4 }, kyc: "VERIFIED", check: nin("0024", "1980-04-04"), tryThis: "Approved officer for the Mainland: one visit in progress (file the report), one completed" },
  { email: "grace.officer@rentrust.test", phone: "08000000025", role: "SEEKER", profile: { firstName: "Grace", lastName: "Etim", gender: "FEMALE", maritalStatus: "SINGLE", householdSize: 1 }, kyc: "VERIFIED", check: nin("0025", "1991-08-08"), tryThis: "Approved officer for Eti-Osa: confirm the Ajah visit, check in at Ikoyi, see a no-show" },
  { email: "sadiq.officer@rentrust.test", phone: "08000000026", role: "SEEKER", profile: { firstName: "Sadiq", lastName: "Lawal", gender: "MALE", maritalStatus: "SINGLE", householdSize: 1 }, kyc: "VERIFIED", check: nin("0026", "1994-02-19"), tryThis: "Officer application waiting for staff (approve or reject it on the staff site)" },
  { email: "bisi.officer@rentrust.test", phone: "08000000027", role: "SEEKER", profile: { firstName: "Bisi", lastName: "Adewale", gender: "FEMALE", maritalStatus: "MARRIED", householdSize: 3 }, kyc: "VERIFIED", check: nin("0027", "1982-10-10"), tryThis: "Officer application rejected: see the note, and apply again" },
  { email: "peter.officer@rentrust.test", phone: "08000000028", role: "SEEKER", profile: { firstName: "Peter", lastName: "Okon", gender: "MALE", maritalStatus: "SINGLE", householdSize: 1 }, kyc: "VERIFIED", check: nin("0028", "1987-05-05"), tryThis: "A revoked officer: no longer sees the officer pages" },
];

// ---------- Officer applications ----------

export type SeedOfficer = {
  officer: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "REVOKED";
  areas: { state: string; lga: string }[];
  experience: string;
  availability: string;
  note?: string; // staff's note on a rejection or revocation
};

export const officers: SeedOfficer[] = [
  { officer: "officer@rentrust.test", status: "APPROVED", areas: [{ state: "Lagos", lga: "Lagos Mainland" }, { state: "Lagos", lga: "Surulere" }, { state: "Lagos", lga: "Kosofe" }, { state: "Lagos", lga: "Shomolu" }, { state: "Lagos", lga: "Mushin" }], experience: "Twelve years as a quantity surveyor; inspects rentals for two estate firms.", availability: "Weekdays 9am to 4pm, Saturday mornings" },
  { officer: "grace.officer@rentrust.test", status: "APPROVED", areas: [{ state: "Lagos", lga: "Eti-Osa" }, { state: "Lagos", lga: "Lagos Island" }], experience: "Facility manager in Lekki for six years; handles move-in and move-out checks.", availability: "Weekdays after 1pm, any Saturday" },
  { officer: "sadiq.officer@rentrust.test", status: "PENDING", areas: [{ state: "Lagos", lga: "Alimosho" }, { state: "Lagos", lga: "Ikeja" }], experience: "Building technologist, four years on residential sites in Alimosho.", availability: "Weekends only" },
  { officer: "bisi.officer@rentrust.test", status: "REJECTED", areas: [{ state: "Lagos", lga: "Ikorodu" }], experience: "Property manager.", availability: "Flexible", note: "Tell us more about the inspections you've done, and which parts of Ikorodu you can reach." },
  { officer: "peter.officer@rentrust.test", status: "REVOKED", areas: [{ state: "Lagos", lga: "Eti-Osa" }], experience: "Estate surveyor, three years.", availability: "Weekdays", note: "Missed three confirmed visits without notice." },
];

// ---------- Properties and listings ----------

// Rough centres of each area, so test listings carry a GPS pin like real ones.
export const PINS: Record<string, [number, number]> = {
  Yaba: [6.5095, 3.3711],
  "Lekki Phase 1": [6.4474, 3.4723],
  "Ikeja GRA": [6.5786, 3.3519],
  "Wuse 2": [9.0796, 7.4697],
  Gwarinpa: [9.1099, 7.4042],
  "Central Business District": [9.0579, 7.4951],
  Surulere: [6.4989, 3.3532],
  Gbagada: [6.5552, 3.3896],
  Akoka: [6.5239, 3.3891],
  Ogba: [6.6261, 3.3408],
  Ojodu: [6.6406, 3.3713],
  Ikoyi: [6.4521, 3.4352],
  Ajah: [6.4672, 3.5753],
  Magodo: [6.6194, 3.3869],
  Mushin: [6.5302, 3.3497],
  "Victoria Island": [6.4281, 3.4219],
  Oniru: [6.4344, 3.4497],
  Ilupeju: [6.5536, 3.3569],
  Ikota: [6.4450, 3.5550],
};

export const terms = (overrides: Partial<Record<string, unknown>> = {}): Prisma.InputJsonObject => ({
  permittedUse: "Residential use by the named tenant and household",
  maxOccupants: 4,
  pets: "ASK",
  smoking: "NOT_ALLOWED",
  minimumTermMonths: 12,
  paymentFrequency: "YEARLY",
  cautionDeposit: 300000,
  additional: ["No structural changes without written consent", "Tenant pays electricity and water bills directly"],
  ...overrides,
});

export type SeedListing = {
  owner: string;
  // REJECTED means staff sent it back: the app keeps it as a DRAFT with their note.
  status: "DRAFT" | "PENDING_REVIEW" | "REJECTED" | "LIVE" | "PAUSED" | "OCCUPIED" | "SUSPENDED";
  // Whether staff have checked the ownership or mandate documents. Listings past review always are.
  propertyVerified: boolean;
  note?: string; // staff's note on a rejection or suspension
  property: Omit<Prisma.PropertyCreateWithoutListerInput, "listing" | "code">;
  listing: { rentAmount: number; rentPeriod: "YEAR" | "MONTH" | "NIGHT"; serviceCharge?: number; otherCharges?: { label: string; amount: number }[] };
  terms: Prisma.InputJsonObject;
};

const legal = (amount: number) => [{ label: "Legal fee", amount }];
const agencyAndLegal = (amount: number) => [{ label: "Agency fee", amount }, { label: "Legal fee", amount }];

// Titles must be unique: interests and saved listings below point at listings by title.
export const listings: SeedListing[] = [
  // Bola Adeyemi
  {
    owner: "landlord@rentrust.test", status: "LIVE", propertyVerified: true,
    property: {
      type: "RESIDENTIAL", title: "Two-bedroom flat off Herbert Macaulay Way", state: "Lagos", lga: "Lagos Mainland", area: "Yaba",
      address: "14 Test Close, Yaba (test address)", bedrooms: 2, bathrooms: 2, sizeSqm: 95, furnishing: "UNFURNISHED",
      amenities: ["Prepaid meter", "Borehole", "Gated compound", "Parking for one car"],
      description: "Second-floor flat in a block of six. Tiled throughout, fitted kitchen, both bedrooms en suite. Ten minutes' walk to the Yaba bus terminal.",
    },
    listing: { rentAmount: 2_400_000, rentPeriod: "YEAR", serviceCharge: 250_000, otherCharges: legal(240_000) },
    terms: terms(),
  },
  {
    owner: "landlord@rentrust.test", status: "LIVE", propertyVerified: true,
    property: {
      type: "RESIDENTIAL", title: "Three-bedroom terrace with BQ", state: "Lagos", lga: "Eti-Osa", area: "Lekki Phase 1",
      address: "3 Sample Street, Lekki Phase 1 (test address)", bedrooms: 3, bathrooms: 4, sizeSqm: 180, furnishing: "SEMI_FURNISHED",
      amenities: ["24-hour security", "Shared generator", "Boys' quarters", "Two parking spaces", "Water treatment"],
      description: "End-of-terrace house in an estate of twelve. Fitted wardrobes, kitchen appliances included, separate boys' quarters with its own entrance.",
    },
    listing: { rentAmount: 8_500_000, rentPeriod: "YEAR", serviceCharge: 1_200_000, otherCharges: legal(850_000) },
    terms: terms({ maxOccupants: 6, cautionDeposit: 1_000_000 }),
  },
  {
    owner: "landlord@rentrust.test", status: "LIVE", propertyVerified: true,
    property: {
      type: "RESIDENTIAL", title: "Mini flat in quiet close", state: "FCT Abuja", lga: "Bwari", area: "Gwarinpa",
      address: "21 Example Avenue, Gwarinpa (test address)", bedrooms: 1, bathrooms: 1, sizeSqm: 48, furnishing: "UNFURNISHED",
      amenities: ["Prepaid meter", "Borehole", "Gated compound"],
      description: "Ground-floor one-bedroom flat with a small kitchen and a shared courtyard.",
    },
    listing: { rentAmount: 1_200_000, rentPeriod: "YEAR", serviceCharge: 100_000 },
    terms: terms({ maxOccupants: 2, cautionDeposit: 150_000 }),
  },
  {
    owner: "landlord@rentrust.test", status: "PENDING_REVIEW", propertyVerified: false,
    property: {
      type: "RESIDENTIAL", title: "Four-bedroom detached house", state: "Lagos", lga: "Ikeja", area: "Ikeja GRA",
      address: "7 Placeholder Road, Ikeja GRA (test address)", bedrooms: 4, bathrooms: 5, sizeSqm: 320, furnishing: "UNFURNISHED",
      amenities: ["Garden", "Boys' quarters", "Generator house", "Four parking spaces"],
      description: "Detached house on a corner plot. Waiting for RENTrust review.",
    },
    listing: { rentAmount: 15_000_000, rentPeriod: "YEAR", serviceCharge: 0 },
    terms: terms({ maxOccupants: 8, cautionDeposit: 1_500_000 }),
  },

  // Chidi Okafor (agent)
  {
    owner: "agent@rentrust.test", status: "LIVE", propertyVerified: true,
    property: {
      type: "SHORT_LET", title: "Furnished studio, short stays", state: "FCT Abuja", lga: "Abuja Municipal", area: "Wuse 2",
      address: "Flat 4, 9 Demo Crescent, Wuse 2 (test address)", bedrooms: 1, bathrooms: 1, sizeSqm: 42, furnishing: "FURNISHED",
      amenities: ["Wi-Fi", "Air conditioning", "Inverter backup", "Weekly cleaning", "Smart TV"],
      description: "Self-contained studio close to Banex Plaza. Sleeps two. Minimum stay three nights.",
    },
    listing: { rentAmount: 55_000, rentPeriod: "NIGHT", otherCharges: [{ label: "Cleaning fee (per stay)", amount: 15_000 }] },
    terms: terms({ permittedUse: "Short stay, up to two guests", maxOccupants: 2, pets: "NOT_ALLOWED", minimumTermMonths: null, paymentFrequency: "PER_STAY", cautionDeposit: 50_000, additional: ["No parties or events", "Quiet hours 10pm to 7am"] }),
  },
  {
    owner: "agent@rentrust.test", status: "LIVE", propertyVerified: true,
    property: {
      type: "OFFICE", title: "Open-plan office floor, 120 sqm", state: "FCT Abuja", lga: "Abuja Municipal", area: "Central Business District",
      address: "Floor 3, Test House, CBD (test address)", bedrooms: 0, bathrooms: 2, sizeSqm: 120, furnishing: "UNFURNISHED",
      amenities: ["Lift", "Dedicated generator", "Fibre-ready", "Six parking spaces", "Reception shared with building"],
      description: "Whole third floor of a four-storey office building. Two washrooms, kitchenette, partitioning allowed with consent.",
    },
    listing: { rentAmount: 18_000_000, rentPeriod: "YEAR", serviceCharge: 3_600_000, otherCharges: agencyAndLegal(1_800_000) },
    terms: terms({ permittedUse: "Office use only; no residential occupation", maxOccupants: 40, pets: "NOT_ALLOWED", minimumTermMonths: 24, cautionDeposit: 2_000_000, additional: ["Partitioning only with the landlord's written approval", "Signage subject to building rules"] }),
  },

  // Kunle Balogun
  {
    owner: "kunle.landlord@rentrust.test", status: "LIVE", propertyVerified: true,
    property: {
      type: "RESIDENTIAL", title: "Three-bedroom flat near Bode Thomas", state: "Lagos", lga: "Surulere", area: "Surulere",
      address: "9 Trial Street, off Bode Thomas, Surulere (test address)", bedrooms: 3, bathrooms: 3, sizeSqm: 140, maxOccupants: 5, furnishing: "UNFURNISHED",
      amenities: ["Prepaid meter", "Borehole", "Gated compound", "Parking for two cars", "POP ceilings"],
      description: "First floor of a block of four. Large living room, kitchen with store, master bedroom en suite. Walking distance to Bode Thomas shops.",
    },
    listing: { rentAmount: 4_500_000, rentPeriod: "YEAR", serviceCharge: 300_000, otherCharges: legal(450_000) },
    terms: terms({ maxOccupants: 5, cautionDeposit: 450_000 }),
  },
  {
    owner: "kunle.landlord@rentrust.test", status: "LIVE", propertyVerified: true,
    property: {
      type: "RESIDENTIAL", title: "Two-bedroom flat in Gbagada Phase 2", state: "Lagos", lga: "Kosofe", area: "Gbagada",
      address: "4 Mock Avenue, Gbagada Phase 2 (test address)", bedrooms: 2, bathrooms: 2, sizeSqm: 100, furnishing: "UNFURNISHED",
      amenities: ["Prepaid meter", "Borehole", "Estate security", "Parking for one car"],
      description: "Ground-floor flat in a quiet estate street, five minutes from the Gbagada expressway. Newly painted.",
    },
    listing: { rentAmount: 3_200_000, rentPeriod: "YEAR", serviceCharge: 200_000, otherCharges: legal(320_000) },
    terms: terms({ maxOccupants: 4, cautionDeposit: 320_000 }),
  },
  {
    owner: "kunle.landlord@rentrust.test", status: "PENDING_REVIEW", propertyVerified: true,
    property: {
      type: "RESIDENTIAL", title: "Self-contained studio near UNILAG", state: "Lagos", lga: "Shomolu", area: "Akoka",
      address: "2 Sample Lane, Akoka (test address)", bedrooms: 1, bathrooms: 1, sizeSqm: 30, maxOccupants: 1, furnishing: "SEMI_FURNISHED",
      amenities: ["Prepaid meter", "Shared borehole", "Wardrobe", "Kitchenette"],
      description: "Self-contained room with its own kitchenette and shower, ten minutes' walk from the university gate. Suits one person.",
    },
    listing: { rentAmount: 1_100_000, rentPeriod: "YEAR", serviceCharge: 60_000 },
    terms: terms({ maxOccupants: 1, pets: "NOT_ALLOWED", cautionDeposit: 100_000 }),
  },
  {
    owner: "kunle.landlord@rentrust.test", status: "REJECTED", propertyVerified: true,
    note: "The rent says per month but the description says per year. Correct whichever is wrong and submit again.",
    property: {
      type: "RESIDENTIAL", title: "Mini flat in Ogba", state: "Lagos", lga: "Ikeja", area: "Ogba",
      address: "11 Example Road, Ogba (test address)", bedrooms: 1, bathrooms: 1, sizeSqm: 45, furnishing: "UNFURNISHED",
      amenities: ["Prepaid meter", "Borehole"],
      description: "One-bedroom flat, rent ₦1,500,000 per year, close to Ogba bus stop.",
    },
    listing: { rentAmount: 125_000, rentPeriod: "MONTH" },
    terms: terms({ maxOccupants: 2, paymentFrequency: "MONTHLY", cautionDeposit: 125_000 }),
  },
  {
    owner: "kunle.landlord@rentrust.test", status: "PAUSED", propertyVerified: true,
    property: {
      type: "RESIDENTIAL", title: "Mini flat at Ojodu Berger", state: "Lagos", lga: "Ikeja", area: "Ojodu",
      address: "6 Trial Close, Ojodu (test address)", bedrooms: 1, bathrooms: 1, sizeSqm: 50, furnishing: "UNFURNISHED",
      amenities: ["Prepaid meter", "Borehole", "Gated compound"],
      description: "Paused while the kitchen is retiled. Back in January.",
    },
    listing: { rentAmount: 1_400_000, rentPeriod: "YEAR", serviceCharge: 100_000 },
    terms: terms({ maxOccupants: 2, cautionDeposit: 140_000 }),
  },

  // Ngozi Okonkwo
  {
    owner: "ngozi.landlord@rentrust.test", status: "LIVE", propertyVerified: true,
    property: {
      type: "RESIDENTIAL", title: "Three-bedroom apartment in Ikoyi", state: "Lagos", lga: "Eti-Osa", area: "Ikoyi",
      address: "Flat 2B, 5 Placeholder Drive, Ikoyi (test address)", bedrooms: 3, bathrooms: 4, sizeSqm: 210, furnishing: "SEMI_FURNISHED",
      amenities: ["Swimming pool", "Gym", "24-hour power", "Lift", "Two parking spaces", "Water treatment"],
      description: "Serviced apartment in a block of eight with pool and gym. Fitted kitchen, all rooms en suite, guest toilet.",
    },
    listing: { rentAmount: 18_000_000, rentPeriod: "YEAR", serviceCharge: 3_000_000, otherCharges: agencyAndLegal(1_800_000) },
    terms: terms({ maxOccupants: 5, cautionDeposit: 2_000_000, minimumTermMonths: 24 }),
  },
  {
    owner: "ngozi.landlord@rentrust.test", status: "LIVE", propertyVerified: true,
    property: {
      type: "RESIDENTIAL", title: "Two-bedroom flat off Ajah roundabout", state: "Lagos", lga: "Eti-Osa", area: "Ajah",
      address: "17 Demo Street, Ajah (test address)", bedrooms: 2, bathrooms: 3, sizeSqm: 110, furnishing: "UNFURNISHED",
      amenities: ["Prepaid meter", "Borehole", "Gated compound", "Parking for one car"],
      description: "Top-floor flat in a new block of six. Both bedrooms en suite plus a guest toilet.",
    },
    listing: { rentAmount: 3_800_000, rentPeriod: "YEAR", serviceCharge: 250_000, otherCharges: legal(380_000) },
    terms: terms({ maxOccupants: 4, cautionDeposit: 380_000 }),
  },
  {
    owner: "ngozi.landlord@rentrust.test", status: "OCCUPIED", propertyVerified: true,
    property: {
      type: "RESIDENTIAL", title: "Four-bedroom duplex in Magodo", state: "Lagos", lga: "Kosofe", area: "Magodo",
      address: "12 Sample Crescent, Magodo Phase 2 (test address)", bedrooms: 4, bathrooms: 5, sizeSqm: 300, furnishing: "UNFURNISHED",
      amenities: ["Estate security", "Boys' quarters", "Generator house", "Three parking spaces"],
      description: "Semi-detached duplex in a gated estate. Let through RENTrust.",
    },
    listing: { rentAmount: 9_000_000, rentPeriod: "YEAR", serviceCharge: 600_000, otherCharges: legal(900_000) },
    terms: terms({ maxOccupants: 7, cautionDeposit: 900_000 }),
  },
  {
    owner: "ngozi.landlord@rentrust.test", status: "SUSPENDED", propertyVerified: true,
    note: "Renters report the room is already let. Suspended until the landlord confirms it is free.",
    property: {
      type: "RESIDENTIAL", title: "Room and parlour in Mushin", state: "Lagos", lga: "Mushin", area: "Mushin",
      address: "30 Mock Road, Mushin (test address)", bedrooms: 1, bathrooms: 1, sizeSqm: 35, furnishing: "UNFURNISHED",
      amenities: ["Shared borehole", "Prepaid meter"],
      description: "Room and parlour with a private toilet, shared kitchen.",
    },
    listing: { rentAmount: 700_000, rentPeriod: "YEAR" },
    terms: terms({ maxOccupants: 2, cautionDeposit: 70_000 }),
  },

  // Harbour Point Properties Ltd (company landlord)
  {
    owner: "estate@rentrust.test", status: "LIVE", propertyVerified: true,
    property: {
      type: "OFFICE", title: "Serviced office suite in Victoria Island", state: "Lagos", lga: "Eti-Osa", area: "Victoria Island",
      address: "Suite 504, Test Towers, Adeola Odeku Street, Victoria Island (test address)", bedrooms: 0, bathrooms: 2, sizeSqm: 200, furnishing: "FURNISHED",
      amenities: ["24-hour power", "Lift", "Fibre internet", "Meeting room", "Eight parking spaces", "Reception"],
      description: "Fitted fifth-floor suite with twenty workstations, two offices and a meeting room. Service charge covers power and cleaning.",
    },
    listing: { rentAmount: 28_000_000, rentPeriod: "YEAR", serviceCharge: 5_000_000, otherCharges: legal(2_800_000) },
    terms: terms({ permittedUse: "Office use only", maxOccupants: 30, pets: "NOT_ALLOWED", minimumTermMonths: 24, cautionDeposit: 3_000_000, additional: ["Fit-out changes need the landlord's written approval"] }),
  },
  {
    owner: "estate@rentrust.test", status: "LIVE", propertyVerified: true,
    property: {
      type: "SHORT_LET", title: "One-bedroom short let in Oniru", state: "Lagos", lga: "Eti-Osa", area: "Oniru",
      address: "Apartment 3C, 8 Demo Road, Oniru (test address)", bedrooms: 1, bathrooms: 1, sizeSqm: 65, furnishing: "FURNISHED",
      amenities: ["Wi-Fi", "Air conditioning", "24-hour power", "Netflix", "Daily cleaning", "Beach five minutes away"],
      description: "Furnished one-bedroom apartment for short stays. Sleeps two. Minimum two nights.",
    },
    listing: { rentAmount: 85_000, rentPeriod: "NIGHT", otherCharges: [{ label: "Cleaning fee (per stay)", amount: 20_000 }] },
    terms: terms({ permittedUse: "Short stay, up to two guests", maxOccupants: 2, pets: "NOT_ALLOWED", minimumTermMonths: null, paymentFrequency: "PER_STAY", cautionDeposit: 100_000, additional: ["No parties or events"] }),
  },

  // Ifeoma Nwankwo (identity in review): a draft, never submitted.
  {
    owner: "ifeoma.landlord@rentrust.test", status: "DRAFT", propertyVerified: false,
    property: {
      type: "RESIDENTIAL", title: "Four-bedroom terrace in Ikota", state: "Lagos", lga: "Eti-Osa", area: "Ikota",
      address: "5 Example Close, Ikota (test address)", bedrooms: 4, bathrooms: 5, sizeSqm: 260, furnishing: "UNFURNISHED",
      amenities: ["Estate security", "Boys' quarters", "Two parking spaces"],
      description: "Terrace house in a gated estate off the Lekki-Epe expressway.",
    },
    listing: { rentAmount: 7_500_000, rentPeriod: "YEAR", serviceCharge: 500_000 },
    terms: terms({ maxOccupants: 6, cautionDeposit: 750_000 }),
  },

  // Emeka Nwosu (agent, identity sent back): waiting for review, mandate not yet checked.
  {
    owner: "emeka.agent@rentrust.test", status: "PENDING_REVIEW", propertyVerified: false,
    property: {
      type: "RESIDENTIAL", title: "Two-bedroom flat in Ilupeju", state: "Lagos", lga: "Mushin", area: "Ilupeju",
      address: "19 Trial Avenue, Ilupeju (test address)", bedrooms: 2, bathrooms: 2, sizeSqm: 90, furnishing: "UNFURNISHED",
      amenities: ["Prepaid meter", "Borehole", "Parking for one car"],
      description: "Second-floor flat near the Ilupeju bypass. Listed on behalf of the owner.",
    },
    listing: { rentAmount: 3_000_000, rentPeriod: "YEAR", serviceCharge: 150_000, otherCharges: agencyAndLegal(300_000) },
    terms: terms({ maxOccupants: 4, cautionDeposit: 300_000 }),
  },
];

// ---------- Interests and inspections ----------

export type SeedInspection = {
  status: InspectionStatus;
  officer?: string; // needed from ASSIGNED on
  outcome?: InspectionOutcome; // COMPLETED only
  issues?: string[]; // checklist keys marked ISSUE (see CHECKLIST in features/inspections/view.ts)
  notes?: string;
  reason?: string; // why it was cancelled, or why the officer couldn't get in
};

export type SeedInterest = {
  renter: string;
  listing: string; // the property title
  // Where it rests. The steps before REPORT_READY pass in the same moment the renter shows
  // interest, so they appear in each interest's history rather than as a resting status.
  status: "REPORT_READY" | "AWAITING_DECISION" | "APPROVED" | "REJECTED" | "WITHDRAWN";
  message?: string;
  reason?: string; // the landlord's internal reason for the decision
  inspection?: SeedInspection;
};

export const interests: SeedInterest[] = [
  {
    renter: "amaka.renter@rentrust.test", listing: "Two-bedroom flat off Herbert Macaulay Way", status: "APPROVED",
    message: "We'd like to move in by February. My husband and I both work in Yaba.",
    reason: "Works nearby, steady income, small household.",
    inspection: { status: "COMPLETED", officer: "officer@rentrust.test", outcome: "MINOR_ISSUES", issues: ["water"], notes: "Kitchen tap drips and water pressure upstairs is low. Everything else matches the listing." },
  },
  { renter: "segun.renter@rentrust.test", listing: "Three-bedroom terrace with BQ", status: "AWAITING_DECISION", message: "Looking for somewhere quiet to work from home. Happy to pay two years up front." },
  {
    renter: "segun.renter@rentrust.test", listing: "Two-bedroom flat in Gbagada Phase 2", status: "APPROVED", reason: "Good fit.",
    inspection: { status: "IN_PROGRESS", officer: "officer@rentrust.test" },
  },
  { renter: "fatima.renter@rentrust.test", listing: "Three-bedroom flat near Bode Thomas", status: "REPORT_READY", message: "The school where I teach is around the corner." },
  { renter: "yetunde.renter@rentrust.test", listing: "Three-bedroom flat near Bode Thomas", status: "REJECTED", reason: "Wants to move in March; I need someone from January." },
  {
    renter: "yetunde.renter@rentrust.test", listing: "Mini flat in quiet close", status: "APPROVED", reason: "Quiet couple, ideal for the ground floor.",
    inspection: { status: "CANCELLED", reason: "We've decided to stay in Lagos for now." },
  },
  {
    renter: "chinedu.renter@rentrust.test", listing: "Two-bedroom flat in Gbagada Phase 2", status: "APPROVED", reason: "Pharmacist, two people, references fine.",
    inspection: { status: "REQUESTED" },
  },
  {
    renter: "chinedu.renter@rentrust.test", listing: "Four-bedroom duplex in Magodo", status: "APPROVED", reason: "Agreed terms by phone.",
    inspection: { status: "COMPLETED", officer: "officer@rentrust.test", outcome: "MATCHES_LISTING", notes: "All as listed." },
  },
  {
    renter: "blessing.renter@rentrust.test", listing: "Three-bedroom apartment in Ikoyi", status: "APPROVED", reason: "Sharing with her sister; both employed.",
    inspection: { status: "CONFIRMED", officer: "grace.officer@rentrust.test" },
  },
  { renter: "ibrahim.renter@rentrust.test", listing: "Three-bedroom apartment in Ikoyi", status: "WITHDRAWN" },
  {
    renter: "ibrahim.renter@rentrust.test", listing: "Two-bedroom flat off Ajah roundabout", status: "APPROVED", reason: "Single professional.",
    inspection: { status: "ASSIGNED", officer: "grace.officer@rentrust.test" },
  },
  {
    renter: "tunde.renter@rentrust.test", listing: "Two-bedroom flat off Ajah roundabout", status: "APPROVED", reason: "Family of three, fine.",
    inspection: { status: "NO_SHOW", officer: "grace.officer@rentrust.test", reason: "Gate locked and nobody answered the landlord's number." },
  },
  { renter: "company@rentrust.test", listing: "Serviced office suite in Victoria Island", status: "AWAITING_DECISION", message: "For our Lagos team of twenty-two. We can start in February." },
];

// Listings renters have saved, so the Saved filter has something in it.
export const saved: { renter: string; listing: string }[] = [
  { renter: "renter@rentrust.test", listing: "Two-bedroom flat in Gbagada Phase 2" },
  { renter: "renter@rentrust.test", listing: "One-bedroom short let in Oniru" },
  { renter: "fatima.renter@rentrust.test", listing: "Two-bedroom flat off Ajah roundabout" },
  { renter: "segun.renter@rentrust.test", listing: "Three-bedroom apartment in Ikoyi" },
];
