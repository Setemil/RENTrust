import { useState } from "react";
import { useSearchParams } from "react-router";
import button from "../components/Button.module.css";
import { SelectField, formStyles } from "../app/Form";
import { dateTime, inspectionStatusLabel, outcomeLabel, shortDate } from "../app/format";
import { CheckInNote, PhotoGrid, inspectionBeacon } from "../app/pages/Inspections";
import type { Inspection, OfficerApplication, OfficerArea } from "../app/types";
import { Empty, ErrorNote, Loading, Page, Schedule, Status, uiStyles } from "../app/ui";
import { useAction, useApi } from "../app/useApi";
import { DecisionBar, StatusFilter } from "./Admin";
import styles from "./Admin.module.css";

// Field work: inspection officer applications, and assigning officers to inspections.

const appState = { PENDING: "pending", APPROVED: "verified", REJECTED: "rejected", REVOKED: "muted" } as const;
const appLabel = { PENDING: "Waiting", APPROVED: "Approved", REJECTED: "Rejected", REVOKED: "Revoked" } as const;
const areaList = (areas: OfficerArea[]) => areas.map((a) => `${a.lga}, ${a.state}`).join("; ");

export function StaffOfficers() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "PENDING";
  const { data, error, loading, reload } = useApi<{ applications: OfficerApplication[] }>(`/officers/applications?status=${status}`);
  const review = useAction();
  const rows = data?.applications ?? [];

  const act = async (id: string, action: "APPROVE" | "REJECT" | "REVOKE", note?: string) => {
    const ok = Boolean(await review.run(`/officers/applications/${id}`, "PATCH", { action, note }));
    if (ok) reload();
    return ok;
  };

  return (
    <Page title="Inspection officers" intro="People asking to inspect properties, and the officers already approved. Approving gives them the officer role; revoking takes it away.">
      <StatusFilter
        value={status}
        onChange={(v) => setParams(v === "PENDING" ? {} : { status: v })}
        options={[
          { value: "PENDING", label: "Waiting for review" },
          { value: "APPROVED", label: "Approved officers" },
          { value: "REJECTED", label: "Rejected" },
          { value: "REVOKED", label: "Revoked" },
        ]}
      />
      {review.error && <p className={formStyles.alert} role="alert">{review.error}</p>}
      {error && <ErrorNote message={error.message} retry={reload} />}
      {loading && !data && <Loading rows={4} />}
      {data && !rows.length && <Empty title={status === "PENDING" ? "No applications waiting" : "Nothing here"}>{status === "PENDING" ? "Applications appear here when a verified person applies from the main site." : undefined}</Empty>}
      <ul className={styles.queue}>
        {rows.map((a) => (
          <li key={a.id} className={styles.item}>
            <div className={styles.itemHead}>
              <div>
                <h2>{a.applicant.name}</h2>
                <p className={uiStyles.muted}>Applied {dateTime(a.createdAt)}</p>
              </div>
              <Status state={appState[a.status]}>{appLabel[a.status]}</Status>
            </div>
            <div className={styles.itemBody}>
              <Schedule
                compact
                rows={[
                  { label: "Areas", value: areaList(a.areas) },
                  { label: "Experience", value: a.experience },
                  { label: "Availability", value: a.availability },
                ]}
              />
              <Schedule
                compact
                rows={[
                  { label: "Identity", value: a.applicant.identityVerified ? <Status state="verified" size="sm">Verified</Status> : "Not verified" },
                  { label: "Email", value: a.applicant.email },
                  { label: "Phone", value: a.applicant.phone },
                  ...(a.reviewedAt ? [{ label: "Reviewed", value: shortDate(a.reviewedAt) }] : []),
                  ...(a.reviewNote ? [{ label: "Note", value: a.reviewNote }] : []),
                ]}
              />
            </div>
            {a.status === "PENDING" && <DecisionBar approveLabel="Approve officer" rejectLabel="Reject" onDecide={(d, note) => act(a.id, d, note)} />}
            {a.status === "APPROVED" && <DecisionBar approveLabel="" rejectLabel="Revoke officer" approveHidden onDecide={(_d, note) => act(a.id, "REVOKE", note)} />}
          </li>
        ))}
      </ul>
    </Page>
  );
}

const STATUSES = ["REQUESTED", "ASSIGNED", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "NO_SHOW", "CANCELLED"] as const;

