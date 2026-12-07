import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFix, type FixContext } from "../src/builders";

const ctx: FixContext = {
  invoiceNumber: "1022",
  amount: 1250,
  currency: "USD",
  dueDate: "2026-10-01",
  daysOverdue: 67,
  customerName: "Acme",
  customerEmail: "ap@acme.test",
  poNumber: "PO-77",
  supplierName: "Demo Supplier LLC",
  aribaInvoiceId: null,
  citedText: [],
  hasW9OnFile: false,
};

test("each cause gets the matching fix type", () => {
  assert.equal(buildFix("NOT_IN_ARIBA", ctx)?.type, "CREATE_ARIBA_INVOICE");
  assert.equal(buildFix("REJECTED_IN_ARIBA", ctx)?.type, "RESUBMIT_CORRECTED");
  assert.equal(buildFix("MISSING_DOCUMENT", ctx)?.type, "ATTACH_DOCUMENT");
  assert.equal(buildFix("PENDING_APPROVAL", ctx)?.type, "NUDGE_APPROVER");
  assert.equal(buildFix("APPROVED_NOT_PAID", ctx)?.type, "PAYMENT_REMINDER");
  assert.equal(buildFix("DISPUTED", ctx)?.type, "ANSWER_DISPUTE");
});

test("UNKNOWN gets no fix — a person decides", () => {
  assert.equal(buildFix("UNKNOWN", ctx), null);
});

test("every fix has steps and an email to the buyer", () => {
  for (const cause of ["NOT_IN_ARIBA", "REJECTED_IN_ARIBA", "MISSING_DOCUMENT", "PENDING_APPROVAL", "APPROVED_NOT_PAID", "DISPUTED"] as const) {
    const fix = buildFix(cause, ctx)!;
    assert.ok(fix.payload.steps.length > 0, cause);
    assert.equal(fix.payload.email?.to, "ap@acme.test", cause);
    assert.match(fix.payload.email!.subject, /1022/, cause);
    assert.match(fix.payload.email!.body, /Demo Supplier LLC/, cause);
  }
});

test("email shows the amount and does not repeat 'PO PO-'", () => {
  const body = buildFix("PENDING_APPROVAL", ctx)!.payload.email!.body;
  assert.match(body, /\$1,250\.00/);
  assert.doesNotMatch(body, /PO PO-/);
});

test("W-9 fix asks for the document when none is on file", () => {
  assert.ok(buildFix("MISSING_DOCUMENT", ctx)!.payload.needsFromSupplier);
  assert.equal(buildFix("MISSING_DOCUMENT", { ...ctx, hasW9OnFile: true })!.payload.needsFromSupplier, undefined);
});

test("missing PO number is asked for on a rejected invoice", () => {
  assert.ok(buildFix("REJECTED_IN_ARIBA", { ...ctx, poNumber: null })!.payload.needsFromSupplier);
});

test("dispute reply quotes the buyer's question and asks for the details", () => {
  const fix = buildFix("DISPUTED", { ...ctx, citedText: ["We have questions about the hours billed."] })!;
  assert.match(fix.payload.email!.body, /You asked: "We have questions about the hours billed\."/);
  assert.ok(fix.payload.needsFromSupplier);
});
