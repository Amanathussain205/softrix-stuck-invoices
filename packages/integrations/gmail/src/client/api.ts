import { GoogleTokens } from "./oauth";

const BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

// The raw message shape from the Gmail API (only the parts we read).
export interface GmailMessagePart {
  mimeType?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number };
  parts?: GmailMessagePart[];
}

export interface GmailMessage {
  id: string;
  threadId: string;
  snippet?: string;
  internalDate?: string; // milliseconds since 1970, as a string
  payload?: GmailMessagePart;
}

export class GmailAuthError extends Error {}

async function gmailGet<T>(tokens: GoogleTokens, path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${tokens.accessToken}` } });
  if (res.status === 401) throw new GmailAuthError("Gmail rejected the access token; reconnect Gmail");
  if (!res.ok) throw new Error(`Gmail request failed (${res.status}): ${await res.text()}`);
  return (await res.json()) as T;
}

// Uses the same search syntax as the Gmail search box, e.g. "invoice 1037 newer_than:1y".
export async function searchMessageIds(tokens: GoogleTokens, query: string, maxResults = 10): Promise<string[]> {
  const params = new URLSearchParams({ q: query, maxResults: String(maxResults) });
  const data = await gmailGet<{ messages?: { id: string }[] }>(tokens, `/messages?${params.toString()}`);
  return (data.messages ?? []).map((m) => m.id);
}

export function getMessage(tokens: GoogleTokens, id: string): Promise<GmailMessage> {
  return gmailGet<GmailMessage>(tokens, `/messages/${id}?format=full`);
}
