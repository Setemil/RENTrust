import { identityChecksEnabled } from "./env";

// Whether a person's identity lets them through a gate (show interest, list, apply as an officer,
// see full addresses). While identity checks are paused everyone passes, and the introduction a
// landlord reads says the check isn't available yet. Showing "verified" still means kycStatus.
export const identityCleared = (user: { kycStatus: string }) => !identityChecksEnabled || user.kycStatus === "VERIFIED";
