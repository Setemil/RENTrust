import { Link } from "react-router";
import { WAITLIST_ID, nav } from "../content";
import button from "./Button.module.css";
import Logo from "./Logo";
import styles from "./Header.module.css";

export default function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <a href="#top" className={styles.home} aria-label="RENTrust home">
          <Logo />
        </a>
        <nav aria-label="Main" className={styles.nav}>
          {nav.map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
        </nav>
        <div className={styles.actions}>
          <Link to="/login" className={`${button.button} ${button.outline} ${button.small}`}>
            Sign in
          </Link>
          <a href={`#${WAITLIST_ID}`} className={`${button.button} ${button.small}`}>
            <span>
              Join <span className={styles.the}>the </span>waitlist
            </span>
          </a>
        </div>
      </div>
    </header>
  );
}
