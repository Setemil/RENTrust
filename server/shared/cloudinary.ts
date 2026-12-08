import { createHash } from "node:crypto";
import { env } from "./env";
import { log } from "./log";

// Listing photos and private files on Cloudinary, without the SDK. The browser uploads straight to
// Cloudinary using a short-lived signature from us, so files never pass through this server:
//
//   1. uploadSignature(folder)   we sign what the browser may upload, and where
//   2. browser → Cloudinary      Cloudinary stores it and replies with public_id, version, signature
//   3. isGenuineUpload(reply)    we check that reply came from Cloudinary before saving it
//
// Signing rule (Cloudinary's): sort the params, join as a=1&b=2, append the API secret, SHA-1.
//
// Private files (property documents, inspection photos) are uploaded as "authenticated": they
// have no public address, and privateFileUrl() makes a download link that expires.

const FORMATS = "jpg,jpeg,png,webp";
export const PRIVATE_FORMATS = ["jpg", "jpeg", "png", "webp", "pdf"];
const PRIVATE_LINK_MINUTES = 15;

function sign(params: Record<string, string | number>) {
  const joined = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1").update(joined + env.cloudinary.apiSecret).digest("hex");
}

// What the browser posts to Cloudinary along with the file. Valid for about an hour.
export function uploadSignature(folder: string, { isPrivate = false } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const params: Record<string, string | number> = isPrivate
    ? { allowed_formats: PRIVATE_FORMATS.join(","), folder, timestamp: now, type: "authenticated" }
    : { allowed_formats: FORMATS, folder, timestamp: now };
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${env.cloudinary.cloudName}/image/upload`,
    fields: { ...params, api_key: env.cloudinary.apiKey, signature: sign(params) },
  };
}

// Cloudinary signs its upload reply with our secret, so a matching signature proves the upload is real.
export function isGenuineUpload({ publicId, version, signature }: { publicId: string; version: number; signature: string }) {
  return sign({ public_id: publicId, version }) === signature;
}

// Removes a photo or private file from Cloudinary. Best effort: a leftover file costs little, a
// stuck page costs more.
export async function destroyPhoto(publicId: string, { isPrivate = false } = {}) {
  const params: Record<string, string | number> = { public_id: publicId, timestamp: Math.floor(Date.now() / 1000), ...(isPrivate ? { type: "authenticated" } : {}) };
  const fields = Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)]));
  const body = new URLSearchParams({ ...fields, api_key: env.cloudinary.apiKey, signature: sign(params) });
  await fetch(`https://api.cloudinary.com/v1_1/${env.cloudinary.cloudName}/image/destroy`, {
    method: "POST",
    body,
    signal: AbortSignal.timeout(10_000),
  })
    .then((res) => res.ok || log.warn("photo not removed from Cloudinary", { publicId, status: res.status }))
    .catch((err) => log.warn("photo not removed from Cloudinary", { publicId, err }));
}

// Delivery URLs. f_auto/q_auto let Cloudinary pick the lightest format and quality per browser.
export function photoUrls(photo: { publicId: string; version: number }) {
  const base = `https://res.cloudinary.com/${env.cloudinary.cloudName}/image/upload`;
  const path = `v${photo.version}/${photo.publicId}`;
  return {
    url: `${base}/c_limit,w_1600,f_auto,q_auto/${path}`,
    thumb: `${base}/c_fill,g_auto,w_640,h_480,f_auto,q_auto/${path}`,
  };
}

// A download link for a private file that stops working after a few minutes.
export function privateFileUrl(file: { publicId: string; format: string }) {
  const now = Math.floor(Date.now() / 1000);
  const params = { expires_at: now + PRIVATE_LINK_MINUTES * 60, format: file.format, public_id: file.publicId, timestamp: now, type: "authenticated" };
  const query = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), api_key: env.cloudinary.apiKey, signature: sign(params) });
  return `https://api.cloudinary.com/v1_1/${env.cloudinary.cloudName}/image/download?${query}`;
}
