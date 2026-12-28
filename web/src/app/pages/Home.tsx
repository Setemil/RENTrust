import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import button from "../../components/Button.module.css";
import TitleBlock from "../../components/TitleBlock";
import { legalDocuments } from "../../legal/documents";
import { useAuth } from "../auth";
import { CheckField, Field, clearErrorOnInput, formStyles } from "../Form";
import { shortDate } from "../format";
import type { AccountStatus } from "../types";
import { Loading, ErrorNote, Page, Section, Status, TestNote, uiStyles, type BeaconState } from "../ui";
import { useAction, useApi } from "../useApi";
import { SelfieField } from "../Selfie";
import { ADMIN_URL } from "../sites";
import { greetingName } from "../user";
import styles from "./Home.module.css";

type CheckKey = "email" | "phone" | "terms" | "identity";

type Via = "EMAIL" | "WHATSAPP" | "SMS";
type Sent = { sentTo: string; via: Via; testCode?: string };
const VIA_NAME: Record<Via, string> = { EMAIL: "email", WHATSAPP: "WhatsApp", SMS: "SMS" };

// Phone codes can go by WhatsApp or SMS. The page offers only the routes the server says work;
// with neither connected (test mode) there is one button and the code shows on the page.
function phoneOptions(routes: AccountStatus["phoneRoutes"]): ("WHATSAPP" | "SMS")[] {
  const options: ("WHATSAPP" | "SMS")[] = [];
  if (routes.whatsapp) options.push("WHATSAPP");
  if (routes.sms) options.push("SMS");
  return options;
}

function OtpPanel({ channel, routes, onDone }: { channel: "EMAIL" | "PHONE"; routes: AccountStatus["phoneRoutes"]; onDone: () => void }) {
  const send = useAction();
  const verify = useAction();
  const [sent, setSent] = useState<Sent | null>(null);
  const [codeError, setCodeError] = useState("");
  const options = channel === "PHONE" ? phoneOptions(routes) : [];

  async function handleSend(via?: "WHATSAPP" | "SMS") {
    const result = await send.run<Sent>("/account/otp/send", "POST", { channel, ...(via ? { via } : {}) });
    if (result) setSent(result);
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "").trim();
    if (!/^\d{6}$/.test(code)) return setCodeError("Enter the 6-digit code.");
    setCodeError("");
    if (await verify.run("/account/otp/verify", "POST", { channel, code })) onDone();
  }

  if (!sent) {
    const where = channel === "EMAIL" ? "to your email address" : options.length ? `to your phone by ${options.map((o) => VIA_NAME[o]).join(" or ")}` : "to your phone";
    return (
      <div className={styles.panel}>
        <p className={uiStyles.small}>We'll send a 6-digit code {where}.</p>
        {send.error && <p className={formStyles.alert} role="alert">{send.error}</p>}
        <div className={formStyles.actionsRow}>
          {options.length === 0 ? (
            <button type="button" className={`${button.button} ${button.small}`} onClick={() => handleSend()} disabled={send.pending}>
              {send.pending ? "Sending…" : "Send code"}
            </button>
          ) : (
            options.map((via, i) => (
              <button
                key={via}
                type="button"
                className={`${button.button} ${button.small} ${i > 0 ? button.outline : ""}`}
                onClick={() => handleSend(via)}
                disabled={send.pending}
              >
                Send by {VIA_NAME[via]}
              </button>
            ))
          )}
        </div>
      </div>
    );
  }

  // After a phone code is sent, offer the other route in case this one doesn't arrive.
  const other = options.find((o) => o !== sent.via);
  return (
    <form className={`${styles.panel} ${formStyles.form}`} onSubmit={handleVerify} noValidate>
      <p className={uiStyles.small}>
        Code sent {channel === "PHONE" ? `by ${VIA_NAME[sent.via]} ` : ""}to <strong>{sent.sentTo}</strong>. It expires in 10 minutes.
      </p>
      {sent.testCode && (
        <TestNote>
          {channel === "EMAIL" ? "Email isn't" : `${VIA_NAME[sent.via]} isn't`} connected here, so here is your code: <strong className={styles.code}>{sent.testCode}</strong>
        </TestNote>
      )}
      {send.error && <p className={formStyles.alert} role="alert">{send.error}</p>}
      {verify.error && <p className={formStyles.alert} role="alert">{verify.error}</p>}
      <div className={styles.inline}>
        <Field label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={codeError} autoFocus />
        <button type="submit" className={`${button.button}`} disabled={verify.pending}>
          {verify.pending ? "Checking…" : "Confirm"}
        </button>
      </div>
      <div className={styles.resend}>
        <button type="button" className={uiStyles.linkButton} onClick={() => handleSend(channel === "PHONE" && options.length ? (sent.via as "WHATSAPP" | "SMS") : undefined)} disabled={send.pending}>
          Send a new code
        </button>
        {other && (
          <button type="button" className={uiStyles.linkButton} onClick={() => handleSend(other)} disabled={send.pending}>
            Didn't get it? Send by {VIA_NAME[other]} instead
          </button>
        )}
      </div>
    </form>
  );
}

