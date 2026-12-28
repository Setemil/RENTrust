import { useState, type FormEvent } from "react";
import button from "../../components/Button.module.css";
import TitleBlock from "../../components/TitleBlock";
import { api, type AuthResponse, type User, type WorkDetails } from "../api";
import { useAuth } from "../auth";
import { Field, SelectField, clearErrorOnInput, formStyles } from "../Form";
import { PrivateFiles } from "../PrivateFiles";
import type { PrivateFile } from "../types";
import { ErrorNote, Loading, Page, uiStyles } from "../ui";
import { useAction, useApi } from "../useApi";
import { displayName, formatDate, roleLabels } from "../user";
import styles from "./Profile.module.css";

type PasswordErrors = Partial<Record<"currentPassword" | "newPassword" | "confirmPassword", string>>;

function ChangePassword() {
  const { token, startSession } = useAuth();
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("currentPassword") ?? "");
    const newPassword = String(data.get("newPassword") ?? "");
    const confirmPassword = String(data.get("confirmPassword") ?? "");

    const next: PasswordErrors = {};
    if (!currentPassword) next.currentPassword = "Enter your current password.";
    if (newPassword.length < 8) next.newPassword = "Use at least 8 characters.";
    else if (newPassword === currentPassword) next.newPassword = "Choose a password different from your current one.";
    if (confirmPassword !== newPassword) next.confirmPassword = "This doesn't match the new password.";
    setErrors(next);
    setFormError("");
    setSaved(false);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      // The change signs out every older token, including this tab's, so keep the fresh one.
      startSession(await api<AuthResponse>("/auth/password", { method: "PATCH", token, body: { currentPassword, newPassword } }));
      form.reset();
      setSaved(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className={formStyles.form} onSubmit={handleSubmit} onInput={clearErrorOnInput(setErrors)} noValidate>
      {formError && (
        <p className={formStyles.alert} role="alert">
          {formError}
        </p>
      )}
      <Field
        label="Current password"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        error={errors.currentPassword}
      />
      <Field
        label="New password"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters."
        error={errors.newPassword}
      />
      <Field
        label="Confirm new password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        error={errors.confirmPassword}
      />
      <button type="submit" className={`${button.button} ${formStyles.submit}`} disabled={submitting}>
        {submitting ? "Saving…" : "Update password"}
      </button>
      <p className={formStyles.status} role="status">
        {saved ? "Password updated. Use the new one next time you sign in." : ""}
      </p>
    </form>
  );
}

type WorkErrors = Partial<Record<"firstName" | "lastName" | "householdSize" | "status" | "gender" | "maritalStatus" | "employer" | "address" | "email", string>>;
type WorkView = { work: WorkDetails; householdSize: number | null; documents: { certificate: PrivateFile[]; statusReport: PrivateFile[] }; missing: string[] };

const choose = { value: "", label: "Choose…" };

// An employee confirms their workplace email with a code sent to it. Free providers such as Gmail
// are accepted, but staff see that the address isn't a company one.
function WorkEmailCheck({ work, onChange }: { work: WorkDetails; onChange: () => void }) {
  const send = useAction();
  const verify = useAction();
  const [testCode, setTestCode] = useState("");
  const [sent, setSent] = useState(false);

  if (!work.email) return null;
  if (work.emailVerified) return <p className={uiStyles.small}>Work email {work.email} is confirmed.</p>;

  async function handleSend() {
    const result = await send.run<{ testCode?: string }>("/account/work/email/send", "POST");
    if (result) {
      setSent(true);
      setTestCode(result.testCode ?? "");
    }
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "").trim();
    if (await verify.run("/account/work/email/verify", "POST", { code })) onChange();
  }

  return (
    <div className={uiStyles.stack}>
      <p className={uiStyles.small}>Confirm {work.email}: we send a code to that address.</p>
      {send.error && <p className={formStyles.alert} role="alert">{send.error}</p>}
      <button type="button" className={`${button.button} ${button.outline} ${button.small}`} onClick={handleSend} disabled={send.pending}>
        {send.pending ? "Sending…" : sent ? "Send a new code" : "Send a code"}
      </button>
      {sent && (
        <form className={formStyles.form} onSubmit={handleVerify} noValidate>
          {testCode && <p className={uiStyles.small}>Test mode: your code is {testCode}.</p>}
          {verify.error && <p className={formStyles.alert} role="alert">{verify.error}</p>}
          <Field label="Code from your work email" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={10} />
          <button type="submit" className={`${button.button} ${formStyles.submit}`} disabled={verify.pending}>
            {verify.pending ? "Checking…" : "Confirm work email"}
          </button>
        </form>
      )}
    </div>
  );
}

