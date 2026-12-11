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

test("rejected for amount over the PO: steps are about the amount, not a missing PO number", () => {
  const fix = buildFix("REJECTED_IN_ARIBA", {
    ...ctx,
    poNumber: null,
    citedText: ["Rejected: the invoice amount is higher than purchase order PO-5520 allows."],
  })!;
  const steps = fix.payload.steps.join(" | ");
  assert.match(steps, /higher than the PO allows/);
  assert.match(steps, /PO-5520/);
  assert.doesNotMatch(steps, /Add the correct PO number/);
  assert.match(fix.payload.needsFromSupplier ?? "", /approved amount on PO-5520/);
  assert.match(fix.payload.email!.body, /corrected the amount so it matches PO-5520/);
});

test("rejected for a missing PO number still asks for the PO number", () => {
  const fix = buildFix("REJECTED_IN_ARIBA", {
    ...ctx,
    poNumber: null,
    citedText: ["Rejected by buyer because the PO number is missing on the invoice."],
  })!;
  assert.match(fix.payload.steps.join(" | "), /Add the correct PO number/);
  assert.equal(fix.payload.needsFromSupplier, "The correct PO number for this invoice");
});

test("quantity dispute asks for the delivery note, not timesheets", () => {
  const fix = buildFix("DISPUTED", {
    ...ctx,
    citedText: ["Buyer disputes the quantity: the delivery note shows 32 units, but this invoice bills 40 units."],
  })!;
  const steps = fix.payload.steps.join(" | ");
  assert.match(steps, /delivery note/);
  assert.match(steps, /credit note/);
  assert.doesNotMatch(steps, /timesheet|hours/i);
  assert.equal(fix.payload.needsFromSupplier, "The signed delivery note or proof of delivery");
  assert.match(fix.payload.email!.body, /signed delivery note/);
});

test("hours dispute asks for timesheets", () => {
  const fix = buildFix("DISPUTED", { ...ctx, citedText: ["Buyer disputes the hours billed: our timesheet does not match."] })!;
  assert.match(fix.payload.steps.join(" | "), /timesheets/);
  assert.equal(fix.payload.needsFromSupplier, "The timesheets for the hours billed");
});