export function StaffInspections() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "REQUESTED";
  const { data, error, loading, reload } = useApi<{ inspections: Inspection[] }>(`/inspections/staff?status=${status}`);
  const cancel = useAction();
  const rows = data?.inspections ?? [];

  return (
    <Page title="Inspections" intro="Renters' requests waiting for an officer, and every inspection under way or done. Assign an officer who covers the area, at one of the renter's times.">
      <StatusFilter value={status} onChange={(v) => setParams(v === "REQUESTED" ? {} : { status: v })} options={STATUSES.map((s) => ({ value: s, label: inspectionStatusLabel[s] }))} />
      {cancel.error && <p className={formStyles.alert} role="alert">{cancel.error}</p>}
      {error && <ErrorNote message={error.message} retry={reload} />}
      {loading && !data && <Loading rows={4} />}
      {data && !rows.length && <Empty title={status === "REQUESTED" ? "No requests waiting" : "Nothing here"}>{status === "REQUESTED" ? "A renter can ask for an inspection once a landlord approves their interest." : undefined}</Empty>}
      <ul className={styles.queue}>
        {rows.map((i) => (
          <li key={i.id} className={styles.item}>
            <div className={styles.itemHead}>
              <div>
                <h2>{i.property.title}</h2>
                <p className={uiStyles.muted}>
                  {i.property.listingRef} · {i.property.area}, {i.property.lga}, {i.property.state} · asked {dateTime(i.createdAt)}
                </p>
              </div>
              <Status state={inspectionBeacon(i.status)}>{inspectionStatusLabel[i.status]}</Status>
            </div>
            <div className={styles.itemBody}>
              <Schedule
                compact
                rows={[
                  { label: "Renter", value: i.renter.name },
                  { label: i.lister.listedAs === "AGENT" ? "Agent" : "Landlord", value: i.lister.name },
                  { label: "Address", value: i.property.address },
                  { label: "Pinned", value: i.property.pinned ? "Yes" : "No, so the check-in can't confirm the location" },
                  ...(i.checkIn ? [{ label: "Check-in", value: <CheckInNote checkIn={i.checkIn} /> }] : []),
                  ...(i.outcome ? [{ label: "Outcome", value: outcomeLabel[i.outcome] }] : []),
                ]}
              />
              <Schedule
                compact
                rows={[
                  i.scheduledFor ? { label: "Time", value: dateTime(i.scheduledFor) } : { label: "Times offered", value: i.slots.map(dateTime).join("; ") },
                  { label: "Officer", value: i.officer?.name ?? "–" },
                  ...(i.notes ? [{ label: "Officer's notes", value: i.notes }] : []),
                ]}
              />
            </div>
            {i.status === "COMPLETED" && <div className={styles.itemPhotos}><PhotoGrid photos={i.photos} /></div>}
            {i.status === "REQUESTED" && <AssignOfficer inspection={i} onDone={reload} />}
            {["REQUESTED", "ASSIGNED", "CONFIRMED"].includes(i.status) && (
              <DecisionBar
                approveLabel=""
                rejectLabel="Cancel inspection"
                approveHidden
                onDecide={async (_d, note) => {
                  const ok = Boolean(await cancel.run(`/inspections/${i.id}/cancel`, "POST", { reason: note }));
                  if (ok) reload();
                  return ok;
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </Page>
  );
}

type OfficerOption = { id: string; name: string; areas: OfficerArea[]; coversArea: boolean };

function AssignOfficer({ inspection: i, onDone }: { inspection: Inspection; onDone: () => void }) {
  const { data, error } = useApi<{ officers: OfficerOption[] }>(`/inspections/${i.id}/officers`);
  const assign = useAction();
  const [officerId, setOfficerId] = useState("");
  const [slot, setSlot] = useState(i.slots[0]);
  const officers = data?.officers ?? [];
  const chosen = officers.find((o) => o.id === officerId);

  if (error) return <ErrorNote message={error.message} />;
  if (data && !officers.length) return <p className={`${uiStyles.small} ${uiStyles.muted}`}>No approved officers yet. Approve one under Officers first.</p>;

  return (
    <div className={styles.assign}>
      <SelectField
        label="Officer"
        name="officer"
        value={officerId}
        onChange={(e) => setOfficerId(e.target.value)}
        options={[{ value: "", label: data ? "Choose an officer" : "Loading officers…" }, ...officers.map((o) => ({ value: o.id, label: `${o.name}${o.coversArea ? " (covers this LGA)" : ""}` }))]}
      />
      <SelectField label="Time" name="slot" value={slot} onChange={(e) => setSlot(e.target.value)} options={i.slots.map((s) => ({ value: s, label: dateTime(s) }))} />
      <button
        type="button"
        className={`${button.button} ${button.small}`}
        disabled={!officerId || assign.pending}
        onClick={async () => (await assign.run(`/inspections/${i.id}/assign`, "PATCH", { officerId, scheduledFor: slot })) && onDone()}
      >
        {assign.pending ? "Assigning…" : "Assign"}
      </button>
      {chosen && !chosen.coversArea && <p className={`${uiStyles.small} ${styles.assignNote}`}>{chosen.name} doesn't list {i.property.lga} among their areas ({areaList(chosen.areas)}).</p>}
      {assign.error && <p className={formStyles.alert} role="alert">{assign.error}</p>}
    </div>
  );
}