// A self-employed renter proves the business with its registration certificate and status report.
function BusinessDocuments({ view, onChange }: { view: WorkView; onChange: () => void }) {
  return (
    <div className={uiStyles.stack}>
      <p className={uiStyles.small}>Upload your business registration certificate and your CAC status report, as a photo or a PDF.</p>
      <PrivateFiles files={view.documents.certificate} base="/account/work/documents/certificate" editable max={2} addLabel="Add business certificate" hint="Photo or PDF, up to 10 MB." onChange={onChange} />
      <PrivateFiles files={view.documents.statusReport} base="/account/work/documents/status-report" editable max={2} addLabel="Add status report" hint="Photo or PDF, up to 10 MB." onChange={onChange} />
    </div>
  );
}

// About the renter, who will live there and their work. Landlords receive it as one sentence when
// the renter shows interest, e.g. "Ada Obi, a married woman, who works as an accountant at the
// Ikorodu branch of Access Bank (workplace email confirmed), has shown interest in your 2-bedroom
// home in Yaba for a household of 4." It is needed before showing interest.
function WorkFields({ view, profile, onChange }: { view: WorkView; profile: User["profile"]; onChange: () => void }) {
  const save = useAction();
  const { work } = view;
  const [status, setStatus] = useState<string>(work.status ?? "");
  const [errors, setErrors] = useState<WorkErrors>({});
  const employed = status === "EMPLOYED";
  const selfEmployed = status === "SELF_EMPLOYED";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const body = {
      firstName: text("firstName"),
      lastName: text("lastName"),
      gender: text("gender"),
      maritalStatus: text("maritalStatus"),
      householdSize: Number(text("householdSize")) || null,
      status: text("status"),
      occupation: text("occupation"),
      employer: text("employer"),
      branch: text("branch"),
      address: text("address"),
      email: text("email"),
    };
    const next: WorkErrors = {};
    if (!body.firstName) next.firstName = "Enter your first name.";
    if (!body.lastName) next.lastName = "Enter your last name.";
    if (!body.gender) next.gender = "Choose one.";
    if (!body.maritalStatus) next.maritalStatus = "Choose one.";
    if (!body.householdSize || body.householdSize < 1 || body.householdSize > 30) next.householdSize = "Enter a number from 1 to 30, counting yourself.";
    if (!body.status) next.status = "Choose employed, self-employed or retired.";
    if (body.branch && !body.employer) next.employer = "Add the organisation the branch belongs to.";
    if (Object.keys(next).length) return setErrors(next);
    setErrors({});
    if (await save.run("/account/work", "PUT", body)) onChange();
  }

  return (
    <div className={uiStyles.stack}>
      {view.missing.length > 0 ? (
        <p className={uiStyles.small}>You need these before you can show interest in a property: {view.missing.join(", ")}.</p>
      ) : (
        <p className={uiStyles.small}>Your details are complete. You can show interest in properties.</p>
      )}
      <form className={formStyles.form} onSubmit={handleSubmit} onInput={clearErrorOnInput(setErrors)} noValidate>
        {save.error && <p className={formStyles.alert} role="alert">{save.error}</p>}
        <Field label="First name" name="firstName" defaultValue={profile.firstName} maxLength={60} autoComplete="given-name" error={errors.firstName} />
        <Field label="Last name" name="lastName" defaultValue={profile.lastName} maxLength={60} autoComplete="family-name" error={errors.lastName} />
        <SelectField label="Gender" name="gender" defaultValue={profile.gender ?? ""} error={errors.gender} options={[choose, { value: "FEMALE", label: "Female" }, { value: "MALE", label: "Male" }]} />
        <SelectField label="Marital status" name="maritalStatus" defaultValue={profile.maritalStatus ?? ""} error={errors.maritalStatus} options={[choose, { value: "SINGLE", label: "Single" }, { value: "MARRIED", label: "Married" }]} />
        <Field
          label="Number of people who will live there"
          name="householdSize"
          inputMode="numeric"
          defaultValue={view.householdSize ?? ""}
          hint="Count yourself, your spouse, children and anyone else moving in."
          error={errors.householdSize}
        />
        <SelectField
          label="Occupation"
          name="status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          error={errors.status}
          options={[choose, { value: "EMPLOYED", label: "Employee" }, { value: "SELF_EMPLOYED", label: "Self-employed" }, { value: "RETIRED", label: "Retired" }]}
        />
        {(employed || selfEmployed) && (
          <>
            <Field label={employed ? "Name of organisation" : "Name of business"} name="employer" defaultValue={work.employer} maxLength={80} autoComplete="organization" error={errors.employer} />
            {employed && <Field label="Branch or office (optional)" name="branch" defaultValue={work.branch} maxLength={80} hint="For example Ikorodu, or Head office." />}
            <Field label={employed ? "Workplace address" : "Business address"} name="address" defaultValue={work.address} maxLength={200} autoComplete="street-address" error={errors.address} />
            <Field label="Job title (optional)" name="occupation" defaultValue={work.occupation} maxLength={80} autoComplete="organization-title" hint={employed ? "For example Accountant." : "For example Tailor, or Pharmacist."} />
            {employed && (
              <Field label="Organisation email address" name="email" type="email" defaultValue={work.email} maxLength={120} autoComplete="work email" hint="We send a code to confirm you work there. Your company address works best." error={errors.email} />
            )}
          </>
        )}
        <button type="submit" className={`${button.button} ${formStyles.submit}`} disabled={save.pending}>
          {save.pending ? "Saving…" : "Save details"}
        </button>
      </form>
      {work.status === "EMPLOYED" && <WorkEmailCheck work={work} onChange={onChange} />}
      {work.status === "SELF_EMPLOYED" && <BusinessDocuments view={view} onChange={onChange} />}
    </div>
  );
}

