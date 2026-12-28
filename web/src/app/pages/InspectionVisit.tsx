import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import button from "../../components/Button.module.css";
import TitleBlock from "../../components/TitleBlock";
import { TextAreaField, formStyles } from "../Form";
import { dateTime } from "../format";
import { ACCURATE_ENOUGH_M, currentPosition, locationProblem, mapLink } from "../Location";
import { PrivateFiles } from "../PrivateFiles";
import type { ChecklistResult, Inspection, InspectionOutcome } from "../types";
import { uiStyles } from "../ui";
import { useAction } from "../useApi";
import { ReasonForm } from "./Inspections";
import styles from "./Inspections.module.css";

// The officer's side of an inspection, one panel per step: accept the time, check in at the
// property with GPS, then photos and the report.

export function OfficerVisit({ inspection: i, onChange }: { inspection: Inspection; onChange: () => void }) {
  if (i.status === "ASSIGNED") return <Accept inspection={i} onChange={onChange} />;
  if (i.status === "CONFIRMED") return <CheckIn inspection={i} onChange={onChange} />;
  if (i.status === "IN_PROGRESS") return <Report inspection={i} onChange={onChange} />;
  return null;
}

function Accept({ inspection: i, onChange }: { inspection: Inspection; onChange: () => void }) {
  const act = useAction();
  const navigate = useNavigate();
  const [declining, setDeclining] = useState(false);
  return (
    <TitleBlock title="Can you make it?" meta={i.scheduledFor ? dateTime(i.scheduledFor) : ""}>
      <div className={uiStyles.stack}>
        {act.error && (
          <p className={formStyles.alert} role="alert">
            {act.error}
          </p>
        )}
        {declining ? (
          <ReasonForm
            label="Why can't you take it?"
            submitLabel="Decline inspection"
            pending={act.pending}
            onCancel={() => setDeclining(false)}
            onSubmit={async (reason) =>
              (await act.run(`/inspections/${i.id}/decline`, "POST", {
                reason,
              })) && navigate("/app/inspections")
            }
          />
        ) : (
          <>
            <p className={uiStyles.small}>Confirming tells the renter and the landlord, and gives you the landlord's number to arrange access.</p>
            <div className={styles.buttons}>
              <button
                type="button"
                className={`${button.button} ${button.small}`}
                disabled={act.pending}
                onClick={async () => (await act.run(`/inspections/${i.id}/confirm`, "POST")) && onChange()}
              >
                {act.pending ? "Confirming…" : "Confirm the visit"}
              </button>
              <button type="button" className={`${button.button} ${button.small} ${button.outline}`} onClick={() => setDeclining(true)}>
                Decline
              </button>
            </div>
          </>
        )}
      </div>
    </TitleBlock>
  );
}

function CheckIn({ inspection: i, onChange }: { inspection: Inspection; onChange: () => void }) {
  const act = useAction();
  const [finding, setFinding] = useState(false);
  const [problem, setProblem] = useState("");
  const [mode, setMode] = useState<"check-in" | "no-show" | "decline">("check-in");
  const p = i.property;

  async function checkIn() {
    if (!("geolocation" in navigator)) return setProblem("This browser can't share your location. Open RENTrust on your phone at the property.");
    setProblem("");
    setFinding(true);
    try {
      const { coords } = await currentPosition();
      if (coords.accuracy > ACCURATE_ENOUGH_M)
        setProblem(`Your phone only knows where you are to within ${Math.round(coords.accuracy)} m. Step outside, wait a moment and try again.`);
      else if (
        await act.run(`/inspections/${i.id}/check-in`, "POST", {
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: coords.accuracy,
        })
      )
        onChange();
    } catch (err) {
      setProblem(locationProblem(err as GeolocationPositionError));
    } finally {
      setFinding(false);
    }
  }

  if (mode !== "check-in") {
    const noShow = mode === "no-show";
    return (
      <TitleBlock title={noShow ? "Couldn't get in" : "Hand it back"} meta="">
        {act.error && (
          <p className={formStyles.alert} role="alert">
            {act.error}
          </p>
        )}
        <ReasonForm
          label={noShow ? "What happened when you arrived?" : "Why can't you take it?"}
          submitLabel={noShow ? "Record that I couldn't get in" : "Decline inspection"}
          pending={act.pending}
          onCancel={() => setMode("check-in")}
          onSubmit={async (reason) => (await act.run(`/inspections/${i.id}/${noShow ? "no-show" : "decline"}`, "POST", { reason })) && onChange()}
        />
      </TitleBlock>
    );
  }

  return (
    <TitleBlock title="At the property" meta={i.scheduledFor ? dateTime(i.scheduledFor) : ""}>
      <div className={uiStyles.stack}>
        <p className={uiStyles.small}>
          Check in when you're standing at the property. Your phone's GPS is compared with where the lister pinned it
          {p.lat != null && p.lng != null && (
            <>
              {" "}
              (
              <a href={mapLink(p.lat, p.lng)} target="_blank" rel="noopener noreferrer">
                see the pin on a map
              </a>
              )
            </>
          )}
          ; within 150 m confirms the location.
        </p>
        {(problem || act.error) && (
          <p className={formStyles.alert} role="alert">
            {problem || act.error}
          </p>
        )}
        <div className={styles.buttons}>
          <button type="button" className={`${button.button} ${button.small}`} onClick={checkIn} disabled={finding || act.pending}>
            {finding ? "Finding you…" : act.pending ? "Checking in…" : "Check in here"}
          </button>
          <button type="button" className={uiStyles.linkButton} onClick={() => setMode("no-show")}>
            I couldn't get in
          </button>
          <button type="button" className={uiStyles.linkButton} onClick={() => setMode("decline")}>
            Hand it back
          </button>
        </div>
      </div>
    </TitleBlock>
  );
}

