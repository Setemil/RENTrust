import { Link } from "react-router";
import { landlords } from "../content";
import button from "../components/Button.module.css";
import Sheet, { type SheetInfo } from "../components/Sheet";
import styles from "./Landlords.module.css";

export default function Landlords({ sheet }: { sheet: SheetInfo }) {
  return (
    <Sheet id="landlords" sheet={sheet} title={landlords.title} intro={landlords.body}>
      <dl className={styles.schedule}>
        {landlords.items.map((item) => (
          <div key={item.title} className={styles.item}>
            <dt>{item.title}</dt>
            <dd>{item.body}</dd>
          </div>
        ))}
      </dl>
      <Link to="/signup?as=landlord" className={`${button.button} ${button.outline}`}>
        Sign up as a landlord
      </Link>
    </Sheet>
  );
}
