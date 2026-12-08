// The two web apps' addresses, so each can link to the other. Set VITE_MAIN_URL and
// VITE_ADMIN_URL in each deployed build; the defaults are the local dev servers.
export const MAIN_URL = (import.meta.env.VITE_MAIN_URL ?? "http://localhost:5173").replace(/\/+$/, "");
export const ADMIN_URL = (import.meta.env.VITE_ADMIN_URL ?? "http://localhost:5174").replace(/\/+$/, "");

// Everywhere but production shows the "test site" strip. Set VITE_ENV=production in the
// production build only.
export const IS_TEST_SITE = import.meta.env.VITE_ENV !== "production";
