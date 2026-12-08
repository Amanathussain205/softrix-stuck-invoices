import { config } from "dotenv";

// .env lives at the repo root; npm runs this app from apps/api.
config({ path: "../../.env" });

export const PORT = Number(process.env.API_PORT ?? 4000);

// Where the dashboard runs; used to send the user back after connecting QuickBooks.
export const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000";

// Supplier used when login is turned off (AUTH_DISABLED=true, local testing only).
export const DEMO_SUPPLIER_EMAIL = process.env.DEMO_SUPPLIER_EMAIL ?? "demo@supplier.test";

// Login is on unless this is "true". Never turn it off on a deployed server.
export const AUTH_DISABLED = process.env.AUTH_DISABLED === "true";

// Send the login cookie over HTTPS only. Turn on when the site runs on https://.
export const COOKIE_SECURE = process.env.COOKIE_SECURE === "true" || process.env.NODE_ENV === "production";
