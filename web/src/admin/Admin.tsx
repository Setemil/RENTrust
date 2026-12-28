import { useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import button from "../components/Button.module.css";
import { Field, SelectField, TextAreaField, formStyles } from "../app/Form";
import { dateTime, interestStatusLabel, listingStatusLabel, money, rent, shortDate, termsRows, typeLabel } from "../app/format";
import type { ListingStatus, RentPeriod, TermsContent, Photo, PrivateFile } from "../app/types";
import { Empty, ErrorNote, Loading, Page, Schedule, Status, uiStyles } from "../app/ui";
import { Gallery } from "../app/Photos";
import { PrivateFiles } from "../app/PrivateFiles";
import { useAction, useApi } from "../app/useApi";
import { interestBeacon } from "../app/pages/Interests";
import { listingBeacon } from "../app/pages/Properties";
import styles from "./Admin.module.css";
import table from "../app/pages/Table.module.css";

// The staff site's queues. Each page is one queue or record; StaffShell.tsx draws the frame.

// Approve straight away, or open a note field to reject / send back. Notes go to the person.
export function DecisionBar({
  approveLabel,
  rejectLabel,
  onDecide,
  approveBlocked,
  approveHidden,
}: {
  approveLabel: string;
  rejectLabel: string;
  onDecide: (decision: "APPROVE" | "REJECT", note?: string) => Promise<boolean>;
  approveBlocked?: string;
  // For a single "needs a note" action, such as revoking or cancelling.
  approveHidden?: boolean;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [pending, setPending] = useState(false);
  const [noteError, setNoteError] = useState("");

  async function go(decision: "APPROVE" | "REJECT", note?: string) {
    setPending(true);
    const ok = await onDecide(decision, note);
    if (!ok) setPending(false);
  }

  async function handleReject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get("note") ?? "").trim();
    if (!note) return setNoteError("Say what needs fixing. They'll see this note.");
    await go("REJECT", note);
  }

  if (rejecting) {
    return (
      <form className={`${formStyles.form} ${styles.reject}`} onSubmit={handleReject} noValidate>
        <TextAreaField label="Note to the person" name="note" rows={2} maxLength={500} error={noteError} autoFocus onInput={() => setNoteError("")} />
        <div className={formStyles.actionsRow}>
          <button type="submit" className={`${button.button} ${button.small}`} disabled={pending}>
            {pending ? "Saving…" : rejectLabel}
          </button>
          <button type="button" className={uiStyles.linkButton} onClick={() => setRejecting(false)}>
            Cancel
          </button>
        </div>
      </form>
    );
  }
  return (
    <div className={styles.decide}>
      {!approveHidden && (
        <button type="button" className={`${button.button} ${button.small}`} disabled={pending || Boolean(approveBlocked)} onClick={() => go("APPROVE")}>
          {approveLabel}
        </button>
      )}
      <button type="button" className={`${button.button} ${button.outline} ${button.small}`} disabled={pending} onClick={() => setRejecting(true)}>
        {rejectLabel}…
      </button>
      {approveBlocked && <span className={`${uiStyles.small} ${uiStyles.muted}`}>{approveBlocked}</span>}
    </div>
  );
}

type VerificationRow = {
  id: string;
  subjectType: "USER" | "PROPERTY";
  kind: "IDENTITY" | "BUSINESS" | "OWNERSHIP" | "MANDATE";
  status: "PENDING" | "APPROVED" | "REJECTED";
  data: Record<string, unknown>;
  provider: string;
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  reviewedBy: string | null;
  submittedBy: { id: string; name: string; email: string; phone: string; userType: string; kycStatus: string; emailVerified: boolean; phoneVerified: boolean };
  property?: { id: string; title: string; address: string; area: string; state: string; ref: string | null; listedAs: string };
  documents: PrivateFile[];
};

const kindLabel = { IDENTITY: "Identity (KYC)", BUSINESS: "Business (KYB)", OWNERSHIP: "Ownership", MANDATE: "Agent's authority" };
const fieldLabel: Record<string, string> = {
  idType: "ID document",
  idNumber: "ID number (masked)",
  dateOfBirth: "Date of birth",
  registeredName: "Registered name",
  rcNumber: "CAC number",
  representativeName: "Representative",
  representativeRole: "Their role",
  documentType: "Document",
  reference: "Reference",
  notes: "Notes",
  documentCount: "Copies uploaded",
  nameOnRecord: "Name on record",
  dateOfBirthOnRecord: "Date of birth on record",
};

