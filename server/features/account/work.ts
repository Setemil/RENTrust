import { randomInt } from "node:crypto";
import type { Request, Response } from "express";
import type { FilePurpose } from "../../generated/prisma/client";
import { audit } from "../../shared/audit";
import { prisma } from "../../shared/db";
import { emailConnected, env } from "../../shared/env";
import { sendEmail } from "../../shared/email";
import { badRequest, conflict } from "../../shared/errors";
import { idParam, int, oneOf, str } from "../../shared/input";
import { log } from "../../shared/log";
import { privateFiles, privateUpload, removePrivateFile, savePrivateFile } from "../../shared/privateFiles";
import { toast } from "../../shared/toast";
import { OTP_MAX_ATTEMPTS, OTP_MINUTES, hashCode } from "./handlers";

// What a renter tells RENTrust about themselves for the introduction landlords receive, and what
// RENTrust checks about it. An employee confirms their workplace email with a code; a
// self-employed renter uploads their business certificate and status report. All of it is needed
// before showing interest (see `workMissing`). A retired renter gives no work details. It lives
// in user.profile (`work` plus the personal fields), so there is no table of its own.

export type WorkStatus = "EMPLOYED" | "SELF_EMPLOYED" | "RETIRED";
export type Work = {
  status?: WorkStatus;
  // The job title, such as "accountant". Optional.
  occupation?: string;
  // The employer, or the business name for a self-employed renter.
  employer?: string;
  branch?: string;
  address?: string;
  email?: string;
  emailVerified?: boolean;
  // The work email is on a free provider such as Gmail. Staff see this; landlords don't.
  emailFree?: boolean;
};
export type Personal = {
  firstName?: string;
  lastName?: string;
  gender?: "MALE" | "FEMALE";
  maritalStatus?: "SINGLE" | "MARRIED";
  // How many people will live in the property, the renter included. Checked against the
  // landlord's maximum, if they set one.
  householdSize?: number;
};
type Profile = { work?: Work } & Personal;

// Which uploaded file kind goes with which URL segment.
const DOCUMENTS: Record<string, FilePurpose> = { certificate: "BUSINESS_CERTIFICATE", "status-report": "STATUS_REPORT" };
const documentKind = (req: Request) => oneOf(req.params.kind, "kind", ["certificate", "status-report"] as const);

const FREE_EMAIL_DOMAINS = ["gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "outlook.com", "hotmail.com", "live.com", "icloud.com", "aol.com", "proton.me", "protonmail.com", "mail.com"];
const isFreeEmail = (email: string) => FREE_EMAIL_DOMAINS.includes(email.split("@")[1] ?? "");

const profileOf = (user: { profile: unknown }) => (user.profile ?? {}) as Profile;

// What is still needed before this renter can show interest. Empty means ready.
export async function workMissing(user: { id: string; profile: unknown }): Promise<string[]> {
  const { work = {}, ...me } = profileOf(user);
  const missing: string[] = [];
  if (!me.firstName) missing.push("first name");
  if (!me.lastName) missing.push("last name");
  if (!me.gender) missing.push("gender");
  if (!me.maritalStatus) missing.push("marital status");
  if (!me.householdSize) missing.push("how many people will live there");
  if (!work.status) return [...missing, "occupation (employed, self-employed or retired)"];
  if (work.status === "EMPLOYED") {
    if (!work.employer) missing.push("name of organisation");
    if (!work.address) missing.push("workplace address");
    if (!work.email) missing.push("work email");
    else if (!work.emailVerified) missing.push("a confirmed work email");
  }
  if (work.status === "SELF_EMPLOYED") {
    if (!work.employer) missing.push("business name");
    if (!work.address) missing.push("business address");
    const count = (purpose: FilePurpose) => prisma.privateFile.count({ where: { purpose, subjectId: user.id } });
    if (!(await count("BUSINESS_CERTIFICATE"))) missing.push("business certificate");
    if (!(await count("STATUS_REPORT"))) missing.push("status report");
  }
  return missing;
}

// The renter's own view: what they saved, their documents and what is still missing.
export async function getWork(req: Request, res: Response) {
  const user = req.user!;
  res.json({
    work: profileOf(user).work ?? {},
    householdSize: profileOf(user).householdSize ?? null,
    documents: {
      certificate: await privateFiles("BUSINESS_CERTIFICATE", user.id),
      statusReport: await privateFiles("STATUS_REPORT", user.id),
    },
    missing: await workMissing(user),
  });
}

// The work part of the form. A retired renter keeps only the status. A new work email has to be
// confirmed again.
function parseWork(body: any, before: Work): Work {
  const status = oneOf(body.status, "occupation", ["EMPLOYED", "SELF_EMPLOYED", "RETIRED"] as const);
  const work: Work = { status };
  if (status === "RETIRED") return work;
  const fields = status === "EMPLOYED" ? (["occupation", "employer", "branch", "address"] as const) : (["occupation", "employer", "address"] as const);
  const labels = { occupation: "Job title", employer: "Name", branch: "Branch or office", address: "Address" };
  for (const key of fields) {
    const value = str(body[key], labels[key], { max: key === "address" ? 200 : 80, optional: true });
    if (value) work[key] = value;
  }
  if (work.branch && !work.employer) throw badRequest("Add the organisation the branch belongs to");
  const email = status === "EMPLOYED" ? str(body.email, "Work email", { max: 120, optional: true }).toLowerCase() : "";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest("Enter a valid work email address");
  if (email) {
    work.email = email;
    work.emailFree = isFreeEmail(email);
    work.emailVerified = before.email === email && before.emailVerified === true;
  }
  return work;
}

function parsePersonal(body: any): Personal {
  return {
    firstName: str(body.firstName, "First name", { max: 60 }),
    lastName: str(body.lastName, "Last name", { max: 60 }),
    gender: oneOf(body.gender, "gender", ["MALE", "FEMALE"] as const),
    maritalStatus: oneOf(body.maritalStatus, "marital status", ["SINGLE", "MARRIED"] as const),
    householdSize: int(body.householdSize, "Number of people", { min: 1, max: 30 })!,
  };
}

export async function updateWork(req: Request, res: Response) {
  const user = req.user!;
  const before = profileOf(user);
  const work = parseWork(req.body ?? {}, before.work ?? {});
  const personal = parsePersonal(req.body ?? {});
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { profile: { ...(user.profile as object), ...personal, work } } });
    if (before.work?.email !== work.email) await tx.otpCode.updateMany({ where: { userId: user.id, channel: "WORK_EMAIL", consumedAt: null }, data: { consumedAt: new Date() } });
    await audit(tx, { actorId: user.id, action: "user.work_updated", entityType: "User", entityId: user.id, after: { status: work.status ?? null, fields: Object.keys(work), householdSize: personal.householdSize, emailFree: work.emailFree ?? null } });
  });
  res.json({ work, personal, toast: toast.success("Your details are saved") });
}

