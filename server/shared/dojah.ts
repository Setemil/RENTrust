import { env } from "./env";
import { HttpError, badRequest } from "./errors";
import { log } from "./log";

// Identity and business checks through Dojah (docs.dojah.io), without an SDK:
//
//   const person = await checkNinWithSelfie({ nin, selfie });   // NIN record + selfie match
//   const company = await lookupCac({ rcNumber, companyType });  // CAC register entry
//
// Each returns null when Dojah has no record for that number. Anything else that goes wrong
// (Dojah down, out of credit, our keys wrong) becomes a 503 the person can retry, and the real
// reason goes to the server log. Only call these once `dojahConnected` (env.ts) is true.

export type CompanyType = "COMPANY" | "BUSINESS_NAME" | "INCORPORATED_TRUSTEES";

const BUSY = "We can't run identity checks right now. Try again in a few minutes.";

// Dojah's statuses for "this number has no record" or "that isn't a valid number".
const NOT_FOUND = [400, 404];

async function call(path: string, init: { method: "GET" | "POST"; query?: Record<string, string>; body?: unknown }) {
  const url = new URL(`${env.dojah.baseUrl}${path}`);
  for (const [key, value] of Object.entries(init.query ?? {})) url.searchParams.set(key, value);
  const res = await fetch(url, {
    method: init.method,
    // The secret key goes in raw: Dojah answers 401 to "Bearer …".
    headers: { AppId: env.dojah.appId, Authorization: env.dojah.secretKey, "Content-Type": "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20_000),
  }).catch((err: Error) => {
    log.error("Dojah unreachable", { path, reason: err.message });
    throw new HttpError(503, BUSY, "CHECKS_UNAVAILABLE");
  });
  const reply = (await res.json().catch(() => ({}))) as { entity?: Record<string, any>; error?: string };
  if (NOT_FOUND.includes(res.status)) {
    log.info("Dojah found no record", { path, status: res.status, reason: reply.error });
    return null;
  }
  if (!res.ok || !reply.entity) {
    // 401 means our keys are wrong, 402 that the Dojah wallet is empty: someone should look.
    log.error("Dojah check failed", { path, status: res.status, reason: reply.error });
    throw new HttpError(503, BUSY, "CHECKS_UNAVAILABLE");
  }
  return reply.entity;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// Dojah writes dates of birth several ways ("1982-01-01", "10-06-1983", "15-Apr-1985").
// Returns YYYY-MM-DD, or null when the date can't be read.
export function isoDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const parts = raw.trim().split(/[-/ ]/);
  if (parts.length !== 3) return null;
  let [a, b, c] = parts;
  const month = MONTHS.indexOf(b.slice(0, 3).toLowerCase());
  if (month >= 0) b = String(month + 1);
  const [year, mm, dd] = a.length === 4 ? [a, b, c] : [c, b, a];
  if (!/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(mm) || !/^\d{1,2}$/.test(dd)) return null;
  return `${year}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

// The NIN record plus whether the selfie matches the NIN photo. The selfie is sent once and
// never stored.
export async function checkNinWithSelfie({ nin, selfie }: { nin: string; selfie: string }) {
  const entity = await call("/api/v1/kyc/nin/verify", {
    method: "POST",
    body: { nin, selfie_image: selfie.replace(/^data:image\/\w+;base64,/, "") },
  });
  if (!entity) return null;
  // The field names differ between Dojah's NIN endpoints, so accept either spelling.
  const match = entity.selfie_verification ?? {};
  return {
    firstName: String(entity.first_name ?? entity.firstname ?? ""),
    middleName: String(entity.middle_name ?? entity.middlename ?? ""),
    lastName: String(entity.last_name ?? entity.surname ?? entity.lastname ?? ""),
    dateOfBirth: isoDate(entity.date_of_birth ?? entity.birthdate),
    selfieMatch: match.match === true,
    confidence: typeof match.confidence_value === "number" ? match.confidence_value : null,
  };
}

export async function lookupCac({ rcNumber, companyType }: { rcNumber: string; companyType: CompanyType }) {
  const entity = await call("/api/v1/kyc/cac/basic", {
    method: "GET",
    query: { rc_number: rcNumber, company_type: companyType },
  });
  if (!entity) return null;
  return { companyName: String(entity.company_name ?? ""), status: String(entity.status ?? "") };
}

// Thrown when the person typed a number Dojah has no record of.
export const noRecord = (what: string) => badRequest(`We couldn't find that ${what}. Check it and try again.`, "NO_RECORD");
