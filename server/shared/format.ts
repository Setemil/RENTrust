// How a few things are shown everywhere: listing references and people's names.

export const listingRef = (ref: number) => `RT-${String(ref).padStart(4, "0")}`;

export function personName(user: { userType: string; profile: unknown; email: string }) {
  const profile = (user.profile ?? {}) as { firstName?: string; lastName?: string; orgName?: string };
  if (user.userType === "ORG" && profile.orgName) return profile.orgName;
  return [profile.firstName, profile.lastName].filter(Boolean).join(" ") || user.email;
}

// Phone numbers are stored one way, +234XXXXXXXXXX, so 0803…, 234803… and +234 803… are the same
// account. Numbers from other countries keep their own code (+ and 8–15 digits). Null if neither.
export function storedPhone(raw: string): string | null {
  const digits = raw.replace(/[\s\-().]/g, "");
  const local = digits.match(/^(?:\+?234|0)([789][01]\d{8})$/);
  if (local) return `+234${local[1]}`;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}
