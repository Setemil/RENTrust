import "dotenv/config";

// Every setting the server reads from the environment, in one place. See .env.example.

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

export const env = {
  port: Number(process.env.PORT) || 5050,
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "1d",
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  // The staff site (admin), a separate web app on its own address.
  adminUrl: process.env.ADMIN_URL || "http://localhost:5174",
  // Test mode shows email and phone codes and password-reset links on screen, because email and
  // SMS aren't connected yet. It is on locally. Hosts such as Railway set NODE_ENV=production
  // for you, which turns it off, so a hosted beta sets TEST_MODE=true to keep it on. Turn it off
  // before real people sign up: anyone could then confirm any email or phone.
  testMode: process.env.TEST_MODE ? process.env.TEST_MODE === "true" : process.env.NODE_ENV !== "production",
  // How many proxies (load balancer, CDN) sit in front of the API. Rate limits and audit rows
  // need the visitor's real IP, which only comes through when this matches the host. 0 locally.
  trustProxy: Number(process.env.TRUST_PROXY) || 0,
  // Email through Resend. Both are needed: EMAIL_FROM must be on a domain verified in Resend,
  // e.g. "RENTrust <mail@rentrust.ng>". Without them, email is simulated.
  resendApiKey: process.env.RESEND_API_KEY || "",
  emailFrom: process.env.EMAIL_FROM || "",
  // Where replies go. The sending address has no inbox, so point this at one people read.
  emailReplyTo: process.env.EMAIL_REPLY_TO || "",
  // Phone codes through Termii (termii.com). The base URL is shown on your Termii dashboard.
  // SMS needs a sender ID Termii has approved; WhatsApp needs a WhatsApp device and an approved
  // authentication template (both IDs are on the dashboard). Either route can be on alone.
  termii: {
    apiKey: process.env.TERMII_API_KEY || "",
    baseUrl: (process.env.TERMII_BASE_URL || "https://v4.api.termii.com").replace(/\/+$/, ""),
    senderId: process.env.TERMII_SENDER_ID || "",
    whatsappDeviceId: process.env.TERMII_WHATSAPP_DEVICE_ID || "",
    whatsappTemplateId: process.env.TERMII_WHATSAPP_TEMPLATE_ID || "",
  },
  // Identity and business checks through Dojah (dojah.io): NIN with a selfie, and CAC lookups.
  // Keys are on the Dojah dashboard under Developers > Configuration. Use the sandbox base URL
  // (https://sandbox.dojah.io) with sandbox keys until real checks are wanted.
  dojah: {
    appId: process.env.DOJAH_APP_ID || "",
    secretKey: process.env.DOJAH_SECRET_KEY || "",
    baseUrl: (process.env.DOJAH_BASE_URL || "https://api.dojah.io").replace(/\/+$/, ""),
  },
  // Listing photos and private documents on Cloudinary. Without these, uploads are switched off.
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
    apiKey: process.env.CLOUDINARY_API_KEY || "",
    apiSecret: process.env.CLOUDINARY_API_SECRET || "",
  },
  // Log lines as JSON (one object per line) for the host's log viewer, or as readable text
  // locally. Hosts such as Railway set NODE_ENV=production. LOG_FORMAT=json|text overrides it.
  jsonLogs: process.env.LOG_FORMAT ? process.env.LOG_FORMAT === "json" : process.env.NODE_ENV === "production",
};

// The email settings this server is missing, named in the log so the fix is obvious.
export const emailMissing = [!env.resendApiKey && "RESEND_API_KEY", !env.emailFrom && "EMAIL_FROM"].filter((name): name is string => Boolean(name));
export const emailConnected = emailMissing.length === 0;
// The settings each phone route is missing, named in the log so the fix is obvious.
const missing = (settings: Record<string, string>) => Object.entries(settings).filter(([, value]) => !value).map(([name]) => name);
export const smsMissing = missing({ TERMII_API_KEY: env.termii.apiKey, TERMII_SENDER_ID: env.termii.senderId });
export const whatsappMissing = missing({
  TERMII_API_KEY: env.termii.apiKey,
  TERMII_WHATSAPP_DEVICE_ID: env.termii.whatsappDeviceId,
  TERMII_WHATSAPP_TEMPLATE_ID: env.termii.whatsappTemplateId,
});
export const smsConnected = smsMissing.length === 0;
export const whatsappConnected = whatsappMissing.length === 0;
// Phone codes stay "coming soon" until at least one phone route works. Until then a confirmed
// phone isn't needed for the identity check.
export const phoneCodesEnabled = smsConnected || whatsappConnected;
export const dojahMissing = missing({ DOJAH_APP_ID: env.dojah.appId, DOJAH_SECRET_KEY: env.dojah.secretKey });
export const dojahConnected = dojahMissing.length === 0;
// Identity and business checks are paused ("coming soon") until IDENTITY_CHECKS=on. While paused,
// nobody is asked for a NIN or CAC number and no gate waits on one (see shared/identity.ts).
export const identityChecksEnabled = process.env.IDENTITY_CHECKS === "on";
export const photosConnected = Boolean(env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret);