// Sends a code to the workplace email. Like the sign-up codes, it is shown on screen in test
// mode when email isn't connected.
export async function sendWorkEmailCode(req: Request, res: Response) {
  const user = req.user!;
  const work = profileOf(user).work ?? {};
  if (work.status !== "EMPLOYED" || !work.email) throw badRequest("Save your work email first");
  if (work.emailVerified) throw conflict("Your work email is already confirmed");
  if (!emailConnected && !env.testMode) throw conflict("We can't send email codes right now. Try again later.", "CODE_NOT_SENT");

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await prisma.otpCode.updateMany({ where: { userId: user.id, channel: "WORK_EMAIL", consumedAt: null }, data: { consumedAt: new Date() } });
  await prisma.otpCode.create({ data: { userId: user.id, channel: "WORK_EMAIL", codeHash: hashCode(code), expiresAt: new Date(Date.now() + OTP_MINUTES * 60_000) } });
  if (emailConnected) {
    await sendEmail({
      to: work.email,
      subject: `${code} is your RENTrust code`,
      heading: "Confirm your work email",
      lines: [`Enter this code in RENTrust to confirm that you work at ${work.employer ?? "this company"}. It expires in ${OTP_MINUTES} minutes.`],
      code,
    });
  } else {
    log.info("test work-email code shown on screen", { userId: user.id });
  }
  res.json({ sentTo: work.email, expiresInMinutes: OTP_MINUTES, ...(emailConnected ? {} : { testCode: code }) });
}

export async function verifyWorkEmailCode(req: Request, res: Response) {
  const user = req.user!;
  const work = profileOf(user).work ?? {};
  const code = str(req.body?.code, "code", { max: 10 }).replace(/\s/g, "");
  const otp = await prisma.otpCode.findFirst({ where: { userId: user.id, channel: "WORK_EMAIL", consumedAt: null }, orderBy: { createdAt: "desc" } });
  if (!otp || otp.expiresAt < new Date()) throw badRequest("That code has expired. Send a new one.");
  if (otp.attempts >= OTP_MAX_ATTEMPTS) throw badRequest("Too many wrong attempts. Send a new code.");
  if (otp.codeHash !== hashCode(code)) {
    await prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    throw badRequest("That code isn't right. Check it and try again.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
    await tx.user.update({ where: { id: user.id }, data: { profile: { ...(user.profile as object), work: { ...work, emailVerified: true } } } });
    await audit(tx, { actorId: user.id, action: "user.work_email_verified", entityType: "User", entityId: user.id, after: { emailFree: work.emailFree ?? null } });
  });
  res.json({ emailVerified: true, toast: toast.success("Work email confirmed") });
}

// Business documents for a self-employed renter: sign an upload, save it, remove one.
// The routes are /work/documents/:kind (certificate or status-report).
export function documentUpload(req: Request, res: Response) {
  res.json(privateUpload(DOCUMENTS[documentKind(req)], req.user!.id));
}

export async function addDocument(req: Request, res: Response) {
  const purpose = DOCUMENTS[documentKind(req)];
  await prisma.$transaction((tx) => savePrivateFile(tx, { purpose, subjectId: req.user!.id, uploadedById: req.user!.id, body: req.body }));
  res.json({ documents: await privateFiles(purpose, req.user!.id) });
}

export async function removeDocument(req: Request, res: Response) {
  const purpose = DOCUMENTS[documentKind(req)];
  await removePrivateFile({ purpose, subjectId: req.user!.id, fileId: idParam(req, "fileId"), actorId: req.user!.id });
  res.json({ documents: await privateFiles(purpose, req.user!.id) });
}
