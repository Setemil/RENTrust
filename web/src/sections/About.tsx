import { Link } from "react-router";
import { about, team } from "../content";
import button from "../components/Button.module.css";
import ExternalArrow from "../components/ExternalArrow";
import Sheet, { type SheetInfo } from "../components/Sheet";
import AboutTabs from "./AboutTabs";
import styles from "./About.module.css";

// Who RENTrust is: the company in a sentence, its mission, vision, services and commitments
// behind tabs, the founders (full bios on their own pages), then a way in.
// The words, names and photos live in content.ts (`about`, `team`).
export default function About({ sheet }: { sheet: SheetInfo }) {
  return (
    <Sheet id="about" sheet={sheet} tone="navy" title={about.title} intro={about.body} className={styles.sheet}>
      <AboutTabs />

      <section aria-labelledby="founders-title" className={styles.founders}>
        <h3 id="founders-title">Meet our co-founders</h3>
        <ul className={styles.team}>
          {team.map((person) => (
            <li key={person.slug} className={styles.person}>
              <figure className={styles.portrait}>
                {person.photo ? (
                  <img src={person.photo} alt={`${person.name}, ${person.role}`} loading="lazy" />
                ) : (
                  <div className={styles.empty} aria-hidden="true">
                    <span>{person.short}</span>
                    <span>Photo to come</span>
                  </div>
                )}
              </figure>
              <div className={styles.caption}>
                <h4>{person.name}</h4>
                <p className={styles.role}>{person.role}</p>
                {person.credentials.length > 0 && (
                  <ul className={`${styles.divided} ${styles.credentials}`}>
                    {person.credentials.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
                {person.bio.length > 0 ? (
                  <Link to={`/team/${person.slug}`} className={styles.more}>
                    Read full bio<span className="visually-hidden"> of {person.name}</span>
                  </Link>
                ) : (
                  <p className={styles.soon}>Bio coming soon.</p>
                )}
                <ul className={`${styles.divided} ${styles.links}`}>
                  <li>
                    <a href={person.portfolio} target="_blank" rel="noopener noreferrer">
                      Portfolio<span className="visually-hidden"> of {person.name} (opens in a new tab)</span>
                      <ExternalArrow />
                    </a>
                  </li>
                  <li>
                    <a href={`mailto:${person.email}`}>
                      Email<span className="visually-hidden"> {person.name}</span>
                    </a>
                  </li>
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className={styles.join}>
        <p>Renting or letting in Lagos or Abuja? Create an account and get checked.</p>
        <div className={styles.actions}>
          <Link to="/signup" className={`${button.button} ${styles.light}`}>
            Create an account
          </Link>
          <Link to="/login" className={`${button.button} ${styles.ghost}`}>
            Sign in
          </Link>
        </div>
      </div>
    </Sheet>
  );
}
