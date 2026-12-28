// Shapes returned by the API. Kept by hand next to the server controllers.

export type VerifyState = "NOT_STARTED" | "PENDING" | "VERIFIED" | "REJECTED";
export type PropertyType = "RESIDENTIAL" | "SHORT_LET" | "OFFICE";
export type Furnishing = "UNFURNISHED" | "SEMI_FURNISHED" | "FURNISHED";
export type RentPeriod = "YEAR" | "MONTH" | "NIGHT";
export type ListingStatus = "DRAFT" | "PENDING_REVIEW" | "LIVE" | "PAUSED" | "OCCUPIED" | "EXPIRED" | "SUSPENDED";
export type InterestStatus =
  | "INITIATED"
  | "TERMS_ACCEPTED"
  | "KYC_CONFIRMED"
  | "REPORT_REQUESTED"
  | "REPORT_READY"
  | "AWAITING_DECISION"
  | "APPROVED"
  | "REJECTED"
  | "WITHDRAWN";

export type TermsContent = {
  permittedUse: string;
  maxOccupants: number | null;
  pets: "ALLOWED" | "NOT_ALLOWED" | "ASK";
  smoking: "ALLOWED" | "NOT_ALLOWED" | "OUTSIDE_ONLY";
  minimumTermMonths: number | null;
  paymentFrequency: "YEARLY" | "TWICE_YEARLY" | "QUARTERLY" | "MONTHLY" | "PER_STAY";
  cautionDeposit: number | null;
  additional: string[];
};

export type Terms = { id: string; version: number; content: TermsContent; effectiveAt: string };
export type Charge = { label: string; amount: number };

export type PropertyFields = {
  type: PropertyType;
  title: string;
  state: string;
  lga: string;
  area: string;
  address: string | null;
  bedrooms: number;
  bathrooms: number;
  sizeSqm: number | null;
  // The most people who may live or stay there. Null: no limit.
  maxOccupants: number | null;
  furnishing: Furnishing;
  amenities: string[];
  description: string;
  verificationStatus: VerifyState;
  // The property's unique code (RT-XXXX-XXXX), printed as a QR code at the property.
  code: string;
  // Never coordinates: only whether the lister pinned it and whether an officer confirmed it.
  location: PropertyLocation;
};

export type PropertyLocation = { pinned: boolean; pinnedAt: string | null; accuracyM: number | null; confirmedAt: string | null };

export type InterestSummary = {
  id: string;
  status: InterestStatus;
  createdAt: string;
  decidedAt: string | null;
  termsAcceptedAt: string;
  termsVersion: number;
};

// A private file: opens through a link that stops working after a few minutes.
export type PrivateFile = { id: string; name: string | null; format: string; createdAt: string; url: string };

export type Photo = { id: string; url: string; thumb: string; width: number | null; height: number | null };

export type MarketListing = {
  id: string;
  ref: string;
  status: ListingStatus;
  rentAmount: number;
  rentPeriod: RentPeriod;
  serviceCharge: number | null;
  otherCharges: Charge[];
  currency: string;
  availableFrom: string | null;
  publishedAt: string | null;
  photos: Photo[];
  property: PropertyFields;
  lister: { name: string; listedAs: "OWNER" | "AGENT"; identityVerified: boolean };
  terms: Terms | null;
  saved: boolean;
};

export type ListingDetail = MarketListing & {
  isOwn: boolean;
  termsAcceptedAt: string | null;
  interest: InterestSummary | null;
};

export type AccountStatus = {
  emailVerified: boolean;
  phoneVerified: boolean;
  termsAccepted: boolean;
  // The version last accepted, which may be older than consentVersion after an update.
  termsAcceptedVersion: string | null;
  // Which ways a phone code can go right now.
  phoneRoutes: { whatsapp: boolean; sms: boolean };
  // Phone confirmation waits until a phone route is connected; until then it isn't needed.
  phoneCodes: "on" | "coming_soon";
  // How the identity check runs: Dojah, admin review alone (test mode), not available, or paused
  // ("coming soon": nothing waits on it).
  identityChecks: "dojah" | "manual" | "off" | "coming_soon";
  consentVersion: string;
  kycStatus: VerifyState;
  verification: {
    id: string;
    kind: "IDENTITY" | "BUSINESS";
    status: "PENDING" | "APPROVED" | "REJECTED";
    data: Record<string, unknown>;
    createdAt: string;
    reviewedAt: string | null;
    reviewNote: string | null;
  } | null;
};

export type ListingRef = {
  id: string;
  ref: string;
  title: string;
  area: string;
  state: string;
  type: PropertyType;
  rentAmount: number;
  rentPeriod: RentPeriod;
};

export type HistoryEntry = { status: InterestStatus; at: string };