const RESULTS: { value: ChecklistResult; label: string }[] = [
  { value: "OK", label: "Fine" },
  { value: "ISSUE", label: "Issue" },
  { value: "NA", label: "Not checked" },
];

const OUTCOMES: { value: InspectionOutcome; label: string; hint: string }[] = [
  {
    value: "MATCHES_LISTING",
    label: "Matches the listing",
    hint: "Everything is as described.",
  },
  {
    value: "MINOR_ISSUES",
    label: "Minor issues",
    hint: "As described, with small problems worth knowing.",
  },
  {
    value: "DOES_NOT_MATCH",
    label: "Doesn't match the listing",
    hint: "Materially different from what was listed.",
  },
];

function Report({ inspection: i, onChange }: { inspection: Inspection; onChange: () => void }) {
  const file = useAction();
  const [checklist, setChecklist] = useState<Record<string, ChecklistResult>>({});
  const [outcome, setOutcome] = useState<InspectionOutcome | null>(null);
  const [error, setError] = useState("");
  const complete = i.checklist.every((c) => checklist[c.key]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!complete) return setError("Mark every item on the checklist.");
    if (!outcome) return setError("Choose the overall outcome.");
    if (!i.photos.length) return setError("Add at least one photo from the visit.");
    setError("");
    const notes = String(new FormData(event.currentTarget).get("notes") ?? "").trim();
    if (
      await file.run(`/inspections/${i.id}/complete`, "POST", {
        checklist,
        outcome,
        notes: notes || undefined,
      })
    )
      onChange();
  }

  return (
    <div className={styles.report}>
      <TitleBlock title="Your report" meta="On site">
        <form className={formStyles.form} onSubmit={handleSubmit} noValidate>
          <fieldset className={styles.fieldset}>
            <legend className={styles.subhead}>Photos</legend>
            <PrivateFiles
              files={i.photos}
              base={`/inspections/${i.id}/photos`}
              editable
              max={12}
              accept="image/jpeg,image/png,image/webp"
              addLabel="Add photos"
              hint="Up to 12. Rooms, kitchen, bathrooms, meters, and anything that's wrong."
              onChange={onChange}
            />
          </fieldset>
          <fieldset className={styles.fieldset}>
            <legend className={styles.subhead}>Checklist</legend>
            <ul className={styles.checklist}>
              {i.checklist.map((c) => (
                <li key={c.key}>
                  <span id={`item-${c.key}`}>{c.label}</span>
                  <div className={styles.segmented} role="radiogroup" aria-labelledby={`item-${c.key}`}>
                    {RESULTS.map((r) => (
                      <label key={r.value} data-result={r.value}>
                        <input
                          type="radio"
                          name={c.key}
                          value={r.value}
                          checked={checklist[c.key] === r.value}
                          onChange={() => setChecklist({ ...checklist, [c.key]: r.value })}
                        />
                        <span>{r.label}</span>
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </fieldset>
          <fieldset className={styles.fieldset}>
            <legend className={styles.subhead}>Overall</legend>
            <div className={styles.outcomes}>
              {OUTCOMES.map((o) => (
                <label key={o.value} className={styles.outcome}>
                  <input type="radio" name="outcome" value={o.value} checked={outcome === o.value} onChange={() => setOutcome(o.value)} />
                  <span>
                    <strong>{o.label}</strong>
                    {o.hint}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <TextAreaField
            label="Notes"
            name="notes"
            rows={4}
            maxLength={500}
            hint="Required if anything is marked as an issue. The renter and landlord both read these."
          />
          {(error || file.error) && (
            <p className={formStyles.alert} role="alert">
              {error || file.error}
            </p>
          )}
          <button type="submit" className={`${button.button} ${formStyles.submit}`} disabled={file.pending}>
            {file.pending ? "Filing…" : "File the report"}
          </button>
        </form>
      </TitleBlock>
    </div>
  );
}
