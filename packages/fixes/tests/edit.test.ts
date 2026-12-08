import { test } from "node:test";
import assert from "node:assert/strict";
import { validateFixEdit, FixActionError } from "../src/actions";

const good = {
  summary: "  Send a reminder to Acme  ",
  steps: ["Send the email", "  ", "Note the reply  "],
  email: { to: " ap@acme.test ", subject: "Reminder", body: "Hello\n\nPlease pay." },
};

test("trims text and drops empty steps", () => {
  const edit = validateFixEdit(good, true);
  assert.equal(edit.summary, "Send a reminder to Acme");
  assert.deepEqual(edit.steps, ["Send the email", "Note the reply"]);
  assert.deepEqual(edit.email, { to: "ap@acme.test", subject: "Reminder", body: "Hello\n\nPlease pay." });
});

test("an empty To becomes null", () => {
  const edit = validateFixEdit({ ...good, email: { ...good.email, to: "" } }, true);
  assert.equal(edit.email?.to, null);
});

test("ignores the email when the fix has none", () => {
  assert.equal(validateFixEdit(good, false).email, null);
});

test("rejects bad input with a 400 error", () => {
  const cases: unknown[] = [
    { ...good, summary: " " },
    { ...good, steps: [" ", ""] },
    { ...good, steps: "not a list" },
    { ...good, email: { ...good.email, to: "not-an-email" } },
    { ...good, email: { ...good.email, subject: "" } },
    { ...good, email: { ...good.email, body: "  " } },
    null,
  ];
  for (const input of cases) {
    assert.throws(
      () => validateFixEdit(input, true),
      (err: unknown) => err instanceof FixActionError && err.status === 400,
    );
  }
});
