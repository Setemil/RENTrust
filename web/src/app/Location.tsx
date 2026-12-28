import { useState } from "react";
import button from "../components/Button.module.css";
import { shortDate } from "./format";
import type { OwnProperty } from "./types";
import { Schedule, Section, Status, uiStyles } from "./ui";
import { useAction, useApi } from "./useApi";
import styles from "./Location.module.css";

// The lister's side of a property's place on the map: pinning it with the phone's GPS while
// standing at it, and, once the listing is live, its code and QR code for a sign at the property.

export const ACCURATE_ENOUGH_M = 100;

export const mapLink = (lat: number, lng: number) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`;

// The browser's reasons, in words a lister can act on.
export function locationProblem(err: GeolocationPositionError) {
  if (err.code === err.PERMISSION_DENIED) return "Location access is blocked. Allow it for this site in your browser settings, then try again.";
  if (err.code === err.TIMEOUT) return "Your phone took too long to find you. Step outside, wait a moment and try again.";
  return "Your phone couldn't work out where you are. Switch on location services and try again.";
}

export function currentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }),
  );
}

export function PinLocation({ property, onChange }: { property: OwnProperty; onChange: () => void }) {
  const save = useAction();
  const [finding, setFinding] = useState(false);
  const [problem, setProblem] = useState("");
  const editable = property.listing.status === "DRAFT";
  const pinned = property.lat !== null && property.lng !== null;

  async function pin() {
    if (!("geolocation" in navigator)) return setProblem("This browser can't share your location. Open RENTrust on your phone at the property.");
    setProblem("");
    setFinding(true);
    try {
      const { coords } = await currentPosition();
      if (coords.accuracy > ACCURATE_ENOUGH_M) {
        setProblem(`Your phone only knows where you are to within ${Math.round(coords.accuracy)} m. Step outside, wait a moment and try again.`);
      } else if (await save.run(`/properties/${property.id}/location`, "PUT", { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy })) {
        onChange();
      }
    } catch (err) {
      setProblem(locationProblem(err as GeolocationPositionError));
    } finally {
      setFinding(false);
    }
  }

  const state = property.locationVerifiedAt ? "verified" : pinned ? "pending" : "open";
  return (
    <Section
      title="Location"
      meta={<Status state={state} size="sm">{property.locationVerifiedAt ? "Confirmed on site" : pinned ? "Pinned" : "Not pinned"}</Status>}
      id="location-title"
    >
      <div className={uiStyles.stack}>
        {pinned ? (
          <Schedule
            compact
            rows={[
              { label: "Pinned", value: `${shortDate(property.pinnedAt)}, to within ${property.pinAccuracyM} m` },
              { label: "Coordinates", value: <a href={mapLink(property.lat!, property.lng!)} target="_blank" rel="noopener noreferrer">{property.lat!.toFixed(5)}, {property.lng!.toFixed(5)}</a> },
              { label: "On-site check", value: property.locationVerifiedAt ? `Confirmed by an inspection officer, ${shortDate(property.locationVerifiedAt)}` : "Confirmed when an inspection officer checks in at the property" },
            ]}
          />
        ) : (
          <p className={uiStyles.small}>
            Stand at the property with your phone and pin it. RENTrust keeps the exact spot private; renters see only that it was pinned, and an inspection officer confirms it on their visit.
          </p>
        )}
        {(problem || save.error) && (
          <p className={styles.problem} role="alert">
            {problem || save.error}
          </p>
        )}
        {editable && (
          <div className={styles.row}>
            <button type="button" className={`${button.button} ${button.small} ${pinned ? button.outline : ""}`} onClick={pin} disabled={finding || save.pending}>
              {finding ? "Finding you…" : save.pending ? "Saving…" : pinned ? "Pin again from here" : "Pin location from here"}
            </button>
            <span className={`${uiStyles.small} ${uiStyles.muted}`}>Your phone must place you within {ACCURATE_ENOUGH_M} m.</span>
          </div>
        )}
      </div>
    </Section>
  );
}

type Qr = { code: string; url: string; svg: string; png: string };

// The code and QR code for a live listing, ready to print on a sign at the property.
export function PropertyQr({ property }: { property: OwnProperty }) {
  const live = property.listing.status === "LIVE";
  const { data, error } = useApi<Qr>(live ? `/properties/${property.id}/qr` : null);
  return (
    <Section title="Property code" meta={property.code} id="qr-title">
      {!live ? (
        <p className={uiStyles.small}>
          <strong>{property.code}</strong> is this property's code. Its QR code is ready once the listing is live, for a sign or sticker at the property.
        </p>
      ) : error ? (
        <p className={styles.problem}>{error.message}</p>
      ) : !data ? (
        <div className={styles.qrFrame} aria-busy="true" />
      ) : (
        <div className={styles.qr}>
          {/* The SVG comes from our own server's QR encoder. */}
          <div className={styles.qrFrame} role="img" aria-label={`QR code for ${data.code}`} dangerouslySetInnerHTML={{ __html: data.svg }} />
          <div className={uiStyles.stack}>
            <p className={styles.code}>{data.code}</p>
            <p className={uiStyles.small}>Scanning it opens this listing in RENTrust. Renters who aren't signed in are asked to sign in first.</p>
            <a href={data.png} download={`${data.code}.png`} className={`${button.button} ${button.small}`}>
              Download for printing
            </a>
          </div>
        </div>
      )}
    </Section>
  );
}
