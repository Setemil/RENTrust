import type { VerificationStatus } from "../../generated/prisma/client";
import { checkNinWithSelfie, lookupCac, noRecord, type CompanyType } from "../../shared/dojah";
import { dojahConnected, env } from "../../shared/env";
import { HttpError, badRequest } from "../../shared/errors";
import { str } from "../../shared/input";
import type { UserWithRoles } from "../auth/users";

// The identity check (people: NIN plus a selfie) and the business check (organisations: CAC
// number), both through Dojah. Each reads the form, asks Dojah, and decides the outcome:
//
//   APPROVED  Dojah confirms everything, so the account is verified at once
//   PENDING   Dojah found the record but something needs a person's eye (admin review)
//   REJECTED  the selfie doesn't match the NIN photo; the person can try again
//
// Without Dojah keys, test mode (local development) falls back to admin review alone.

export const DOJAH = "Dojah";
const MANUAL = "RENTrust review (test)";

export type CheckOutcome = { status: VerificationStatus; provider: string; note: string | null; data: Record<string, unknown> };

// "Adaeze O'Neil-Bello" -> ["adaeze", "oneil", "bello"]: names compared without case or punctuation.
const nameWords = (name: string) => name.toLowerCase().replace(/[^a-z\s-]/g, "").split(/[\s-]+/).filter(Boolean);

// The account's first and last names both appear in the record, in any order.
function namesAgree(account: string[], record: string[]) {
  const words = new Set(record.flatMap(nameWords));
  return account.every((name) => nameWords(name).every((w) => words.has(w)));
}

// Business names drop "limited", "ltd", "plc" and punctuation before comparing.
const companyWords = (name: string) =>
  nameWords(name.replace(/&/g, " and ")).filter((w) => !["limited", "ltd", "plc", "nigeria", "nig"].includes(w)).join(" ");

function noProvider(): never {
  throw new HttpError(503, "Identity checks aren't switched on yet. Try again later.", "CHECKS_UNAVAILABLE");
}

function personForm(body: any) {
  const nin = str(body.nin, "NIN", { max: 20 }).replace(/\s/g, "");
  if (!/^\d{11}$/.test(nin)) throw badRequest("Your NIN is the 11-digit number on your NIN slip or ID card");
  const dateOfBirth = str(body.dateOfBirth, "Date of birth", { max: 10 });
  const age = (Date.now() - new Date(dateOfBirth).getTime()) / (365.25 * 864e5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || !(age >= 18 && age <= 120)) throw badRequest("You must be 18 or older");
  // A downsized photo from the browser is well under 1 MB of base64.
  const selfie = str(body.selfie, "Selfie", { max: 1_400_000 });
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(selfie)) throw badRequest("Take a selfie to go with your NIN");
  return { nin, dateOfBirth, selfie, masked: "•".repeat(7) + nin.slice(-4) };
}

export async function checkPerson(user: UserWithRoles, body: any): Promise<CheckOutcome> {
  const form = personForm(body);
  const data = { idType: "NIN", idNumber: form.masked, dateOfBirth: form.dateOfBirth };
  if (!dojahConnected) {
    if (!env.testMode) noProvider();
    return { status: "PENDING", provider: MANUAL, note: null, data };
  }
  const record = await checkNinWithSelfie({ nin: form.nin, selfie: form.selfie });
  if (!record) throw noRecord("NIN");

  const profile = user.profile as { firstName?: string; lastName?: string };
  const checks = {
    selfieMatch: record.selfieMatch,
    confidence: record.confidence,
    nameMatches: namesAgree([profile.firstName ?? "", profile.lastName ?? ""], [record.firstName, record.middleName, record.lastName]),
    dateOfBirthMatches: record.dateOfBirth === form.dateOfBirth,
  };
  if (!checks.selfieMatch) {
    const note = "Your selfie didn't match the photo on your NIN record. Take a new one facing the camera in good light, and try again.";
    return { status: "REJECTED", provider: DOJAH, note, data: { ...data, checks } };
  }
  if (checks.nameMatches && checks.dateOfBirthMatches) return { status: "APPROVED", provider: DOJAH, note: "Confirmed by Dojah", data: { ...data, checks } };
  // Usually a nickname, a married name or a typo. A person decides, with the record's details.
  const onRecord = { nameOnRecord: [record.firstName, record.middleName, record.lastName].filter(Boolean).join(" "), dateOfBirthOnRecord: record.dateOfBirth };
  return { status: "PENDING", provider: DOJAH, note: null, data: { ...data, checks, ...onRecord } };
}

// RC 1234567 is a company, BN a business name, IT an incorporated trustee.
const COMPANY_TYPES: Record<string, CompanyType> = { RC: "COMPANY", BN: "BUSINESS_NAME", IT: "INCORPORATED_TRUSTEES" };

function businessForm(body: any) {
  const rcNumber = str(body.rcNumber, "RC number", { max: 20 }).toUpperCase();
  const match = rcNumber.match(/^(RC|BN|IT)?\s?(\d{4,10})$/);
  if (!match) throw badRequest("Enter the CAC number, like RC 1234567");
  return {
    registeredName: str(body.registeredName, "Registered name", { max: 200 }),
    rcNumber,
    digits: match[2],
    companyType: COMPANY_TYPES[match[1] ?? "RC"],
    representativeName: str(body.representativeName, "Representative's name", { max: 120 }),
    representativeRole: str(body.representativeRole, "Representative's role", { max: 80 }),
  };
}

export async function checkBusiness(body: any): Promise<CheckOutcome> {
  const { digits, companyType, ...data } = businessForm(body);
  if (!dojahConnected) {
    if (!env.testMode) noProvider();
    return { status: "PENDING", provider: MANUAL, note: null, data };
  }
  const record = await lookupCac({ rcNumber: digits, companyType });
  if (!record) throw noRecord("CAC number");
  const checks = { nameMatches: companyWords(record.companyName) === companyWords(data.registeredName), cacStatus: record.status || null };
  // The representative can't be checked against CAC on the basic lookup, so a name match is the
  // bar for an automatic pass; anything else goes to a person with the registered name.
  if (checks.nameMatches) return { status: "APPROVED", provider: DOJAH, note: "Confirmed with the CAC register by Dojah", data: { ...data, checks } };
  return { status: "PENDING", provider: DOJAH, note: null, data: { ...data, checks, nameOnRecord: record.companyName } };
}
