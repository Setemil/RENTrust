import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import button from "../../components/Button.module.css";
import TitleBlock from "../../components/TitleBlock";
import { useAuth } from "../auth";
import { Field, TextAreaField, formStyles } from "../Form";
import { dateTime, inspectionStatusLabel, outcomeLabel, shortDate } from "../format";
import type { Inspection, InspectionStatus } from "../types";
import { Empty, ErrorNote, Loading, Page, Schedule, Section, Status, type BeaconState, uiStyles } from "../ui";
import { useAction, useApi } from "../useApi";
import { OfficerVisit } from "./InspectionVisit";
import styles from "./Inspections.module.css";
import table from "./Table.module.css";

// Inspections, for everyone involved: the renter who asked, the landlord whose property it is,
// and the officer who visits (their actions live in ./InspectionVisit.tsx).

export function inspectionBeacon(status: InspectionStatus): BeaconState {
  if (status === "COMPLETED") return "verified";
  if (status === "CANCELLED") return "muted";
  if (status === "NO_SHOW") return "rejected";
  if (status === "REQUESTED") return "open";
  return "pending";
}

const roleLabel = { renter: "You asked", lister: "Your property", officer: "You inspect", staff: "Staff" } as const;

export function InspectionList() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi<{ inspections: Inspection[] }>("/inspections");
  const inspections = data?.inspections ?? [];
  const canApply = user!.userType === "IND" && !user!.roles.includes("OFFICER");
  return (
    <Page
      title="Inspections"
      intro="Visits by RENTrust inspection officers: ones you asked for, ones at your properties, and ones assigned to you."
      actions={canApply ? <Link to="/app/officer" className={`${button.button} ${button.small} ${button.outline}`}>Become an inspection officer</Link> : undefined}
    >
      {error && <ErrorNote message={error.message} retry={reload} />}
      {loading && !data && <Loading rows={4} />}
      {data && !inspections.length && (
        <Empty title="No inspections yet">
          Once a landlord approves your interest in a property, you can ask RENTrust to send an officer to inspect it before you commit.
        </Empty>
      )}
      {inspections.length > 0 && (
        <table className={table.table}>
          <thead>
            <tr>
              <th scope="col">Property</th>
              <th scope="col">You</th>
              <th scope="col">Visit</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {inspections.map((i) => (
              <tr key={i.id}>
                <td data-label="Property">
                  <Link to={`/app/inspections/${i.id}`} className={table.primary}>
                    {i.property.title}
                  </Link>
                  <span className={table.sub}>
                    {i.property.area}, {i.property.lga}
                  </span>
                </td>
                <td data-label="You">{roleLabel[i.viewer]}</td>
                <td data-label="Visit">{i.scheduledFor ? dateTime(i.scheduledFor) : <span className={uiStyles.muted}>Not set yet</span>}</td>
                <td data-label="Status">
                  <Status state={inspectionBeacon(i.status)}>{inspectionStatusLabel[i.status]}</Status>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Page>
  );
}

const headline: Record<InspectionStatus, string> = {
  REQUESTED: "RENTrust is finding an inspection officer who covers the area and can make one of the times offered.",
  ASSIGNED: "An officer has been assigned and is confirming the time.",
  CONFIRMED: "The visit is confirmed. The landlord should make sure someone can let the officer in.",
  IN_PROGRESS: "The officer is at the property now.",
  COMPLETED: "The officer filed their report.",
  CANCELLED: "This inspection was cancelled.",
  NO_SHOW: "The officer couldn't get into the property at the agreed time.",
};

// The officer reads the same page as a to-do list.
const officerHeadline: Partial<Record<InspectionStatus, string>> = {
  ASSIGNED: "RENTrust assigned this inspection to you. Confirm you can make the time, or decline so it can be reassigned.",
  CONFIRMED: "You confirmed the visit. Call the landlord to arrange access, then check in when you arrive.",
  IN_PROGRESS: "You're checked in. Add photos, complete the checklist and file your report before you leave.",
};

export function InspectionDetail() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi<{ inspection: Inspection }>(`/inspections/${id}`);
  const back = { to: "/app/inspections", label: "Inspections" };
  if (loading && !data) return <Page title="Inspection" back={back}><Loading rows={6} /></Page>;
  if (error || !data) return <Page title="Inspection" back={back}><ErrorNote message={error?.message ?? "Not found"} retry={reload} /></Page>;

  const i = data.inspection;
  return (
    <Page title={i.property.title} back={back} intro={(i.viewer === "officer" && officerHeadline[i.status]) || headline[i.status]} actions={<Status state={inspectionBeacon(i.status)}>{inspectionStatusLabel[i.status]}</Status>}>
      <div className={uiStyles.twoCol}>
        <Section title="The visit" id="visit-title">
          <VisitDetails inspection={i} />
        </Section>
        <div className={uiStyles.stack}>
          {i.viewer === "officer" && i.status !== "IN_PROGRESS" && <OfficerVisit inspection={i} onChange={reload} />}
          {i.viewer === "renter" && <RenterActions inspection={i} onChange={reload} />}
          <Progress inspection={i} />
        </div>
      </div>
      {/* The report form needs the full width: a checklist row per item, photos, notes. */}
      {i.viewer === "officer" && i.status === "IN_PROGRESS" && (
        <div style={{ marginTop: "var(--space-5)" }}>
          <OfficerVisit inspection={i} onChange={reload} />
        </div>
      )}
      {i.status === "COMPLETED" && (
        <div style={{ marginTop: "var(--space-5)" }}>
          <InspectionReport inspection={i} />
        </div>
      )}
    </Page>
  );
}

function VisitDetails({ inspection: i }: { inspection: Inspection }) {
  const p = i.property;
  const rows = [
    { label: "Property", value: p.listingId ? <Link to={`/app/listings/${p.listingId}`}>{p.listingRef}, {p.title}</Link> : p.title },
    { label: "Address", value: `${p.address}, ${p.area}, ${p.lga}, ${p.state}` },
    { label: "Property code", value: p.code },
    {
      label: i.scheduledFor ? "Time" : "Times offered",
      value: i.scheduledFor ? dateTime(i.scheduledFor) : <span className={styles.slots}>{i.slots.map((s) => <span key={s}>{dateTime(s)}</span>)}</span>,
    },
    { label: "Officer", value: i.officer?.name ?? <span className={uiStyles.muted}>Not assigned yet</span> },
    { label: "Renter", value: i.renter.name },
    { label: i.lister.listedAs === "AGENT" ? "Agent" : "Landlord", value: i.lister.phone ? <>{i.lister.name}, <a href={`tel:${i.lister.phone}`}>{i.lister.phone}</a></> : i.lister.name },
  ];
  if (i.checkIn) rows.push({ label: "Check-in", value: <CheckInNote checkIn={i.checkIn} /> });
  return <Schedule rows={rows} />;
}

export function CheckInNote({ checkIn }: { checkIn: NonNullable<Inspection["checkIn"]> }) {
  if (checkIn.distanceM === null) return <>{dateTime(checkIn.at)}. The property hadn't been pinned, so there was no location to compare.</>;
  return (
    <span className={styles.checkIn}>
      <Status state={checkIn.matched ? "verified" : "rejected"} size="sm">
        {checkIn.matched ? "Location confirmed" : "Away from the pin"}
      </Status>
      <span>
        {dateTime(checkIn.at)}, {checkIn.distanceM} m from where the lister pinned it.
      </span>
    </span>
  );
}

function Progress({ inspection: i }: { inspection: Inspection }) {
  return (
    <TitleBlock title="Progress" meta={`Asked ${shortDate(i.createdAt)}`}>
      <ol className={styles.history}>
        {i.history.map((h, n) => (
          <li key={n}>
            <span>{inspectionStatusLabel[h.status]}</span>
            <span className={uiStyles.muted}>{dateTime(h.at)}</span>
          </li>
        ))}
      </ol>
    </TitleBlock>
  );
}

function RenterActions({ inspection: i, onChange }: { inspection: Inspection; onChange: () => void }) {
  const cancel = useAction();
  const [asking, setAsking] = useState(false);
  if (!["REQUESTED", "ASSIGNED", "CONFIRMED"].includes(i.status)) return null;
  return (
    <TitleBlock title="Change of plan?" meta="Before the visit">
      <div className={uiStyles.stack}>
        <p className={uiStyles.small}>You can cancel until the officer arrives. Everyone involved is told.</p>
        {cancel.error && <p className={formStyles.alert} role="alert">{cancel.error}</p>}
        {asking ? (
          <div className={styles.buttons}>
            <button type="button" className={`${button.button} ${button.small}`} disabled={cancel.pending} onClick={async () => (await cancel.run(`/inspections/${i.id}/cancel`, "POST")) && onChange()}>
              {cancel.pending ? "Cancelling…" : "Yes, cancel the inspection"}
            </button>
            <button type="button" className={uiStyles.linkButton} onClick={() => setAsking(false)}>
              Keep it
            </button>
          </div>
        ) : (
          <button type="button" className={`${button.button} ${button.small} ${button.outline}`} onClick={() => setAsking(true)}>
            Cancel inspection
          </button>
        )}
      </div>
    </TitleBlock>
  );
}

const resultLabel = { OK: "Fine", ISSUE: "Issue", NA: "Not checked" } as const;
const resultBeacon = { OK: "verified", ISSUE: "rejected", NA: "muted" } as const;

export function InspectionReport({ inspection: i }: { inspection: Inspection }) {
  const outcome = i.outcome!;
  return (
    <Section
      title="Inspection report"
      meta={<Status state={outcome === "MATCHES_LISTING" ? "verified" : outcome === "MINOR_ISSUES" ? "pending" : "rejected"}>{outcomeLabel[outcome]}</Status>}
      id="report-title"
    >
      <div className={uiStyles.twoCol}>
        <div className={uiStyles.stack}>
          <Schedule
            rows={i.checklist.map((c) => ({
              label: c.label,
              value: c.result ? <Status state={resultBeacon[c.result]} size="sm">{resultLabel[c.result]}</Status> : "–",
            }))}
          />
          {i.notes && (
            <div>
              <h3 className={styles.subhead}>Officer's notes</h3>
              <p className={styles.notes}>{i.notes}</p>
            </div>
          )}
          <p className={`${uiStyles.small} ${uiStyles.muted}`}>
            Filed by {i.officer?.name} on {shortDate(i.completedAt)}.
          </p>
        </div>
        <div>
          <h3 className={styles.subhead}>Photos from the visit</h3>
          <PhotoGrid photos={i.photos} />
        </div>
      </div>
    </Section>
  );
}

export function PhotoGrid({ photos }: { photos: Inspection["photos"] }) {
  if (!photos.length) return <p className={`${uiStyles.small} ${uiStyles.muted}`}>No photos.</p>;
  return (
    <ul className={styles.photos}>
      {photos.map((p, n) => (
        <li key={p.id}>
          <a href={p.url} target="_blank" rel="noopener noreferrer">
            <img src={p.url} alt={p.name ?? `Inspection photo ${n + 1}`} loading="lazy" />
          </a>
        </li>
      ))}
    </ul>
  );
}

// On an approved interest: the renter offers two or three times for an officer to visit.
export function RequestInspection({ interestId }: { interestId: string }) {
  const request = useAction();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  // datetime-local wants local time without a zone; offer from tomorrow.
  const min = new Date(Date.now() + 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const slots = ["slot1", "slot2", "slot3"].map((k) => String(data.get(k) ?? "")).filter(Boolean).map((v) => new Date(v).toISOString());
    if (slots.length < 2) return setError("Offer at least two times, so RENTrust can find an officer who's free.");
    setError("");
    const result = await request.run<{ inspection: Inspection }>("/inspections", "POST", { interestId, slots });
    if (result) navigate(`/app/inspections/${result.inspection.id}`);
  }

  return (
    <TitleBlock title="Inspect before you commit" meta="Next step">
      <form className={formStyles.form} onSubmit={handleSubmit} noValidate>
        <p className={uiStyles.small}>
          A RENTrust inspection officer visits the property, checks it against the listing and confirms it's where the landlord says. You and the landlord both get
          the report. Offer two or three times that suit you.
        </p>
        {(error || request.error) && <p className={formStyles.alert} role="alert">{error || request.error}</p>}
        <Field label="First choice" name="slot1" type="datetime-local" min={min} required />
        <Field label="Second choice" name="slot2" type="datetime-local" min={min} required />
        <Field label="Third choice (optional)" name="slot3" type="datetime-local" min={min} />
        <button type="submit" className={`${button.button} ${formStyles.submit}`} disabled={request.pending}>
          {request.pending ? "Sending…" : "Request inspection"}
        </button>
      </form>
    </TitleBlock>
  );
}

// A short reason box with a confirm button, for declining or reporting a failed visit.
export function ReasonForm({ label, submitLabel, onSubmit, onCancel, pending }: { label: string; submitLabel: string; onSubmit: (reason: string) => void; onCancel: () => void; pending: boolean }) {
  return (
    <form
      className={formStyles.form}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(String(new FormData(e.currentTarget).get("reason") ?? "").trim());
      }}
      noValidate
    >
      <TextAreaField label={label} name="reason" rows={2} maxLength={500} required />
      <div className={styles.buttons}>
        <button type="submit" className={`${button.button} ${button.small}`} disabled={pending}>
          {pending ? "Sending…" : submitLabel}
        </button>
        <button type="button" className={uiStyles.linkButton} onClick={onCancel}>
          Back
        </button>
      </div>
    </form>
  );
}
