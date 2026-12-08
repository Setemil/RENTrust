import { badRequest } from "./errors";

// Phone GPS readings: the lister's pin on a property and the officer's check-in at it.

// A reading less precise than this can't tell neighbouring plots apart.
export const MAX_ACCURACY_M = 100;
const NIGERIA = { lat: [4, 14], lng: [2.6, 14.7] };

// Reads { lat, lng, accuracy } as the browser's Geolocation API reported it.
export function readPosition(body: any) {
  const lat = Number(body?.lat), lng = Number(body?.lng), accuracy = Number(body?.accuracy);
  if (![lat, lng, accuracy].every(Number.isFinite)) throw badRequest("Send the location your phone reported");
  if (lat < NIGERIA.lat[0] || lat > NIGERIA.lat[1] || lng < NIGERIA.lng[0] || lng > NIGERIA.lng[1]) {
    throw badRequest("That location isn't in Nigeria. Try again while standing at the property.");
  }
  if (accuracy > MAX_ACCURACY_M) {
    throw badRequest(`Your phone only knows where you are to within ${Math.round(accuracy)} m. Step outside, switch on location services, wait a moment and try again.`, "PIN_INACCURATE");
  }
  return { lat, lng, accuracyM: Math.max(1, Math.round(accuracy)) };
}

// Distance in metres between two points (haversine; plenty accurate at street scale).
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}
