import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import button from "../../components/Button.module.css";
import TitleBlock from "../../components/TitleBlock";
import { useAuth } from "../auth";
import { Field, SelectField, TextAreaField, formStyles } from "../Form";
import { shortDate } from "../format";
import type { OfficerApplication, OfficerArea } from "../types";
import { Empty, ErrorNote, Loading, Page, Schedule, Status, uiStyles } from "../ui";
import { useAction, useApi } from "../useApi";
import styles from "./Officer.module.css";

// Applying to be an inspection officer, and where that application stands.

const STATES = [
  { value: "Lagos", label: "Lagos" },
  { value: "FCT Abuja", label: "FCT Abuja" },
];

const statusText = {
  PENDING: { state: "pending", label: "Being reviewed", note: "RENTrust is reviewing your application. You'll get an email when it's decided." },
  APPROVED: { state: "verified", label: "Approved", note: "You're an inspection officer. Inspections assigned to you appear under Inspections." },
  REJECTED: { state: "rejected", label: "Not approved", note: "RENTrust couldn't approve this application. You can apply again." },
  REVOKED: { state: "muted", label: "Ended", note: "Your inspection officer role has ended. You can apply again." },
} as const;

export default function Officer() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi<{ application: OfficerApplication | null }>("/officers/applications/mine");
  const title = "Inspection officers";
  const intro = "Officers visit properties renters are about to commit to, confirm the location on site and report what they find. RENTrust pays per inspection.";

  if (loading && !data) return <Page title={title} intro={intro}><Loading rows={4} /></Page>;
  if (error || !data) return <Page title={title} intro={intro}><ErrorNote message={error?.message ?? "Something went wrong"} retry={reload} /></Page>;

  const a = data.application;
  const canApply = !a || a.status === "REJECTED" || a.status === "REVOKED";

  if (user!.userType !== "IND") {
    return (
      <Page title={title} intro={intro}>
        <Empty title="Officers apply as individuals">Inspection officers apply with a personal account, not an organisation's.</Empty>
      </Page>
    );
  }
  if (canApply && user!.kycStatus !== "VERIFIED") {
    return (
      <Page title={title} intro={intro}>
        <Empty title="Verify your identity first" action={<Link to="/app" className={`${button.button} ${button.small}`}>Go to your checks</Link>}>
          Officers go into people's homes, so RENTrust checks every officer's identity before they apply.
        </Empty>
      </Page>
    );
  }

  return (
    <Page title={title} intro={intro}>
      <div className={uiStyles.twoCol}>
        {a && <ApplicationStatus application={a} />}
        {canApply && <ApplyForm onDone={reload} />}
      </div>
    </Page>
  );
}

function ApplicationStatus({ application: a }: { application: OfficerApplication }) {
  const s = statusText[a.status];
  return (
    <TitleBlock title="Your application" meta={`Sent ${shortDate(a.createdAt)}`}>
      <div className={uiStyles.stack}>
        <Status state={s.state}>{s.label}</Status>
        <p className={uiStyles.small}>{s.note}</p>
        {a.reviewNote && a.status !== "APPROVED" && <Schedule compact rows={[{ label: "RENTrust's note", value: a.reviewNote }]} />}
        <Schedule
          compact
          rows={[
            { label: "Areas", value: a.areas.map((x) => `${x.lga}, ${x.state}`).join("; ") },
            { label: "Availability", value: a.availability },
          ]}
        />
        {a.status === "APPROVED" && (
          <Link to="/app/inspections" className={`${button.button} ${button.small}`}>
            Open your inspections
          </Link>
        )}
      </div>
    </TitleBlock>
  );
}

function ApplyForm({ onDone }: { onDone: () => void }) {
  const send = useAction();
  const [areas, setAreas] = useState<OfficerArea[]>([{ state: "Lagos", lga: "" }]);
  const [errors, setErrors] = useState<Partial<Record<"areas" | "experience" | "availability", string>>>({});

  const setArea = (n: number, change: Partial<OfficerArea>) => setAreas(areas.map((a, i) => (i === n ? { ...a, ...change } : a)));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const experience = String(data.get("experience") ?? "").trim();
    const availability = String(data.get("availability") ?? "").trim();
    const filled = areas.map((a) => ({ state: a.state, lga: a.lga.trim() })).filter((a) => a.lga);
    const next: typeof errors = {};
    if (!filled.length) next.areas = "Add at least one LGA you can visit.";
    if (!experience) next.experience = "Tell RENTrust about your experience.";
    if (!availability) next.availability = "Say when you're usually free.";
    setErrors(next);
    if (Object.keys(next).length) return;
    if (await send.run("/officers/applications", "POST", { areas: filled, experience, availability })) onDone();
  }

  return (
    <TitleBlock title="Apply" meta="About 2 minutes">
      <form className={formStyles.form} onSubmit={handleSubmit} noValidate>
        {send.error && <p className={formStyles.alert} role="alert">{send.error}</p>}
        <fieldset className={styles.areas}>
          <legend>Where you can inspect</legend>
          {areas.map((a, n) => (
            <div key={n} className={styles.area}>
              <SelectField label="State" name={`state-${n}`} options={STATES} value={a.state} onChange={(e) => setArea(n, { state: e.target.value })} />
              <Field label="LGA" name={`lga-${n}`} value={a.lga} onChange={(e) => setArea(n, { lga: e.target.value })} maxLength={60} placeholder="e.g. Ikeja" />
              {areas.length > 1 && (
                <button type="button" className={uiStyles.linkButton} onClick={() => setAreas(areas.filter((_, i) => i !== n))}>
                  Remove
                </button>
              )}
            </div>
          ))}
          {errors.areas && <p className={formStyles.alert} role="alert">{errors.areas}</p>}
          {areas.length < 10 && (
            <button type="button" className={uiStyles.linkButton} onClick={() => setAreas([...areas, { state: areas.at(-1)!.state, lga: "" }])}>
              Add another LGA
            </button>
          )}
        </fieldset>
        <TextAreaField
          label="Experience"
          name="experience"
          rows={4}
          maxLength={1000}
          hint="Surveying, estate management, building trades, property management: anything that helps you judge a property."
          error={errors.experience}
        />
        <Field label="When you're usually free" name="availability" maxLength={300} placeholder="Weekdays after 2pm, Saturdays" error={errors.availability} />
        <button type="submit" className={`${button.button} ${formStyles.submit}`} disabled={send.pending}>
          {send.pending ? "Sending…" : "Send application"}
        </button>
      </form>
    </TitleBlock>
  );
}