// The documents open in a new tab, so the panel and its checkbox stay where they are.
function TermsPanel({ version, previous, onDone }: { version: string; previous: string | null; onDone: () => void }) {
  const accept = useAction();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!checked) return setError("Tick the box to accept.");
    if (await accept.run("/account/consents", "POST", { kinds: ["TERMS_OF_SERVICE", "PRIVACY_POLICY"] })) onDone();
  }

  return (
    <form className={`${styles.panel} ${formStyles.form}`} onSubmit={handleSubmit} noValidate>
      <p className={uiStyles.small}>
        {previous
          ? `RENTrust has updated these documents since you accepted version ${previous}. Read version ${version}, then accept it to carry on.`
          : "Read both documents before you accept. RENTrust records the version you accept and when."}
      </p>
      <ul className={styles.docs}>
        {legalDocuments.map((doc) => (
          <li key={doc.slug}>
            <div>
              <a href={doc.path} target="_blank" rel="noopener">
                {doc.title}
                <span className="visually-hidden"> (opens in a new tab)</span>
              </a>
              <p>
                Version {doc.version}, effective {doc.effective}
              </p>
            </div>
            <a href={doc.pdf} download className={styles.pdfLink}>
              PDF<span className="visually-hidden">: download the {doc.title}</span>
            </a>
          </li>
        ))}
      </ul>
      {accept.error && <p className={formStyles.alert} role="alert">{accept.error}</p>}
      <CheckField checked={checked} onChange={(e) => { setChecked(e.target.checked); setError(""); }} error={error}>
        I have read and agree to the RENTrust Terms of Use and Privacy Policy, version {version}.
      </CheckField>
      <button type="submit" className={`${button.button} ${button.small} ${formStyles.submit}`} disabled={accept.pending}>
        {accept.pending ? "Saving…" : "Accept"}
      </button>
    </form>
  );
}

type IdErrors = Partial<Record<"nin" | "dateOfBirth" | "selfie" | "registeredName" | "rcNumber" | "representativeName" | "representativeRole", string>>;

// What the person sees under the form, depending on how checks run on this server.
function checkNote(checks: AccountStatus["identityChecks"], isOrg: boolean) {
  if (checks === "manual") return <TestNote>No identity provider is connected here, so a RENTrust admin reviews your details by hand.</TestNote>;
  return (
    <p className={uiStyles.small}>
      {isOrg
        ? "RENTrust checks the number and name against the CAC register through Dojah, our verification partner. Most checks finish in a few seconds."
        : "RENTrust checks your NIN and selfie with the national identity record through Dojah, our verification partner. Only the last four digits of your NIN are kept."}
    </p>
  );
}

