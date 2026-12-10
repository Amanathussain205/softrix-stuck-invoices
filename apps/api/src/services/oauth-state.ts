import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { sessionSecret } from "@softrix/security";
import { WEB_URL } from "../config/env";
import { currentSessionSupplierId } from "./session";

// "state" is a ticket handed out when a login starts and checked when the provider
// sends the user back, so nobody can fake a callback.
// It is signed instead of kept in memory: on Vercel the "connect" and "callback"
// requests can run on different servers, which share no memory.
// Ticket = issued-time . random . supplier . signature
const TTL_MS = 10 * 60 * 1000;
const secret = sessionSecret();
const used = new Set<string>(); // best effort: stops a ticket being used twice on the same server

function sign(data: string): string {
  return createHmac("sha256", `oauth-state:${secret}`).update(data).digest("base64url");
}

export function issueState(): string {
  const data = `${Date.now()}.${randomBytes(12).toString("hex")}.${currentSessionSupplierId() ?? "-"}`;
  return `${data}.${sign(data)}`;
}

export function consumeState(state: string): boolean {
  const cut = state.lastIndexOf(".");
  if (cut < 0) return false;
  const data = state.slice(0, cut);
  const given = Buffer.from(state.slice(cut + 1));
  const expected = Buffer.from(sign(data));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;

  const [issuedAt, , supplier] = data.split(".");
  if (!(Date.now() - Number(issuedAt) <= TTL_MS)) return false;
  // The ticket must come back to the same logged-in supplier who started the connection.
  if (supplier !== (currentSessionSupplierId() ?? "-")) return false;
  if (used.has(state)) return false;
  used.add(state);
  return true;
}

// Where to send the user after a login: the Connections page, with a result message.
export function connectionsPageUrl(provider: "quickbooks" | "gmail", result: "connected" | "error", message?: string) {
  const params = new URLSearchParams({ provider, result });
  if (message) params.set("message", message);
  return `${WEB_URL}/connections?${params.toString()}`;
}
