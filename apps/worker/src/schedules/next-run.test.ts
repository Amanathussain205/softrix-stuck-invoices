import { test } from "node:test";
import assert from "node:assert/strict";
import { nextRunAt, parseDailyTime } from "./next-run";

test("parses HH:MM and falls back to 09:00 on bad input", () => {
  assert.deepEqual(parseDailyTime("07:30"), { hour: 7, minute: 30 });
  assert.deepEqual(parseDailyTime("25:00"), { hour: 9, minute: 0 });
  assert.deepEqual(parseDailyTime(undefined), { hour: 9, minute: 0 });
});

test("runs later today if the time has not passed yet", () => {
  const now = new Date(2026, 11, 7, 8, 0);
  assert.equal(nextRunAt(now, 9, 0).getTime(), new Date(2026, 11, 7, 9, 0).getTime());
});

test("runs tomorrow if the time has already passed", () => {
  const now = new Date(2026, 11, 7, 15, 0);
  assert.equal(nextRunAt(now, 9, 0).getTime(), new Date(2026, 11, 8, 9, 0).getTime());
});
