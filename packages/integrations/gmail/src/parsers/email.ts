import { GmailMessage, GmailMessagePart } from "../client/api";

// A Gmail message turned into plain, readable fields.
export interface ParsedEmail {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  sentAt: Date | null;
  snippet: string;
  bodyText: string;
}

const MAX_BODY_CHARS = 4000;

function header(part: GmailMessagePart | undefined, name: string): string {
  return part?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function decodeBase64Url(data: string): string {
  return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

// Emails come as a tree of parts (plain text, HTML, attachments). Find the first part of a type.
function findPart(part: GmailMessagePart | undefined, mimeType: string): GmailMessagePart | undefined {
  if (!part) return undefined;
  if (part.mimeType === mimeType && part.body?.data) return part;
  for (const child of part.parts ?? []) {
    const found = findPart(child, mimeType);
    if (found) return found;
  }
  return undefined;
}

function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"');
}

// Drop the quoted earlier conversation ("On Mon, X wrote: > ...") to keep only the new message.
function stripQuotedReply(text: string): string {
  const lines = text.split(/\r?\n/);
  const cut = lines.findIndex((l) => /^On .+wrote:$/.test(l.trim()) || l.trim().startsWith(">"));
  return (cut > 0 ? lines.slice(0, cut) : lines).join("\n");
}

export function parseGmailMessage(msg: GmailMessage): ParsedEmail {
  const plain = findPart(msg.payload, "text/plain");
  const html = findPart(msg.payload, "text/html");
  let body = "";
  if (plain?.body?.data) body = decodeBase64Url(plain.body.data);
  else if (html?.body?.data) body = htmlToText(decodeBase64Url(html.body.data));

  body = stripQuotedReply(body).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

  return {
    id: msg.id,
    threadId: msg.threadId,
    subject: header(msg.payload, "Subject") || "(no subject)",
    from: header(msg.payload, "From"),
    sentAt: msg.internalDate ? new Date(Number(msg.internalDate)) : null,
    snippet: msg.snippet ?? "",
    bodyText: body.slice(0, MAX_BODY_CHARS),
  };
}
