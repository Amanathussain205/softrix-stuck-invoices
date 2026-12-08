import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRawEmail } from "../src/drafts";
import { canComposeDrafts, GMAIL_COMPOSE_SCOPE, GMAIL_READONLY_SCOPE } from "../src/client/oauth";

const decode = (raw: string) => Buffer.from(raw, "base64url").toString("utf8");

test("builds a plain-text email with To, Subject and the body", () => {
  const mime = decode(buildRawEmail({ to: "ap@acme.test", subject: "Invoice 1022", body: "Hello\nPlease pay." }));
  assert.match(mime, /^To: ap@acme\.test\r\n/);
  assert.match(mime, /\r\nSubject: Invoice 1022\r\n/);
  const body = mime.split("\r\n\r\n")[1];
  assert.equal(Buffer.from(body.replace(/\r\n/g, ""), "base64").toString("utf8"), "Hello\r\nPlease pay.");
});

test("leaves out To when there is no address", () => {
  assert.doesNotMatch(decode(buildRawEmail({ to: null, subject: "x", body: "y" })), /^To:/m);
});

test("line breaks in To or Subject can't add extra headers", () => {
  const mime = decode(buildRawEmail({ to: "a@b.test\r\nBcc: evil@x.test", subject: "Hi\nBcc: evil@x.test", body: "y" }));
  assert.doesNotMatch(mime, /^Bcc:/m);
});

test("encodes non-English subjects", () => {
  const mime = decode(buildRawEmail({ to: null, subject: "Facture n° 1022", body: "y" }));
  assert.match(mime, /Subject: =\?UTF-8\?B\?.+\?=/);
});

test("knows whether a connection may save drafts", () => {
  const base = { accessToken: "a", refreshToken: "r", email: "x@y.test", accessTokenExpiresAt: "" };
  assert.equal(canComposeDrafts({ ...base, scopes: GMAIL_READONLY_SCOPE }), false);
  assert.equal(canComposeDrafts({ ...base, scopes: `${GMAIL_READONLY_SCOPE} ${GMAIL_COMPOSE_SCOPE}` }), true);
  assert.equal(canComposeDrafts(base), true); // older connection: unknown, so try and let Gmail answer
});
