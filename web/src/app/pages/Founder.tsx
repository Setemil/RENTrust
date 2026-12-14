import { useEffect } from "react";
import { Link, Navigate, useParams } from "react-router";
import button from "../../components/Button.module.css";
import ExternalArrow from "../../components/ExternalArrow";
import Logo from "../../components/Logo";
import { team } from "../../content";
import shell from "../AppShell.module.css";
import styles from "./Founder.module.css";

// A founder's full bio at /team/<slug>, linked from "Read full bio" in the landing page's About
// section. The text lives in content.ts (`team`); a founder without a bio has no page yet.
export default function Founder() {
  const { slug } = useParams();
  const person = team.find((p) => p.slug === slug && p.bio.length > 0);

  useEffect(() => {
    if (!person) return;
    const before = document.title;
    document.title = `${person.name} · RENTrust`;
    // Arriving from the bottom of the landing page, start at the top of the bio.
    window.scrollTo(0, 0);
    return () => {
      document.title = before;
    };
  }, [person]);

  if (!person) return <Navigate to="/" replace />;

  return (
    <div className={shell.app}>
      <header className={shell.header}>
        <div className={shell.inner}>
          <Link to="/" className={shell.home} aria-label="RENTrust home">
            <Logo />
          </Link>
          <Link to="/#about" className={styles.back}>
            About RENTrust
          </Link>
        </div>
      </header>

      <main className={styles.page}>
        <article className={styles.sheet}>
          <aside className={styles.side}>
            <figure className={styles.portrait}>
              <img src={person.photo} alt={`${person.name}, ${person.role}`} />
            </figure>
            <dl className={styles.contact}>
              <div>
                <dt>Portfolio</dt>
                <dd>
                  <a href={person.portfolio} target="_blank" rel="noopener noreferrer">
                    {new URL(person.portfolio).host}
                    <ExternalArrow />
                    <span className="visually-hidden"> (opens in a new tab)</span>
                  </a>
                </dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>
                  <a href={`mailto:${person.email}`}>{person.email}</a>
                </dd>
              </div>
            </dl>
          </aside>

          <div className={styles.body}>
            <header className={styles.head}>
              <h1>{person.name}</h1>
              <p className={styles.role}>{person.role}</p>
              {person.credentials.length > 0 && (
                <ul className={styles.credentials}>
                  {person.credentials.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </header>
            {person.motto && <p className={styles.motto}>{person.motto}</p>}
            <div className={styles.bio}>
              {person.bio.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
            {person.closing && <p className={styles.closing}>{person.closing}</p>}
            <footer className={styles.foot}>
              <Link to="/signup" className={button.button}>
                Create an account
              </Link>
              <Link to="/#about" className={styles.backLink}>
                Back to About RENTrust
              </Link>
            </footer>
          </div>
        </article>
      </main>
    </div>
  );
}
