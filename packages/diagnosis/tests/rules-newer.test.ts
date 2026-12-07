import { test } from "node:test";
import assert from "node:assert/strict";
import { diagnoseWithRules } from "../src/rules";

const day = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

test("a newer unclear email lowers the rules' confidence below the threshold", () => {
  const r = diagnoseWithRules([
    { id: "a", summary: "Ariba: status Approved", excerpt: "Invoice approved and scheduled for the next payment run.", occurredAt: day(5) },
    { id: "b", summary: "Email: invoice 1033", excerpt: "Thanks, we are looking into it and will get back to you.", occurredAt: day(1) },
  ]);
  assert.equal(r.cause, "APPROVED_NOT_PAID");
  assert.ok(r.confidence < 0.75, `confidence was ${r.confidence}`);
});

test("an older unclear email does not lower confidence", () => {
  const r = diagnoseWithRules([
    { id: "a", summary: "Email: invoice 1033", excerpt: "Please find the invoice attached.", occurredAt: day(9) },
    { id: "b", summary: "Ariba: status Approved", excerpt: "Invoice approved and scheduled for the next payment run.", occurredAt: day(2) },
  ]);
  assert.equal(r.confidence, 0.85);
});
