import { and, eq, isNull, ne } from "drizzle-orm";
import { Db, connections, invoices, evidence, auditLog } from "@softrix/db";
import { decryptJson, encryptJson } from "@softrix/security";
import { googleConfigFromEnv } from "./client/config";
import { GoogleTokens, refreshGoogleTokens, googleTokenExpiresSoon } from "./client/oauth";
import { searchMessageIds, getMessage } from "./client/api";
import { parseGmailMessage } from "./parsers/email";

export interface GmailSearchResult {
  supplierId: string;
  invoicesSearched: number;
  emailsFound: number;
  newEvidence: number;
}

// Emails that are not evidence from the buyer: the supplier's own sent mail and drafts
// (e.g. a fix email they sent) and bounce messages, which quote that same sent email.
export const NOT_BUYER_EMAIL = "-from:me -in:drafts -from:mailer-daemon -from:postmaster";

// Gmail search for one invoice number. Bare numbers like "1037" match too much
// (phone numbers, prices), so we look for them next to the word "invoice".
export function buildInvoiceQuery(invoiceNumber: string): string {
  const num = invoiceNumber.replace(/"/g, "");
  const hasLetters = /[a-z]/i.test(num);
  const phrases = hasLetters
    ? [`"${num}"`]
    : [`"invoice ${num}"`, `"invoice #${num}"`, `"invoice no ${num}"`, `"inv ${num}"`, `"inv-${num}"`];
  return `(${phrases.join(" OR ")}) newer_than:1y ${NOT_BUYER_EMAIL}`;
}

// Workflow step 2 (Investigate, Gmail half): find emails about each open invoice
// and save them as evidence.
export async function searchGmailForInvoices(db: Db, supplierId: string): Promise<GmailSearchResult> {
  const google = googleConfigFromEnv();

  const [conn] = await db
    .select()
    .from(connections)
    .where(and(eq(connections.supplierId, supplierId), eq(connections.provider, "GOOGLE")));
  if (!conn) throw new Error("Gmail is not connected yet");

  // 1. Working access token (refresh if about to expire).
  let tokens = decryptJson<GoogleTokens>(conn.encryptedCredentials);
  if (googleTokenExpiresSoon(tokens)) {
    try {
      tokens = await refreshGoogleTokens(google, tokens);
    } catch (err) {
      await db.update(connections).set({ status: "EXPIRED" }).where(eq(connections.id, conn.id));
      throw err;
    }
    await db
      .update(connections)
      .set({ encryptedCredentials: encryptJson(tokens), tokenExpiresAt: new Date(tokens.accessTokenExpiresAt) })
      .where(eq(connections.id, conn.id));
  }

  // 2. Every invoice that is still open.
  const open = await db
    .select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber })
    .from(invoices)
    .where(and(eq(invoices.supplierId, supplierId), ne(invoices.status, "RESOLVED"), isNull(invoices.archivedAt)));

  let emailsFound = 0;
  let newEvidence = 0;

  // 3. Search Gmail for each one and save what we find (each email only once per invoice).
  for (const inv of open) {
    const ids = await searchMessageIds(tokens, buildInvoiceQuery(inv.invoiceNumber));
    emailsFound += ids.length;

    for (const id of ids) {
      const email = parseGmailMessage(await getMessage(tokens, id));
      const inserted = await db
        .insert(evidence)
        .values({
          invoiceId: inv.id,
          source: "GMAIL",
          externalId: email.id,
          summary: `Email from ${email.from}: ${email.subject}`,
          excerpt: email.bodyText || email.snippet,
          occurredAt: email.sentAt,
        })
        .onConflictDoNothing()
        .returning({ id: evidence.id });
      newEvidence += inserted.length;
    }
  }

  // 4. Record what happened.
  await db.update(connections).set({ status: "ACTIVE", lastCheckedAt: new Date() }).where(eq(connections.id, conn.id));
  const result: GmailSearchResult = { supplierId, invoicesSearched: open.length, emailsFound, newEvidence };
  await db.insert(auditLog).values({ supplierId, actor: "SYSTEM", action: "GMAIL_SEARCH", details: { ...result } });
  return result;
}
