import { test } from "node:test";
import assert from "node:assert/strict";
import { diagnoseWithRules, type RuleEvidence } from "../src/rules";

let n = 0;
function email(body: string, daysAgo = 1, subject = "Re: invoice"): RuleEvidence {
  n++;
  return {
    id: `e${n}`,
    summary: `Email from ap@buyer.test: ${subject}`,
    excerpt: body,
    occurredAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000),
  };
}

test("no evidence → UNKNOWN with zero confidence", () => {
  const r = diagnoseWithRules([]);
  assert.equal(r.cause, "UNKNOWN");
  assert.equal(r.confidence, 0);
  assert.deepEqual(r.citedText, []);
});

test("rejection with a PO problem → REJECTED_IN_ARIBA", () => {
  const r = diagnoseWithRules([email("Invoice 1024 has been rejected in Ariba because the PO number is missing.")]);
  assert.equal(r.cause, "REJECTED_IN_ARIBA");
  assert.ok(r.confidence >= 0.9);
  assert.match(r.citedText[0], /rejected/i);
});

test("W-9 request → MISSING_DOCUMENT, even if the email also says rejected", () => {
  const r = diagnoseWithRules([email("We rejected invoice 1021 until we receive your updated W-9 form.")]);
  assert.equal(r.cause, "MISSING_DOCUMENT");
});

test("pending approval → PENDING_APPROVAL", () => {
  const r = diagnoseWithRules([email("Invoice 1022 is currently pending approval with our finance manager.")]);
  assert.equal(r.cause, "PENDING_APPROVAL");
});

test("approved with payment run → APPROVED_NOT_PAID", () => {
  const r = diagnoseWithRules([email("Invoice 1030 was approved and will go out in the next payment run.")]);
  assert.equal(r.cause, "APPROVED_NOT_PAID");
});

test("'pending approval' is not mistaken for approved", () => {
  const r = diagnoseWithRules([email("Payment will be made once the invoice is no longer pending approval.")]);
  assert.equal(r.cause, "PENDING_APPROVAL");
});

test("no record of the invoice → NOT_IN_ARIBA", () => {
  const r = diagnoseWithRules([email("We have no record of invoice 1031 in our system.")]);
  assert.equal(r.cause, "NOT_IN_ARIBA");
});

test("a plain cover email says nothing → UNKNOWN", () => {
  const r = diagnoseWithRules([email("Please find attached invoice 1032. Thanks!")]);
  assert.equal(r.cause, "UNKNOWN");
});

test("the newest email wins (rejected earlier, approved later)", () => {
  const r = diagnoseWithRules([
    email("Invoice 1040 rejected, wrong amount.", 10),
    email("Corrected invoice 1040 approved, payment scheduled net 30.", 2),
  ]);
  assert.equal(r.cause, "APPROVED_NOT_PAID");
});

test("emails that agree raise the confidence, capped at 0.95", () => {
  const one = diagnoseWithRules([email("Invoice 1022 is pending approval.")]);
  const three = diagnoseWithRules([
    email("Invoice 1022 is pending approval.", 3),
    email("Still awaiting approval on invoice 1022.", 2),
    email("Invoice 1022 is waiting for approval.", 1),
  ]);
  assert.ok(three.confidence > one.confidence);
  assert.ok(three.confidence <= 0.95);
  assert.equal(three.evidenceIds.length, 3);
});

test("quotes prefer the specific sentence over a short status line", () => {
  const r = diagnoseWithRules([
    {
      id: "a1",
      summary: "Ariba (demo data): status Rejected",
      excerpt: "Ariba status: Rejected.\nRejected by buyer because the PO number is missing on the invoice.",
      occurredAt: new Date(),
    },
  ]);
  assert.equal(r.citedText[0], "Rejected by buyer because the PO number is missing on the invoice.");
});

test("questions about the invoice → DISPUTED (the buyer clearly has it)", () => {
  const r = diagnoseWithRules([
    email("Before we can process invoice 1012, our finance team has a few questions about the hours billed. Can you send a breakdown?"),
  ]);
  assert.equal(r.cause, "DISPUTED");
  assert.match(r.citedText[0], /questions about the hours billed/);
});

test("a newer dispute email beats an older 'not found' status", () => {
  const r = diagnoseWithRules([
    { id: "a", summary: "Ariba (demo data): invoice 1012 not found", excerpt: "No record of invoice 1012 in the buyer's Ariba account.", occurredAt: new Date(Date.now() - 5 * 86400000) },
    email("We have a discrepancy on invoice 1012: the hours don't match our records.", 1),
  ]);
  assert.equal(r.cause, "DISPUTED");
});

test("'disputed' is no longer read as a plain rejection", () => {
  assert.equal(diagnoseWithRules([email("The buyer disputed the amount on invoice 1060.")]).cause, "DISPUTED");
});
