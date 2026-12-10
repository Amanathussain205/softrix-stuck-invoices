import { test } from "node:test";
import assert from "node:assert/strict";
import { buildInvoiceQuery } from "../src/investigate";

test("searches for the invoice number next to the word invoice", () => {
  const q = buildInvoiceQuery("1042");
  assert.match(q, /"invoice 1042"/);
  assert.match(q, /"invoice #1042"/);
  assert.match(q, /newer_than:1y/);
});

test("skips the supplier's own sent mail, drafts and bounce messages", () => {
  const q = buildInvoiceQuery("1042");
  for (const part of ["-from:me", "-in:drafts", "-from:mailer-daemon", "-from:postmaster"]) {
    assert.ok(q.includes(part), `query should contain ${part}`);
  }
});