type Checks = { selfieMatch?: boolean; confidence?: number | null; nameMatches?: boolean; dateOfBirthMatches?: boolean; cacStatus?: string | null };
const yesNo = (ok: boolean | undefined) => <Status state={ok ? "verified" : "rejected"} size="sm">{ok ? "Matches" : "Doesn't match"}</Status>;

// What was submitted, then what Dojah found, so a reviewer sees the mismatch at a glance.
function checkRows(v: VerificationRow) {
  const { checks, ...fields } = v.data as Record<string, unknown> & { checks?: Checks };
  const rows: { label: string; value: ReactNode }[] = Object.entries(fields)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([k, value]) => ({ label: fieldLabel[k] ?? k, value: valueLabel[String(value)] ?? String(value) }));
  rows.push({ label: "Checked by", value: v.provider });
  if (checks?.selfieMatch !== undefined) rows.push({ label: "Selfie", value: <>{yesNo(checks.selfieMatch)} {checks.confidence != null && <span className={uiStyles.muted}>{checks.confidence.toFixed(1)}%</span>}</> });
  if (checks?.nameMatches !== undefined) rows.push({ label: v.kind === "BUSINESS" ? "Registered name" : "Name", value: yesNo(checks.nameMatches) });
  if (checks?.dateOfBirthMatches !== undefined) rows.push({ label: "Date of birth", value: yesNo(checks.dateOfBirthMatches) });
  if (checks?.cacStatus) rows.push({ label: "CAC status", value: checks.cacStatus });
  return rows;
}
const valueLabel: Record<string, string> = {
  NIN: "NIN",
  PASSPORT: "International passport",
  DRIVERS_LICENCE: "Driver's licence",
  VOTERS_CARD: "Voter's card",
  CERTIFICATE_OF_OCCUPANCY: "Certificate of Occupancy",
  DEED_OF_ASSIGNMENT: "Deed of Assignment",
  GOVERNORS_CONSENT: "Governor's Consent",
  SURVEY_PLAN: "Survey plan",
  LETTER_OF_AUTHORITY: "Letter of authority",
  MANAGEMENT_AGREEMENT: "Management agreement",
  POWER_OF_ATTORNEY: "Power of attorney",
  OTHER: "Other",
};

export function StatusFilter({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className={styles.filter}>
      <SelectField label="Show" name="status" value={value} onChange={(e) => onChange(e.target.value)} options={options} />
    </div>
  );
}

