import { useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import button from "../../components/Button.module.css";
import TitleBlock from "../../components/TitleBlock";
import { TextAreaField, formStyles } from "../Form";
import { dateTime, inspectionStatusLabel, interestStatusLabel, rent, shortDate } from "../format";
import { inspectionBeacon } from "./Inspections";
import Traverse from "../Traverse";
import type { CharacterReport, InterestRow, ListerInterest } from "../types";
import { Empty, ErrorNote, Loading, Page, Schedule, Section, Status, uiStyles } from "../ui";
import { useAuth } from "../auth";
import { useAction, useApi } from "../useApi";
import { TermsList } from "./ListingDetail";
import { interestBeacon } from "./Interests";
import styles from "./Enquiries.module.css";
import table from "./Table.module.css";

const groups = {
  decide: { label: "Needs your decision", statuses: ["REPORT_READY", "AWAITING_DECISION"] },
  waiting: { label: "Report in progress", statuses: ["REPORT_REQUESTED", "INITIATED", "TERMS_ACCEPTED", "KYC_CONFIRMED"] },
  closed: { label: "Decided", statuses: ["APPROVED", "REJECTED", "WITHDRAWN"] },
} as const;
type Group = keyof typeof groups;

export function EnquiryList() {
  const [params, setParams] = useSearchParams();
  const group = (params.get("show") as Group | null) ?? "decide";
  const { data, error, loading, reload } = useApi<{ interests: InterestRow[] }>("/interests/received");
  const all = data?.interests ?? [];
  const count = (g: Group) => all.filter((i) => (groups[g].statuses as readonly string[]).includes(i.status)).length;
  const rows = all.filter((i) => (groups[group].statuses as readonly string[]).includes(i.status));

  return (
    <Page title="Enquiries" intro="Verified renters who accepted your terms. Open each character report, then approve or reject.">
      <div role="tablist" aria-label="Enquiry groups" className={styles.filters}>
        {(Object.keys(groups) as Group[]).map((g) => (
          <button key={g} type="button" role="tab" aria-selected={group === g} onClick={() => setParams(g === "decide" ? {} : { show: g })}>
            {groups[g].label}
            {data && <span>{count(g)}</span>}
          </button>
        ))}
      </div>
      {error && <ErrorNote message={error.message} retry={reload} />}
      {loading && !data && <Loading rows={5} />}
      {data && !rows.length && (
        <Empty title={group === "decide" ? "Nothing waiting for you" : group === "waiting" ? "No reports in progress" : "No decisions yet"}>
          {all.length
            ? "Check the other groups above."
            : "When a verified renter accepts your terms and shows interest, it appears here with their character report."}
        </Empty>
      )}
      {rows.length > 0 && (
        <table className={table.table}>
          <thead>
            <tr>
              <th scope="col">Renter</th>
              <th scope="col">Property</th>
              <th scope="col">Received</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id}>
                <td data-label="Renter">
                  <Link to={`/app/enquiries/${i.id}`} className={table.primary}>
                    {i.seeker?.name}
                  </Link>
                  <span className={table.sub}>
                    {i.seeker?.accountType === "ORG" ? "Organisation" : "Individual"}
                    {i.seeker?.identityVerified ? ", identity verified" : ""}
                  </span>
                </td>
                <td data-label="Property">
                  {i.listing.title}
                  <span className={table.sub}>{i.listing.ref}</span>
                </td>
                <td data-label="Received">{shortDate(i.createdAt)}</td>
                <td data-label="Status">
                  <Status state={interestBeacon(i.status)}>{interestStatusLabel[i.status]}</Status>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Page>
  );
}

function ReportPanel({ interest, onOpened }: { interest: ListerInterest; onOpened: () => void }) {
  const open = useAction();
  const [report, setReport] = useState<CharacterReport | null>(null);
  const status = interest.report?.status;

  async function handleOpen() {
    const result = await open.run<CharacterReport>(`/interests/${interest.id}/report`, "GET");
    if (result) {
      setReport(result);
      onOpened();
    }
  }

  if (status !== "READY") {
    return (
      <TitleBlock title="Introduction" meta="Being prepared">
        <p className={uiStyles.small}>RENTrust is preparing the introduction. You'll get a notification when it's ready.</p>
      </TitleBlock>
    );
  }

  if (!report) {
    return (
      <TitleBlock title="Introduction" meta={`Sent ${shortDate(interest.report!.reportDate)}`}>
        <div className={uiStyles.stack}>
          <p className={uiStyles.small}>
            Opening the introduction is recorded with your name and the time. {interest.report!.timesOpened > 0 && `It has been opened ${interest.report!.timesOpened} ${interest.report!.timesOpened === 1 ? "time" : "times"}.`}
          </p>
          {open.error && <p className={formStyles.alert} role="alert">{open.error}</p>}
          <button type="button" className={`${button.button} ${formStyles.submit}`} onClick={handleOpen} disabled={open.pending}>
            {open.pending ? "Opening…" : "Open introduction"}
          </button>
        </div>
      </TitleBlock>
    );
  }

  const r = report.report;
  const p = r.payload;
  const self = p.employment === "SELF_EMPLOYED";
  const work = [
    ...(p.gender ? [{ label: "Gender", value: p.gender === "FEMALE" ? "Female" : "Male" }] : []),
    ...(p.maritalStatus ? [{ label: "Marital status", value: p.maritalStatus === "MARRIED" ? "Married" : "Single" }] : []),
    ...(p.householdSize ? [{ label: "People moving in", value: String(p.householdSize) }] : []),
    ...(p.employment ? [{ label: "Occupation", value: self ? "Self-employed" : p.employment === "RETIRED" ? "Retired" : "Employee" }] : []),
    ...(p.occupation ? [{ label: "Job title", value: p.occupation }] : []),
    ...(p.employer ? [{ label: self ? "Business" : "Employer", value: p.employer }] : []),
    ...(p.branch ? [{ label: "Branch or office", value: p.branch }] : []),
    ...(p.workAddress ? [{ label: self ? "Business address" : "Workplace address", value: p.workAddress }] : []),
    ...(p.employment && p.employment !== "RETIRED" ? [{ label: "Checked", value: self ? (p.businessDocumentsSubmitted ? "Business certificate and status report submitted" : "No documents") : p.workEmailConfirmed ? "Workplace email confirmed" : "Workplace email not on a company domain" }] : []),
  ];
  return (
    <TitleBlock title="Introduction" meta={r.verificationStatus ?? ""}>
      <div className={uiStyles.stack}>
        {p.introduction && <blockquote className={uiStyles.introduction}>{p.introduction}</blockquote>}
        <Schedule compact rows={[{ label: "Name", value: p.name }, ...work]} />
        {work.length > 0 && <p className={uiStyles.small}>Personal and work details are what the renter told RENTrust. RENTrust confirmed the workplace email with a code, or holds the business documents the renter uploaded; it hasn't contacted the employer.</p>}
        <dl className={styles.provenance}>
          <div>
            <dt>Source</dt>
            <dd>{r.source}</dd>
          </div>
          <div>
            <dt>Provider</dt>
            <dd>{r.provider}</dd>
          </div>
          <div>
            <dt>Report date</dt>
            <dd>{shortDate(r.reportDate)}</dd>
          </div>
          <div>
            <dt>Deleted after</dt>
            <dd>{shortDate(r.retainUntil)}</dd>
          </div>
        </dl>
        <details className={styles.log}>
          <summary>Access log ({report.accessLog.length})</summary>
          <ul>
            {report.accessLog.map((a) => (
              <li key={a.at}>
                {a.by}, {dateTime(a.at)}
              </li>
            ))}
          </ul>
        </details>
      </div>
    </TitleBlock>
  );
}

function DecisionPanel({ interest, onDecided }: { interest: ListerInterest; onDecided: () => void }) {
  const decide = useAction();
  const [choice, setChoice] = useState<"APPROVE" | "REJECT" | null>(null);

  if (interest.status === "APPROVED" || interest.status === "REJECTED") {
    return (
      <TitleBlock title="Your decision" meta={shortDate(interest.decidedAt)}>
        <div className={uiStyles.stack}>
          <Status state={interestBeacon(interest.status)}>{interest.status === "APPROVED" ? "Approved" : "Rejected"}</Status>
          <p className={uiStyles.small}>
            {interest.status === "APPROVED"
              ? "The renter has been told. They can now ask RENTrust to inspect the property; you'll be told when an officer is booked."
              : "The renter was told the interest won't go ahead, without your reason."}
          </p>
          {interest.decisionReason && (
            <Schedule compact rows={[{ label: "Internal note", value: interest.decisionReason }]} />
          )}
        </div>
      </TitleBlock>
    );
  }

  if (interest.status === "WITHDRAWN") {
    return (
      <TitleBlock title="Decision" meta="Not needed">
        <p className={uiStyles.small}>The renter withdrew their interest.</p>
      </TitleBlock>
    );
  }

  const ready = interest.status === "AWAITING_DECISION";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!choice) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (await decide.run(`/interests/${interest.id}/decision`, "PATCH", { decision: choice, reason: reason || undefined })) onDecided();
  }

  return (
    <TitleBlock title="Your decision" meta={ready ? "Ready" : "Open the report first"}>
      <form className={formStyles.form} onSubmit={handleSubmit} noValidate>
        {!ready && <p className={uiStyles.small}>You can decide once you've opened the character report.</p>}
        {decide.error && <p className={formStyles.alert} role="alert">{decide.error}</p>}
        <div className={styles.choices} role="radiogroup" aria-label="Decision">
          {(["APPROVE", "REJECT"] as const).map((c) => (
            <label key={c} className={styles.choice} data-disabled={!ready || undefined}>
              <input type="radio" name="decision" value={c} checked={choice === c} onChange={() => setChoice(c)} disabled={!ready} />
              <span>
                <strong>{c === "APPROVE" ? "Approve interest" : "Reject interest"}</strong>
                {c === "APPROVE" ? "The renter is told and can ask RENTrust to inspect the property." : "The renter is told it won't go ahead. Your reason is not shared."}
              </span>
            </label>
          ))}
        </div>
        {choice && (
          <TextAreaField
            label="Internal note (optional)"
            name="reason"
            rows={2}
            maxLength={500}
            hint="Kept for RENTrust's records. Never shown to the renter."
          />
        )}
        <button type="submit" className={`${button.button} ${formStyles.submit}`} disabled={!ready || !choice || decide.pending}>
          {decide.pending ? "Saving…" : choice === "REJECT" ? "Confirm rejection" : choice === "APPROVE" ? "Confirm approval" : "Choose an option"}
        </button>
      </form>
    </TitleBlock>
  );
}

export function EnquiryDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi<{ view: string; canDecide: boolean; interest: ListerInterest }>(`/interests/${id}`);
  const isAdmin = user?.roles.includes("ADMIN") && !user.roles.some((r) => r === "LANDLORD" || r === "AGENT");
  const back = isAdmin ? { to: "/app", label: "Home" } : { to: "/app/enquiries", label: "Enquiries" };

  if (loading && !data) return <Page title="Enquiry" back={back}><Loading rows={6} /></Page>;
  if (error || !data) return <Page title="Enquiry" back={back}><ErrorNote message={error?.message ?? "Not found"} retry={reload} /></Page>;

  const i = data.interest;
  return (
    <Page
      title={i.seeker.name}
      back={back}
      intro={`Interested in ${i.listing.title} (${i.listing.ref}). Received ${shortDate(i.createdAt)}.`}
      actions={<Status state={interestBeacon(i.status)}>{interestStatusLabel[i.status]}</Status>}
    >
      <Section title="Progress" id="progress-title">
        <Traverse status={i.status} history={i.history} viewer="lister" />
      </Section>
      <div className={uiStyles.twoCol} style={{ marginTop: "var(--space-5)" }}>
        <div className={uiStyles.stack}>
          <Section title="The renter" id="renter-title">
            <Schedule
              rows={[
                { label: "Name", value: i.seeker.name },
                { label: "Account", value: i.seeker.accountType === "ORG" ? "Organisation" : "Individual" },
                { label: "Identity", value: <Status state={i.seeker.identityVerified ? "verified" : "pending"} size="sm">{i.seeker.identityVerified ? "Verified by RENTrust" : "Not verified"}</Status> },
                { label: "Their message", value: i.message ?? <span className={uiStyles.muted}>None</span> },
              ]}
            />
          </Section>
          <Section title="Terms they accepted" meta={`Version ${i.terms.version}, ${shortDate(i.termsAcceptedAt)}`} id="terms-title">
            <TermsList content={i.terms.content} version={i.terms.version} />
          </Section>
          <Section title="Property" id="property-title">
            <Schedule
              rows={[
                { label: "Listing", value: `${i.listing.ref}, ${i.listing.title}` },
                { label: "Area", value: `${i.listing.area}, ${i.listing.state}` },
                { label: "Rent", value: rent(i.listing.rentAmount, i.listing.rentPeriod) },
              ]}
            />
          </Section>
        </div>
        <div className={`${uiStyles.stack} ${styles.side}`}>
          <ReportPanel interest={i} onOpened={reload} />
          {data.canDecide ? (
            <DecisionPanel interest={i} onDecided={reload} />
          ) : (
            <TitleBlock title="Decision" meta="Lister only">
              <p className={uiStyles.small}>Only the landlord or agent who listed the property can approve or reject. Your report access is logged like theirs.</p>
            </TitleBlock>
          )}
          {i.inspection && (
            <TitleBlock title="Inspection" meta={i.inspection.scheduledFor ? dateTime(i.inspection.scheduledFor) : ""}>
              <div className={uiStyles.stack}>
                <Status state={inspectionBeacon(i.inspection.status)}>{inspectionStatusLabel[i.inspection.status]}</Status>
                <div>
                  <Link to={`/app/inspections/${i.inspection.id}`} className={`${button.button} ${button.small} ${button.outline}`}>
                    {i.inspection.status === "COMPLETED" ? "Read the report" : "Open the inspection"}
                  </Link>
                </div>
              </div>
            </TitleBlock>
          )}
        </div>
      </div>
    </Page>
  );
}
