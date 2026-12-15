import { Router } from "express";
import { limit } from "../../shared/rateLimit";
import { acceptConsents, sendOtp, status, submitVerification, verifyOtp } from "./handlers";
import { addDocument, documentUpload, getWork, removeDocument, sendWorkEmailCode, updateWork, verifyWorkEmailCode } from "./work";

// /api/v1/account — the signed-in user's own checks.
const router = Router();

router.get("/status", status);
// Each code sent costs a WhatsApp or SMS message, so sending is capped per user.
router.post("/otp/send", limit({ minutes: 15, max: 5, by: "user" }), sendOtp);
router.post("/otp/verify", limit({ minutes: 15, max: 10, by: "user" }), verifyOtp);
router.post("/consents", acceptConsents);
// Work details: employment, workplace email code, and a self-employed renter's business documents.
router.get("/work", getWork);
router.put("/work", updateWork);
router.post("/work/email/send", limit({ minutes: 15, max: 5, by: "user" }), sendWorkEmailCode);
router.post("/work/email/verify", limit({ minutes: 15, max: 10, by: "user" }), verifyWorkEmailCode);
router.post("/work/documents/:kind/upload", documentUpload);
router.post("/work/documents/:kind", addDocument);
router.delete("/work/documents/:kind/:fileId", removeDocument);
// Each check is a paid Dojah lookup, so tries are capped per user.
router.post("/verification", limit({ minutes: 60, max: 10, by: "user" }), submitVerification);

export default router;