function validate(data: Record<string, string>, selfie: string, isOrg: boolean): IdErrors {
  const next: IdErrors = {};
  if (isOrg) {
    if (!data.registeredName?.trim()) next.registeredName = "Enter the name registered with CAC.";
    if (!/^(RC|BN|IT)?\s?\d{4,10}$/i.test(data.rcNumber?.trim() ?? "")) next.rcNumber = "Enter the CAC number, like RC 1234567.";
    if (!data.representativeName?.trim()) next.representativeName = "Enter the name of the person acting for the organisation.";
    if (!data.representativeRole?.trim()) next.representativeRole = "Enter their role, like Director.";
    return next;
  }
  if (!/^\d{11}$/.test(data.nin?.replace(/\s/g, "") ?? "")) next.nin = "Your NIN is the 11-digit number on your NIN slip or ID card.";
  if (!data.dateOfBirth) next.dateOfBirth = "Enter your date of birth.";
  if (!selfie) next.selfie = "Take a selfie to go with your NIN.";
  return next;
}

function IdentityPanel({ isOrg, checks, onDone }: { isOrg: boolean; checks: AccountStatus["identityChecks"]; onDone: () => void }) {
  const submit = useAction();
  const [errors, setErrors] = useState<IdErrors>({});
  const [selfie, setSelfie] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const next = validate(data, selfie, isOrg);
    setErrors(next);
    if (Object.keys(next).length) return;
    const body = isOrg ? data : { nin: data.nin.replace(/\s/g, ""), dateOfBirth: data.dateOfBirth, selfie };
    if (await submit.run("/account/verification", "POST", body)) onDone();
  }

  if (checks === "off") {
    return (
      <div className={styles.panel}>
        <p className={uiStyles.small}>Identity checks open shortly. We'll let you know here as soon as you can start.</p>
      </div>
    );
  }

  return (
    <form className={`${styles.panel} ${formStyles.form}`} onSubmit={handleSubmit} onInput={clearErrorOnInput(setErrors)} noValidate>
      {checkNote(checks, isOrg)}
      {submit.error && <p className={formStyles.alert} role="alert">{submit.error}</p>}
      {isOrg ? (
        <>
          <div className={formStyles.row}>
            <Field label="Registered name" name="registeredName" autoComplete="organization" hint="Exactly as on the CAC certificate" error={errors.registeredName} />
            <Field label="CAC number" name="rcNumber" placeholder="RC 1234567" error={errors.rcNumber} />
          </div>
          <div className={formStyles.row}>
            <Field label="Representative's full name" name="representativeName" autoComplete="name" error={errors.representativeName} />
            <Field label="Their role" name="representativeRole" placeholder="Director" error={errors.representativeRole} />
          </div>
        </>
      ) : (
        <>
          <div className={formStyles.row}>
            <Field label="NIN" name="nin" inputMode="numeric" autoComplete="off" maxLength={13} hint="11 digits, on your NIN slip or ID card" error={errors.nin} />
            <Field label="Date of birth" name="dateOfBirth" type="date" autoComplete="bday" error={errors.dateOfBirth} />
          </div>
          <SelfieField value={selfie} onChange={(value) => { setSelfie(value); setErrors((e) => ({ ...e, selfie: undefined })); }} error={errors.selfie} />
        </>
      )}
      <button type="submit" className={`${button.button} ${formStyles.submit}`} disabled={submit.pending}>
        {submit.pending ? "Checking…" : isOrg ? "Check business" : "Check my identity"}
      </button>
    </form>
  );
}

type Row = {
  key: CheckKey;
  name: string;
  detail: ReactNode;
  state: BeaconState;
  status: string;
  action?: string;
  blockedBy?: string;
};