export type SeekerInterest = InterestSummary & {
  message: string | null;
  listing: ListingRef;
  lister: { name: string; listedAs: "OWNER" | "AGENT" };
  reportStatus: "REQUESTED" | "READY" | "FAILED" | null;
  // The sentence the landlord received about the renter.
  introduction: string | null;
  inspection: InspectionLink | null;
  history: HistoryEntry[];
};

export type ListerInterest = InterestSummary & {
  message: string | null;
  decisionReason: string | null;
  listing: ListingRef;
  seeker: { name: string; accountType: "IND" | "ORG"; identityVerified: boolean };
  report: { status: "REQUESTED" | "READY" | "FAILED"; reportDate: string | null; provider: string; timesOpened: number } | null;
  terms: { version: number; content: TermsContent };
  inspection: InspectionLink | null;
  history: HistoryEntry[];
};

export type InterestRow = InterestSummary & {
  listing: ListingRef;
  reportStatus: "REQUESTED" | "READY" | "FAILED" | null;
  seeker?: { name: string; accountType: "IND" | "ORG"; identityVerified: boolean };
};

export type CharacterReport = {
  report: {
    provider: string;
    providerRef: string | null;
    source: string | null;
    reportDate: string | null;
    verificationStatus: string | null;
    retainUntil: string | null;
    // The introduction and the details behind it. The renter gave them; RENTrust checked the
    // workplace email (or holds the business documents).
    payload: {
      introduction?: string;
      name: string;
      gender?: "MALE" | "FEMALE";
      maritalStatus?: "SINGLE" | "MARRIED";
      householdSize?: number;
      employment?: "EMPLOYED" | "SELF_EMPLOYED" | "RETIRED";
      occupation?: string;
      employer?: string;
      branch?: string;
      workAddress?: string;
      workEmailConfirmed?: boolean;
      businessDocumentsSubmitted?: boolean;
    };
  };
  accessLog: { at: string; by: string }[];
};

export type OwnProperty = Omit<PropertyFields, "address" | "location"> & {
  id: string;
  address: string;
  // The lister's own GPS pin.
  lat: number | null;
  lng: number | null;
  pinAccuracyM: number | null;
  pinnedAt: string | null;
  locationVerifiedAt: string | null;
  listedAs: "OWNER" | "AGENT";
  createdAt: string;
  listing: {
    id: string;
    ref: string;
    status: ListingStatus;
    rentAmount: number;
    rentPeriod: RentPeriod;
    serviceCharge: number | null;
    otherCharges: Charge[];
    availableFrom: string | null;
    reviewNote: string | null;
    publishedAt: string | null;
    terms: Terms[];
    interestCounts: Partial<Record<InterestStatus, number>>;
    photos: Photo[];
  };
  // False when this environment has no Cloudinary keys, so uploads are switched off.
  photosEnabled: boolean;
  // Ownership or mandate documents, seen only by the lister and RENTrust staff.
  documents: PrivateFile[];
  verification: {
    kind: "OWNERSHIP" | "MANDATE";
    status: "PENDING" | "APPROVED" | "REJECTED";
    data: Record<string, string>;
    createdAt: string;
    reviewNote: string | null;
  } | null;
};

export type AppNotification = {
  id: string;
  event: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
  alsoSent: { channel: "EMAIL" | "SMS"; status: "SENT" | "SIMULATED" | "FAILED" }[];
};

export type InspectionStatus = "REQUESTED" | "ASSIGNED" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
export type InspectionOutcome = "MATCHES_LISTING" | "MINOR_ISSUES" | "DOES_NOT_MATCH";
export type ChecklistResult = "OK" | "ISSUE" | "NA";

// The latest inspection on an interest, as the interest pages show it.
export type InspectionLink = { id: string; status: InspectionStatus; scheduledFor: string | null };

export type Inspection = {
  id: string;
  // Who is looking: the server trims the record to what each of them may see.
  viewer: "renter" | "lister" | "officer" | "staff";
  status: InspectionStatus;
  slots: string[];
  scheduledFor: string | null;
  createdAt: string;
  interestId: string;
  property: {
    id: string;
    title: string;
    code: string;
    address: string;
    area: string;
    lga: string;
    state: string;
    listingId: string | null;
    listingRef: string | null;
    pinned: boolean;
    // Only for the officer and staff.
    lat?: number | null;
    lng?: number | null;
  };
  renter: { name: string };
  lister: { name: string; listedAs: "OWNER" | "AGENT"; phone?: string };
  officer: { name: string } | null;
  checkIn: { at: string; distanceM: number | null; matched: boolean | null } | null;
  checklist: { key: string; label: string; result: ChecklistResult | null }[];
  notes: string | null;
  outcome: InspectionOutcome | null;
  completedAt: string | null;
  photos: PrivateFile[];
  history: { status: InspectionStatus; at: string }[];
};

export type OfficerArea = { state: string; lga: string };

export type OfficerApplication = {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "REVOKED";
  areas: OfficerArea[];
  experience: string;
  availability: string;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  applicant: { id: string; name: string; email: string; phone: string; identityVerified: boolean };
};
