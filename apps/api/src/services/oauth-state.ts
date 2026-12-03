import { randomBytes } from "crypto";
import { WEB_URL } from "../config/env";

// "state" is a random ticket handed out when a login starts and checked when the
// provider sends the user back, so nobody can fake a callback.
// Kept in memory for now (fine for local dev; moves to Redis later).
const pending = new Map<string, number>();
const TTL_MS = 10 * 60 * 1000;

export function issueState(): string {
  const state = randomBytes(16).toString("hex");
  pending.set(state, Date.now());
  return state;
}

export function consumeState(state: string): boolean {
  const issuedAt = pending.get(state);
  pending.delete(state);
  return !!issuedAt && Date.now() - issuedAt <= TTL_MS;
}

// Where to send the user after a login: the Connections page, with a result message.
export function connectionsPageUrl(provider: "quickbooks" | "gmail", result: "connected" | "error", message?: string) {
  const params = new URLSearchParams({ provider, result });
  if (message) params.set("message", message);
  return `${WEB_URL}/connections?${params.toString()}`;
}
