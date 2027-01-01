import { BUSINESS_ADDRESS, CONTACT_EMAIL, CONTACT_PHONE } from "../content";
import Logo from "./Logo";
import styles from "./Footer.module.css";

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <Logo tagline />
        <div className={styles.contact}>
          <a href={`tel:${CONTACT_PHONE.replaceAll(" ", "")}`}>{CONTACT_PHONE}</a>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </div>
        <div className={styles.legal}>
          <p>© {new Date().getFullYear()} RENTrust Tech Ltd</p>
          <address>{BUSINESS_ADDRESS}</address>
        </div>
      </div>
    </footer>
  );
}