function WorkForm({ profile }: { profile: User["profile"] }) {
  const { refresh } = useAuth();
  const view = useApi<WorkView>("/account/work");
  if (view.error) return <ErrorNote message={view.error.message} retry={view.reload} />;
  if (!view.data) return <Loading rows={3} />;
  async function handleChange() {
    view.reload();
    await refresh();
  }
  return <WorkFields key={JSON.stringify(view.data)} view={view.data} profile={profile} onChange={handleChange} />;
}

export default function Profile() {
  const user = useAuth().user!;
  const isOrg = user.userType === "ORG";

  const details = [
    { label: isOrg ? "Organisation" : "Name", value: displayName(user) },
    { label: "Email address", value: user.email },
    { label: "Phone number", value: user.phone },
    { label: "Joining as", value: user.roles.map((role) => roleLabels[role]).join(", ") },
    { label: "Account type", value: isOrg ? "Organisation" : "Individual" },
    { label: "Member since", value: formatDate(user.createdAt) },
  ];

  return (
    <Page title="Your profile" intro="The details RENTrust holds for your account.">
      <div className={styles.layout}>
        <TitleBlock title="Account details" meta={user.status === "ACTIVE" ? "Active" : "Suspended"}>
          <dl className={styles.details}>
            {details.map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        </TitleBlock>
        <div className={styles.column}>
          {!isOrg && (
            <TitleBlock title="About you and your work" meta="Needed to show interest">
              <WorkForm profile={user.profile} />
            </TitleBlock>
          )}
          <TitleBlock title="Change password" meta="Security">
            <ChangePassword />
          </TitleBlock>
        </div>
      </div>
    </Page>
  );
}
