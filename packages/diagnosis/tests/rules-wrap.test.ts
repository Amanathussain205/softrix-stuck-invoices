import { test } from "node:test";
import assert from "node:assert/strict";
import { diagnoseWithRules } from "../src/rules";

test("a sentence wrapped over two lines is quoted in full", () => {
  const r = diagnoseWithRules([
    {
      id: "e1",
      summary: "Email: Question about invoice 1012",
      excerpt: "Hi, before we can process invoice 1012, our finance team has a few\nquestions about the hours billed. Can you send a breakdown?",
      occurredAt: new Date(),
    },
  ]);
  assert.equal(r.cause, "DISPUTED");
  assert.equal(r.citedText[0], "Hi, before we can process invoice 1012, our finance team has a few questions about the hours billed.");
});

test("Ariba status lines on separate lines stay separate sentences", () => {
  const r = diagnoseWithRules([
    { id: "a", summary: "Ariba: status Rejected", excerpt: "Ariba status: Rejected.\nRejected by buyer because the PO number is missing on the invoice.", occurredAt: new Date() },
  ]);
  assert.equal(r.citedText[0], "Rejected by buyer because the PO number is missing on the invoice.");
});