function Checks({ subject }: { subject: "USER" | "PROPERTY" }) {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "PENDING";
  const { data, error, loading, reload } = useApi<{ verifications: VerificationRow[] }>(`/admin/verifications?subject=${subject}&status=${status}`);
  const review = useAction();
  const rows = data?.verifications ?? [];

  const decide = async (id: string, decision: "APPROVE" | "REJECT", note?: string) => {
    const ok = Boolean(await review.run(`/admin/verifications/${id}`, "PATCH", { decision, note }));
    if (ok) reload();
    return ok;
  };

  return (
    <>
      <StatusFilter
        value={status}
        onChange={(v) => setParams(v === "PENDING" ? {} : { status: v })}
        options={[
          { value: "PENDING", label: "Waiting for review" },
          { value: "APPROVED", label: "Approved" },
          { value: "REJECTED", label: "Rejected" },
        ]}
      />
      {review.error && <p className={formStyles.alert} role="alert">{review.error}</p>}
      {error && <ErrorNote message={error.message} retry={reload} />}
      {loading && !data && <Loading rows={5} />}
      {data && !rows.length && (
        <Empty title={status === "PENDING" ? "The queue is clear" : "Nothing here"}>
          {status === "PENDING" ? (subject === "USER" ? "New identity and business checks appear here when someone submits them." : "Ownership and authority documents appear here when a lister submits a listing.") : undefined}
        </Empty>
      )}
      <ul className={styles.queue}>
        {rows.map((v) => (
          <li key={v.id} className={styles.item}>
            <div className={styles.itemHead}>
              <div>
                <h2>{v.property ? v.property.title : v.submittedBy.name}</h2>
                <p className={uiStyles.muted}>
                  {kindLabel[v.kind]} · submitted {dateTime(v.createdAt)}
                </p>
              </div>
              <Status state={v.status === "APPROVED" ? "verified" : v.status === "REJECTED" ? "rejected" : "pending"}>
                {v.status === "PENDING" ? "Waiting" : v.status === "APPROVED" ? "Approved" : "Rejected"}
              </Status>
            </div>
            <div className={styles.itemBody}>
              <div className={uiStyles.stack}>
                <Schedule compact rows={checkRows(v)} />
                {v.documents.length > 0 && <PrivateFiles files={v.documents} base="" editable={false} max={0} addLabel="" hint="" onChange={reload} />}
              </div>
              <Schedule
                compact
                rows={[
                  ...(v.property
                    ? [
                        { label: "Listing", value: v.property.ref ?? "–" },
                        { label: "Address", value: `${v.property.address}, ${v.property.state}` },
                        { label: "Submitted by", value: `${v.submittedBy.name} (${v.property.listedAs === "AGENT" ? "agent" : "owner"})` },
                      ]
                    : [
                        { label: "Account", value: v.submittedBy.userType === "ORG" ? "Organisation" : "Individual" },
                        { label: "Email", value: <>{v.submittedBy.email} {v.submittedBy.emailVerified && <Status state="verified" size="sm">Confirmed</Status>}</> },
                        { label: "Phone", value: <>{v.submittedBy.phone} {v.submittedBy.phoneVerified && <Status state="verified" size="sm">Confirmed</Status>}</> },
                      ]),
                  ...(v.reviewedAt ? [{ label: "Reviewed", value: `${shortDate(v.reviewedAt)}${v.reviewedBy ? ` by ${v.reviewedBy}` : ""}` }] : []),
                  ...(v.reviewNote ? [{ label: "Note", value: v.reviewNote }] : []),
                ]}
              />
            </div>
            {v.status === "PENDING" && (
              <DecisionBar approveLabel="Approve" rejectLabel="Reject" onDecide={(d, note) => decide(v.id, d, note)} />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export const PeopleChecks = () => (
  <Page title="People checks" intro="Identity and business checks Dojah couldn't settle on its own, and every decided check.">
    <Checks subject="USER" />
  </Page>
);
export const PropertyChecks = () => (
  <Page title="Property documents" intro="Ownership and authority documents, checked before a listing can go live. Links to the files expire after 15 minutes; reload to get fresh ones.">
    <Checks subject="PROPERTY" />
  </Page>
);

type AdminListing = {
  id: string;
  ref: string;
  status: ListingStatus;
  reviewNote: string | null;
  rentAmount: number;
  rentPeriod: RentPeriod;
  serviceCharge: number | null;
  otherCharges: { label: string; amount: number }[];
  updatedAt: string;
  publishedAt: string | null;
  photos: Photo[];
  property: { id: string; type: "RESIDENTIAL" | "SHORT_LET" | "OFFICE"; title: string; address: string; area: string; lga: string; state: string; bedrooms: number; bathrooms: number; description: string; verificationStatus: string; listedAs: string };
  lister: { name: string; email: string; kycStatus: string; identityCleared: boolean };
  terms: { version: number; content: TermsContent } | null;
};

export function AdminListings() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "PENDING_REVIEW";
  const { data, error, loading, reload } = useApi<{ listings: AdminListing[] }>(`/admin/listings?status=${status}`);
  const moderate = useAction();
  const rows = data?.listings ?? [];

  const act = async (id: string, action: string, note?: string) => {
    const ok = Boolean(await moderate.run(`/admin/listings/${id}`, "PATCH", { action, note }));
    if (ok) reload();
    return ok;
  };

  return (
    <Page title="Listings" intro="Approve, send back or suspend listings. A listing can go live only once its lister and property documents are verified.">
      <StatusFilter
        value={status}
        onChange={(v) => setParams(v === "PENDING_REVIEW" ? {} : { status: v })}
        options={(["PENDING_REVIEW", "LIVE", "PAUSED", "OCCUPIED", "SUSPENDED", "DRAFT"] as ListingStatus[]).map((s) => ({ value: s, label: s === "PENDING_REVIEW" ? "Waiting for review" : listingStatusLabel[s] }))}
      />
      {moderate.error && <p className={formStyles.alert} role="alert">{moderate.error}</p>}
      {error && <ErrorNote message={error.message} retry={reload} />}
      {loading && !data && <Loading rows={5} />}
      {data && !rows.length && <Empty title={status === "PENDING_REVIEW" ? "No listings waiting" : "No listings in this state"} />}
      <ul className={styles.queue}>
        {rows.map((l) => {
          const blocked =
            !l.lister.identityCleared
              ? "The lister's identity isn't verified yet."
              : l.property.verificationStatus !== "VERIFIED"
                ? "Verify the property documents first."
                : undefined;
          return (
            <li key={l.id} className={styles.item}>
              <div className={styles.itemHead}>
                <div>
                  <h2>{l.property.title}</h2>
                  <p className={uiStyles.muted}>
                    {l.ref} · {typeLabel[l.property.type]} · {l.property.area}, {l.property.state} · updated {dateTime(l.updatedAt)}
                  </p>
                </div>
                <Status state={listingBeacon(l.status)}>{listingStatusLabel[l.status]}</Status>
              </div>
              <div className={styles.itemBody}>
                <Schedule
                  compact
                  rows={[
                    { label: "Lister", value: <>{l.lister.name} <Status state={l.lister.kycStatus === "VERIFIED" ? "verified" : "pending"} size="sm">{l.lister.kycStatus === "VERIFIED" ? "Verified" : "Not verified"}</Status></> },
                    { label: "Listed as", value: l.property.listedAs === "AGENT" ? "Agent" : "Owner" },
                    { label: "Property documents", value: <Status state={l.property.verificationStatus === "VERIFIED" ? "verified" : "pending"} size="sm">{l.property.verificationStatus === "VERIFIED" ? "Verified" : l.property.verificationStatus === "PENDING" ? "Waiting (Property documents)" : l.property.verificationStatus}</Status> },
                    { label: "Address", value: l.property.address },
                    { label: "Rent", value: rent(l.rentAmount, l.rentPeriod) },
                    ...(l.serviceCharge ? [{ label: "Service charge", value: money(l.serviceCharge) }] : []),
                    ...l.otherCharges.map((c) => ({ label: c.label, value: money(c.amount) })),
                  ]}
                />
                <div className={uiStyles.stack}>
                  {l.terms && (
                    <Schedule compact rows={[{ label: "Terms", value: `Version ${l.terms.version}` }, ...termsRows(l.terms.content).slice(0, 5)]} />
                  )}
                  <Gallery photos={l.photos} title={l.property.title} />
                  {l.property.description && <p className={uiStyles.small}>{l.property.description}</p>}
                  {l.reviewNote && <p className={`${uiStyles.small}`}><strong>Last note:</strong> {l.reviewNote}</p>}
                </div>
              </div>
              {l.status === "PENDING_REVIEW" && (
                <DecisionBar approveLabel="Publish" rejectLabel="Send back" approveBlocked={blocked} onDecide={(d, note) => act(l.id, d, note)} />
              )}
              {["LIVE", "PAUSED", "OCCUPIED"].includes(l.status) && (
                <SuspendBar onSuspend={(note) => act(l.id, "SUSPEND", note)} />
              )}
              {l.status === "SUSPENDED" && (
                <div className={styles.decide}>
                  <button type="button" className={`${button.button} ${button.small}`} onClick={() => act(l.id, "REINSTATE")}>
                    Reinstate
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Page>
  );
}

function SuspendBar({ onSuspend }: { onSuspend: (note: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  if (!open) {
    return (
      <div className={styles.decide}>
        <button type="button" className={`${button.button} ${button.outline} ${button.small}`} onClick={() => setOpen(true)}>
          Suspend…
        </button>
      </div>
    );
  }
  return (
    <form
      className={`${formStyles.form} ${styles.reject}`}
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const note = String(new FormData(e.currentTarget).get("note") ?? "").trim();
        if (!note) return setError("Give the reason. The lister sees it.");
        await onSuspend(note);
      }}
    >
      <TextAreaField label="Reason for suspending" name="note" rows={2} error={error} autoFocus onInput={() => setError("")} />
      <div className={formStyles.actionsRow}>
        <button type="submit" className={`${button.button} ${button.small}`}>
          Suspend listing
        </button>
        <button type="button" className={uiStyles.linkButton} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

type AdminUser = { id: string; name: string; email: string; phone: string; userType: string; kycStatus: string; status: "ACTIVE" | "SUSPENDED"; roles: string[]; createdAt: string; emailVerified: boolean; phoneVerified: boolean; work: AdminWork | null; workDocuments: { certificate: PrivateFile[]; statusReport: PrivateFile[] } | null };
type AdminWork = { status?: "EMPLOYED" | "SELF_EMPLOYED" | "RETIRED"; occupation?: string; employer?: string; branch?: string; address?: string; email?: string; emailVerified?: boolean; emailFree?: boolean };

// What a renter told RENTrust about their work and how far it is checked. A work email on a free
// provider (Gmail and the like) is accepted, so staff are shown it as a flag.
function WorkSummary({ user }: { user: AdminUser }) {
  const w = user.work;
  if (!w?.status) return <span className={uiStyles.muted}>Not added</span>;
  const docs = user.workDocuments;
  return (
    <div className={uiStyles.stack}>
      <span>
        {w.status === "EMPLOYED" ? "Employee" : w.status === "RETIRED" ? "Retired" : "Self-employed"}
        {w.employer ? ` · ${w.employer}${w.branch ? `, ${w.branch}` : ""}` : ""}
      </span>
      {w.address && <span className={uiStyles.muted}>{w.address}</span>}
      {w.status === "EMPLOYED" && w.email && (
        <>
          <span className={uiStyles.muted}>{w.email}</span>
          <Status state={w.emailVerified ? "verified" : "open"} size="sm">{w.emailVerified ? "Work email confirmed" : "Work email not confirmed"}</Status>
          {w.emailFree && <Status state="pending" size="sm">Free-provider email, not a company address</Status>}
        </>
      )}
      {docs && (
        <>
          <PrivateFiles files={docs.certificate} base="" editable={false} max={0} addLabel="" hint="" onChange={() => {}} />
          <PrivateFiles files={docs.statusReport} base="" editable={false} max={0} addLabel="" hint="" onChange={() => {}} />
          {!docs.certificate.length || !docs.statusReport.length ? <Status state="open" size="sm">Business documents missing</Status> : null}
        </>
      )}
    </div>
  );
}

export function AdminUsers() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const { data, error, loading, reload } = useApi<{ users: AdminUser[] }>(`/admin/users${query ? `?q=${encodeURIComponent(query)}` : ""}`);
  const act = useAction();
  const kyc: Record<string, ReactNode> = {
    VERIFIED: <Status state="verified" size="sm">Verified</Status>,
    PENDING: <Status state="pending" size="sm">In review</Status>,
    REJECTED: <Status state="rejected" size="sm">Rejected</Status>,
    NOT_STARTED: <Status state="open" size="sm">Not started</Status>,
  };
  return (
    <Page title="Users" intro="Find an account by email or phone, and suspend or reactivate it.">
      <form className={styles.search} role="search" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
        <Field label="Find by email or phone" name="q" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className={button.button}>Search</button>
      </form>
      {act.error && <p className={formStyles.alert} role="alert">{act.error}</p>}
      {error && <ErrorNote message={error.message} retry={reload} />}
      {loading && !data && <Loading rows={6} />}
      {data && !data.users.length && <Empty title="No accounts match" />}
      {data && data.users.length > 0 && (
        <table className={table.table}>
          <thead>
            <tr>
              <th scope="col">Account</th>
              <th scope="col">Role</th>
              <th scope="col">Identity</th>
              <th scope="col">Work</th>
              <th scope="col">Joined</th>
              <th scope="col" className={table.num}>Access</th>
            </tr>
          </thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.id}>
                <td data-label="Account">
                  <span className={table.primary}>{u.name}</span>
                  <span className={table.sub}>{u.email} · {u.phone}</span>
                </td>
                <td data-label="Role">{u.roles.map((r) => r.charAt(0) + r.slice(1).toLowerCase()).join(", ")}</td>
                <td data-label="Identity">{kyc[u.kycStatus]}</td>
                <td data-label="Work"><WorkSummary user={u} /></td>
                <td data-label="Joined">{shortDate(u.createdAt)}</td>
                <td data-label="Access" className={table.num}>
                  <div className={table.actions}>
                    {u.status === "SUSPENDED" && <Status state="rejected" size="sm">Suspended</Status>}
                    {!u.roles.includes("ADMIN") && (
                      <button
                        type="button"
                        className={uiStyles.linkButton}
                        disabled={act.pending}
                        onClick={async () => (await act.run(`/admin/users/${u.id}`, "PATCH", { status: u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })) && reload()}
                      >
                        {u.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Page>
  );
}

type AdminInterest = { id: string; status: keyof typeof interestStatusLabel; createdAt: string; decidedAt: string | null; reportStatus: string | null; listing: { ref: string; title: string }; seeker: string; lister: string };

export function AdminInterests() {
  const { data, error, loading, reload } = useApi<{ interests: AdminInterest[] }>("/admin/interests");
  return (
    <Page title="Interests" intro="Every renter interest, newest first.">
      {error && <ErrorNote message={error.message} retry={reload} />}
      {loading && !data && <Loading rows={6} />}
      {data && !data.interests.length && <Empty title="No interests yet" />}
      {data && data.interests.length > 0 && (
        <table className={table.table}>
          <thead>
            <tr>
              <th scope="col">Renter</th>
              <th scope="col">Property</th>
              <th scope="col">Lister</th>
              <th scope="col">Started</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {data.interests.map((i) => (
              <tr key={i.id}>
                <td data-label="Renter">
                  <span className={table.primary}>{i.seeker}</span>
                </td>
                <td data-label="Property">
                  {i.listing.title}
                  <span className={table.sub}>{i.listing.ref}</span>
                </td>
                <td data-label="Lister">{i.lister}</td>
                <td data-label="Started">{shortDate(i.createdAt)}</td>
                <td data-label="Status">
                  <Status state={interestBeacon(i.status)} size="sm">{interestStatusLabel[i.status]}</Status>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Page>
  );
}

type AuditEntry = { id: string; action: string; entityType: string; entityId: string; before: unknown; after: unknown; ip: string | null; createdAt: string; actor: string };

export function AdminAudit() {
  const [entity, setEntity] = useState("");
  const { data, error, loading, reload } = useApi<{ entries: AuditEntry[] }>(`/admin/audit${entity ? `?entityType=${entity}` : ""}`);
  const show = (v: unknown) => (v && typeof v === "object" ? Object.entries(v).map(([k, x]) => `${k}: ${String(x)}`).join(", ") : "");
  return (
    <Page title="Audit log" intro="Every recorded action, newest first.">
      <StatusFilter
        value={entity}
        onChange={setEntity}
        options={[
          { value: "", label: "All records" },
          { value: "Interest", label: "Interests" },
          { value: "CharacterReport", label: "Character report access" },
          { value: "Verification", label: "Checks" },
          { value: "Listing", label: "Listings" },
          { value: "LandlordTerms", label: "Landlord terms" },
          { value: "Property", label: "Properties" },
          { value: "User", label: "Users" },
        ]}
      />
      {error && <ErrorNote message={error.message} retry={reload} />}
      {loading && !data && <Loading rows={8} />}
      {data && !data.entries.length && <Empty title="No records yet" />}
      {data && data.entries.length > 0 && (
        <table className={`${table.table} ${styles.audit}`}>
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Who</th>
              <th scope="col">Action</th>
              <th scope="col">Record</th>
              <th scope="col">Change</th>
            </tr>
          </thead>
          <tbody>
            {data.entries.map((e) => (
              <tr key={e.id}>
                <td data-label="When">{dateTime(e.createdAt)}</td>
                <td data-label="Who">{e.actor}</td>
                <td data-label="Action"><code>{e.action}</code></td>
                <td data-label="Record">
                  {e.entityType}
                  <span className={table.sub}>{e.entityId.slice(0, 8)}</span>
                </td>
                <td data-label="Change">
                  {show(e.before) && <span className={table.sub}>from {show(e.before)}</span>}
                  {show(e.after) && <span>to {show(e.after)}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className={`${uiStyles.small} ${uiStyles.muted} ${styles.auditNote}`}>Records are append-only. The latest 200 are shown.</p>
    </Page>
  );
}