function rowsFor(s: AccountStatus, user: { email: string; phone: string; userType: string }): Row[] {
  const isOrg = user.userType === "ORG";
  const phoneSoon = s.phoneCodes === "coming_soon";
  const contactDone = s.emailVerified && (s.phoneVerified || phoneSoon) && s.termsAccepted;
  const v = s.verification;
  const identity: Row = {
    key: "identity",
    name: isOrg ? "Business check" : "Identity check",
    detail: isOrg ? "Your CAC number and an authorised representative" : "Your NIN and a selfie",
    state: "open",
    status: "Not started",
    action: "Start",
    blockedBy: contactDone ? undefined : "Finish the checks above first.",
  };
  if (s.kycStatus === "PENDING") Object.assign(identity, { state: "pending", status: "In review", action: undefined, detail: `Submitted ${shortDate(v?.createdAt ?? null)}. RENTrust will let you know here.` });
  if (s.kycStatus === "VERIFIED") Object.assign(identity, { state: "verified", status: "Verified", action: undefined, detail: v?.reviewedAt ? `Verified ${shortDate(v.reviewedAt)}` : identity.detail });
  if (s.kycStatus === "REJECTED") Object.assign(identity, { state: "rejected", status: "Didn't pass", action: "Try again", detail: v?.reviewNote ?? identity.detail });
  // Paused on this server: nothing waits on it, so it isn't counted or offered.
  if (s.identityChecks === "coming_soon" && s.kycStatus !== "VERIFIED") {
    Object.assign(identity, { state: "muted", status: "Coming soon", action: undefined, blockedBy: undefined, detail: `${isOrg ? "Checking your CAC registration" : "Checking your identity"} is coming soon. You don't need it for now.` });
  }

  return [
    { key: "email", name: "Email address", detail: user.email, state: s.emailVerified ? "verified" : "open", status: s.emailVerified ? "Confirmed" : "Not confirmed", action: s.emailVerified ? undefined : "Confirm" },
    phoneSoon && !s.phoneVerified
      ? { key: "phone", name: "Phone number", detail: `${user.phone}. Confirming by WhatsApp or SMS is coming soon; you don't need it for now.`, state: "muted", status: "Coming soon" }
      : { key: "phone", name: "Phone number", detail: user.phone, state: s.phoneVerified ? "verified" : "open", status: s.phoneVerified ? "Confirmed" : "Not confirmed", action: s.phoneVerified ? undefined : "Confirm" },
    termsRow(s),
    identity,
  ];
}

// An older acceptance counts as "update to accept", not as never accepted.
function termsRow(s: AccountStatus): Row {
  const name = "Terms of Use and Privacy Policy";
  if (s.termsAccepted) return { key: "terms", name, detail: `Accepted, version ${s.consentVersion}`, state: "verified", status: "Accepted" };
  if (s.termsAcceptedVersion) {
    return { key: "terms", name, detail: `Updated to version ${s.consentVersion}. Read it and accept again.`, state: "open", status: "Update to accept", action: "Review" };
  }
  return { key: "terms", name, detail: "What you agree to, and how RENTrust uses your data", state: "open", status: "Not accepted", action: "Review" };
}

function NextSteps({ roles, verified }: { roles: string[]; verified: boolean }) {
  const items: { to: string; label: string; body: string }[] = [];

  if (roles.includes("SEEKER")) {
    items.push({ to: "/app/listings", label: "Browse the marketplace", body: verified ? "Every listed property's documents have been checked by RENTrust." : "You can browse now. Showing interest needs your identity check." });
    items.push({ to: "/app/profile", label: "Complete your profile", body: "Who will live there and where you work. Landlords read it when you show interest, so it's needed first." });
    items.push({ to: "/app/interests", label: "Track your interests", body: "Where each one stands, from the landlord's terms to their decision." });
  }
  if (roles.includes("LANDLORD") || roles.includes("AGENT")) {
    items.push({ to: "/app/properties/new", label: "List a property", body: verified ? "Add details, set your terms, then send it for review." : "You can prepare a draft now and submit it once your identity check is verified." });
    items.push({ to: "/app/enquiries", label: "Review enquiries", body: "Character reports and approve or reject decisions." });
  }
  return (
    <TitleBlock title="What you can do" meta={verified ? "Unlocked" : "Partly unlocked"}>
      <ul className={styles.next}>
        {roles.includes("ADMIN") && (
          <li>
            <a href={ADMIN_URL}>Open the staff site</a>
            <p>Checks, documents, listings, officers and inspections waiting for a decision.</p>
          </li>
        )}
        {items.map((item) => (
          <li key={item.to}>
            <Link to={item.to}>{item.label}</Link>
            <p>{item.body}</p>
          </li>
        ))}
      </ul>
    </TitleBlock>
  );
}

