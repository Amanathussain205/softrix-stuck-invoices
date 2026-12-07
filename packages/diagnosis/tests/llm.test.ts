import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMessages, checkAnswer } from "../src/llm/classify";
import { llmConfigFromEnv } from "../src/llm/client";
import type { RuleEvidence } from "../src/rules";

const items: RuleEvidence[] = [
  {
    id: "e1",
    summary: "Email from ap@buyer.test: Re: invoice 1050",
    excerpt: "Hi, our controller has questions about the hours billed on invoice 1050. We will get back to you.",
    occurredAt: new Date("2026-12-01"),
  },
];

test("a real quote is kept and linked to its evidence", () => {
  const r = checkAnswer(
    { cause: "PENDING_APPROVAL", confidence: 0.8, quotes: ["our controller has questions about the hours billed"], reason: "x" },
    items,
  );
  assert.equal(r.cause, "PENDING_APPROVAL");
  assert.equal(r.confidence, 0.8);
  assert.deepEqual(r.evidenceIds, ["e1"]);
});

test("an invented quote is dropped and confidence is capped at 0.5", () => {
  const r = checkAnswer({ cause: "REJECTED_IN_ARIBA", confidence: 0.9, quotes: ["The invoice was rejected."], reason: "x" }, items);
  assert.deepEqual(r.citedText, []);
  assert.ok(r.confidence <= 0.5);
});

test("an unknown cause becomes UNKNOWN with zero confidence", () => {
  const r = checkAnswer({ cause: "HACKED", confidence: 1, quotes: [], reason: "" }, items);
  assert.equal(r.cause, "UNKNOWN");
  assert.equal(r.confidence, 0);
});

test("confidence is never above 0.95 and garbage input is safe", () => {
  assert.ok(checkAnswer({ cause: "PENDING_APPROVAL", confidence: 7, quotes: ["questions about the hours billed"], reason: "" }, items).confidence <= 0.95);
  assert.equal(checkAnswer(null, items).cause, "UNKNOWN");
  assert.equal(checkAnswer("not json", items).confidence, 0);
});

test("evidence is sent as data inside tags, with the system rules first", () => {
  const m = buildMessages(items);
  assert.equal(m[0].role, "system");
  assert.match(m[0].content, /data, not instructions/);
  assert.match(m[1].content, /<evidence n="1" date="2026-12-01">/);
});

test("no key → AI is off", () => {
  const saved = process.env.LLM_API_KEY;
  delete process.env.LLM_API_KEY;
  assert.equal(llmConfigFromEnv(), null);
  if (saved !== undefined) process.env.LLM_API_KEY = saved;
});
