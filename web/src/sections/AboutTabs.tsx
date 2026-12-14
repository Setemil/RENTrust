import { useState, type CSSProperties, type KeyboardEvent } from "react";
import { about } from "../content";
import styles from "./AboutTabs.module.css";

// About RENTrust in four tabs, so the landing page stays short and each part is revealed on
// click. The chosen panel swipes in from the side the visitor moved towards and its rows drop
// into place; each service drops open on its own. The motion is CSS, in AboutTabs.module.css.

// Each row's place in its list, for the staggered drop.
const row = (i: number) => ({ "--i": i }) as CSSProperties;

function Services() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <ol className={styles.services}>
      {about.services.map((service, i) => {
        const isOpen = open === i;
        return (
          <li key={service.title} style={row(i)}>
            <h3>
              <button type="button" aria-expanded={isOpen} aria-controls={`service-${i}`} onClick={() => setOpen(isOpen ? null : i)}>
                <span className={styles.number}>{String(i + 1).padStart(2, "0")}</span>
                {service.title}
                <span className={styles.toggle} aria-hidden="true" />
              </button>
            </h3>
            <div id={`service-${i}`} className={styles.detail} data-open={isOpen}>
              <div>
                <p>{service.body}</p>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const tabs = [
  { id: "mission", label: "Our mission", panel: <p className={styles.statement}>{about.mission}</p> },
  { id: "vision", label: "Our vision", panel: <p className={styles.statement}>{about.vision}</p> },
  { id: "services", label: "What we do", panel: <Services /> },
  {
    id: "commitments",
    label: "Our commitments",
    panel: (
      <>
        <p className={styles.lead}>{about.commitments.lead}</p>
        <ul className={styles.commitments}>
          {about.commitments.items.map((item, i) => (
            <li key={item} style={row(i)}>
              {item}
            </li>
          ))}
        </ul>
      </>
    ),
  },
];

export default function AboutTabs() {
  const [active, setActive] = useState(0);
  // The side the new panel comes in from. Null until the first click, so nothing moves on load.
  const [from, setFrom] = useState<"left" | "right" | null>(null);

  function select(index: number) {
    if (index === active) return;
    setFrom(index > active ? "right" : "left");
    setActive(index);
  }

  // Arrow keys move between tabs, as keyboard and screen-reader users expect of a tab list.
  function onKeyDown(event: KeyboardEvent) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = (active + step + tabs.length) % tabs.length;
    select(next);
    document.getElementById(`about-tab-${tabs[next].id}`)?.focus();
  }

  return (
    <div className={styles.about}>
      <div role="tablist" aria-label="About RENTrust" className={styles.tabs} onKeyDown={onKeyDown}>
        {tabs.map((tab, i) => (
          <button
            key={tab.id}
            id={`about-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={i === active}
            aria-controls={`about-panel-${tab.id}`}
            tabIndex={i === active ? 0 : -1}
            className={styles.tab}
            onClick={() => select(i)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className={styles.panels}>
        {tabs.map((tab, i) => (
          <div
            key={tab.id}
            id={`about-panel-${tab.id}`}
            role="tabpanel"
            aria-labelledby={`about-tab-${tab.id}`}
            tabIndex={0}
            hidden={i !== active}
            data-from={i === active && from ? from : undefined}
            className={styles.panel}
          >
            {tab.panel}
          </div>
        ))}
      </div>
    </div>
  );
}
