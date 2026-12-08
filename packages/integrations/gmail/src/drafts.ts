import { and, eq } from "drizzle-orm";
import { Db, connections } from "@softrix/db";
import { decryptJson, encryptJson } from "@softrix/security";
import { googleConfigFromEnv } from "./client/config";
import { GoogleTokens, canComposeDrafts, googleTokenExpiresSoon, refreshGoogleTokens } from "./client/oauth";

export interface DraftEmail {
  to: string | null;
  subject: string;
  body: string;
}

// Something the supplier has to do in Gmail or on the Connections page (not a server failure).
// `status` is the HTTP status the API should answer with.
export class GmailDraftError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
    this.name = "GmailDraftError";
  }
}

const RECONNECT = "Gmail needs permission to save drafts. Go to Connections and connect Gmail again.";

// A header value can't contain line breaks (they would let text add extra headers).
function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

// Non-English characters in the subject are written the way email headers allow (RFC 2047).
function encodeHeader(value: string): string {
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

// The email in the plain-text format Gmail expects, base64url encoded.
export function buildRawEmail(email: DraftEmail): string {
  const body = Buffer.from(email.body.replace(/\r?\n/g, "\r\n"), "utf8")
    .toString("base64")
    .replace(/.{1,76}/g, "$&\r\n");
  const headers = [
    ...(email.to ? [`To: ${oneLine(email.to)}`] : []),
    `Subject: ${encodeHeader(oneLine(email.subject))}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ];
  return Buffer.from(`${headers.join("\r\n")}\r\n\r\n${body}`, "utf8").toString("base64url");
}

// The supplier's Gmail tokens, refreshed if they are about to expire.
async function workingTokens(db: Db, supplierId: string): Promise<GoogleTokens> {
  const [conn] = await db
    .select()
    .from(connections)
    .where(and(eq(connections.supplierId, supplierId), eq(connections.provider, "GOOGLE")));
  if (!conn || conn.status === "REVOKED") throw new GmailDraftError("Connect Gmail first on the Connections page.");

  let tokens = decryptJson<GoogleTokens>(conn.encryptedCredentials);
  if (!canComposeDrafts(tokens)) throw new GmailDraftError(RECONNECT);
  if (googleTokenExpiresSoon(tokens)) {
    try {
      tokens = await refreshGoogleTokens(googleConfigFromEnv(), tokens);
    } catch {
      await db.update(connections).set({ status: "EXPIRED" }).where(eq(connections.id, conn.id));
      throw new GmailDraftError("Gmail access has expired. Go to Connections and connect Gmail again.");
    }
    await db
      .update(connections)
      .set({ encryptedCredentials: encryptJson(tokens), tokenExpiresAt: new Date(tokens.accessTokenExpiresAt) })
      .where(eq(connections.id, conn.id));
  }
  return tokens;
}

export interface CreatedDraft {
  draftId: string;
  gmailAccount: string;
}

// Saves the email in the supplier's Gmail Drafts folder. It is never sent from here:
// the supplier opens it in Gmail, checks it, attaches files and presses Send.
export async function createGmailDraft(db: Db, supplierId: string, email: DraftEmail): Promise<CreatedDraft> {
  const tokens = await workingTokens(db, supplierId);
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/drafts", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokens.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { raw: buildRawEmail(email) } }),
  });
  if (res.status === 401) throw new GmailDraftError("Gmail access has expired. Go to Connections and connect Gmail again.");
  if (res.status === 403) throw new GmailDraftError(RECONNECT);
  if (!res.ok) throw new Error(`Gmail could not save the draft (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as { id: string };
  return { draftId: data.id, gmailAccount: tokens.email };
}