export default function Home() {
  const { user, refresh } = useAuth();
  const { data, error, loading, reload } = useApi<AccountStatus>("/account/status");
  const [open, setOpen] = useState<CheckKey | null>(null);

  const done = async () => {
    setOpen(null);
    await refresh();
    reload();
  };

  if (!user) return null;
  const rows = data ? rowsFor(data, user) : [];
  // A check that's coming soon isn't counted: it can't be done yet and isn't needed.
  const counted = rows.filter((r) => r.state !== "muted");
  const complete = counted.filter((r) => r.state === "verified").length;
  const intro = !data
    ? "Checking where your account stands…"
    : complete === counted.length
      ? "Every check on your account is complete."
      : `${complete} of ${counted.length} checks complete. Each one unlocks more of RENTrust.`;

  return (
    <Page title={`Hello, ${greetingName(user)}.`} intro={intro}>
      <div className={uiStyles.twoCol}>
        <Section title="Your checks" meta={data ? `${complete} of ${counted.length} complete` : undefined} id="checks-title">
          {loading && !data && <Loading rows={4} label="Loading your checks" />}
          {error && <ErrorNote message={error.message} retry={reload} />}
          {data && (
            <ol className={styles.checks}>
              {rows.map((row) => (
                <li key={row.key} className={styles.row} data-open={open === row.key || undefined}>
                  <div className={styles.line}>
                    <Status state={row.state}>
                      <span className="visually-hidden">{row.status}</span>
                    </Status>
                    <div className={styles.what}>
                      <h3>{row.name}</h3>
                      <p>{row.detail}</p>
                    </div>
                    <p className={styles.status} data-state={row.state}>
                      {row.status}
                    </p>
                    <div className={styles.act}>
                      {row.action && !row.blockedBy && (
                        <button
                          type="button"
                          className={uiStyles.linkButton}
                          aria-expanded={open === row.key}
                          onClick={() => setOpen(open === row.key ? null : row.key)}
                        >
                          {open === row.key ? "Close" : row.action}
                        </button>
                      )}
                      {row.action && row.blockedBy && <span className={uiStyles.muted}>{row.blockedBy}</span>}
                    </div>
                  </div>
                  {open === "email" && row.key === "email" && <OtpPanel channel="EMAIL" routes={data.phoneRoutes} onDone={done} />}
                  {open === "phone" && row.key === "phone" && <OtpPanel channel="PHONE" routes={data.phoneRoutes} onDone={done} />}
                  {open === "terms" && row.key === "terms" && <TermsPanel version={data.consentVersion} previous={data.termsAccepted ? null : data.termsAcceptedVersion} onDone={done} />}
                  {open === "identity" && row.key === "identity" && <IdentityPanel isOrg={user.userType === "ORG"} checks={data.identityChecks} onDone={done} />}
                </li>
              ))}
              <li className={styles.row}>
                <div className={styles.line}>
                  <Status state="muted">
                    <span className="visually-hidden">Not available yet</span>
                  </Status>
                  <div className={styles.what}>
                    <h3>Two-step sign-in</h3>
                    <p>A code on each sign-in. Arrives in a later release.</p>
                  </div>
                  <p className={styles.status} data-state="muted">
                    Not available yet
                  </p>
                  <div className={styles.act} />
                </div>
              </li>
            </ol>
          )}
        </Section>
        <NextSteps roles={user.roles} verified={user.identityCleared} />
      </div>
    </Page>
  );
}
