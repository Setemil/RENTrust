import { useState, type FormEvent } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router";
import button from "../components/Button.module.css";
import Logo from "../components/Logo";
import shell from "../app/AppShell.module.css";
import AuthLayout from "../app/AuthLayout";
import { useAuth } from "../app/auth";
import { Field, clearErrorOnInput, formStyles } from "../app/Form";
import { MAIN_URL } from "../app/sites";
import { Empty, Page } from "../app/ui";
import { useApi } from "../app/useApi";
import { displayName } from "../app/user";
import styles from "./Admin.module.css";

// The staff site's frame: sign-in, the admin-only gate, and the header with every queue.

export type Overview = { peopleChecks: number; propertyChecks: number; listings: number; officers: number; inspections: number; awaiting: number; users: number; live: number };

const SECTIONS = [
  { to: "/checks", label: "People checks", count: "peopleChecks" },
  { to: "/documents", label: "Property documents", count: "propertyChecks" },
  { to: "/listings", label: "Listings", count: "listings" },
  { to: "/officers", label: "Officers", count: "officers" },
  { to: "/inspections", label: "Inspections", count: "inspections" },
  { to: "/interests", label: "Interests" },
  { to: "/users", label: "Users" },
  { to: "/audit", label: "Audit log" },
] as const;

function Loading() {
  return (
    <p className={shell.loading} role="status">
      Loading…
    </p>
  );
}

// Signed in as an admin: the header, the queues and the page. Anyone else is turned away.
export function StaffLayout() {
  const { user, loading, logout } = useAuth();
  const location = useLocation();
  const isAdmin = Boolean(user?.roles.includes("ADMIN"));
  const { data } = useApi<Overview>(isAdmin ? "/admin/overview" : null);

  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  const links = SECTIONS.map((s) => {
    const count = "count" in s ? data?.[s.count] : undefined;
    return (
      <NavLink key={s.to} to={s.to}>
        {s.label}
        {count ? <span className={styles.navCount}>{count}</span> : null}
      </NavLink>
    );
  });

  return (
    <div className={shell.app}>
      <a href="#main" className={shell.skip}>
        Skip to content
      </a>
      <header className={shell.header}>
        <div className={shell.inner}>
          <Link to="/" className={shell.home} aria-label="RENTrust staff home">
            <Logo />
          </Link>
          <span className={styles.staffMark}>Staff</span>
          <span className={styles.spacer} />
          <p className={shell.who}>
            <span>{displayName(user)}</span>
            <span className={shell.role}>{isAdmin ? "RENTrust admin" : "Not staff"}</span>
          </p>
          <button type="button" className={`${button.button} ${button.outline} ${button.small}`} onClick={logout}>
            Sign out
          </button>
        </div>
        {isAdmin && (
          <nav aria-label="Queues" className={styles.staffNav}>
            {links}
          </nav>
        )}
      </header>
      <main id="main">
        {isAdmin ? (
          <Outlet />
        ) : (
          <Page title="Staff only">
            <Empty title="This site is for RENTrust staff" action={<a href={`${MAIN_URL}/app`}>Go to RENTrust</a>}>
              Your account doesn't have admin access. If you should, ask another admin to grant it.
            </Empty>
          </Page>
        )}
      </main>
    </div>
  );
}

export function StaffLogin() {
  const { user, loading, login } = useAuth();
  const location = useLocation();
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (loading) return <Loading />;
  if (user) return <Navigate to={(location.state as { from?: string } | null)?.from ?? "/"} replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const next: typeof errors = {};
    if (!email) next.email = "Enter your email address.";
    if (!password) next.password = "Enter your password.";
    setErrors(next);
    setFormError("");
    if (Object.keys(next).length) return;
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className={shell.app}>
      <header className={shell.header}>
        <div className={shell.inner}>
          <Logo />
          <span className={styles.staffMark}>Staff</span>
        </div>
      </header>
      <main>
        <AuthLayout id="staff-sign-in" heading="RENTrust staff." intro="Review checks, documents, listings, officers and inspections. Every decision here is recorded in the audit log." blockTitle="Sign in" blockMeta="Admins only">
          <title>Sign in | RENTrust Staff</title>
          <form className={formStyles.form} onSubmit={handleSubmit} onInput={clearErrorOnInput(setErrors)} noValidate>
            {formError && (
              <p className={formStyles.alert} role="alert">
                {formError}
              </p>
            )}
            <Field label="Email address" name="email" type="email" autoComplete="email" error={errors.email} autoFocus />
            <Field label="Password" name="password" type="password" autoComplete="current-password" error={errors.password} />
            <button type="submit" className={`${button.button} ${formStyles.submit}`} disabled={submitting}>
              {submitting ? "Signing in…" : "Sign in"}
            </button>
            <p className={formStyles.foot}>
              Forgot your password? <a href={`${MAIN_URL}/forgot-password`}>Set a new one on RENTrust</a>
            </p>
          </form>
        </AuthLayout>
      </main>
    </div>
  );
}
