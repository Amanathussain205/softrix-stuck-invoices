import { test } from "node:test";
import assert from "node:assert/strict";
import type { ImportRangeSetting } from "@softrix/shared";
import {
  ImportRangeError,
  addDays,
  importRangeCondition,
  parseImportRange,
  todayIn,
  utcOffsetOn,
} from "../src/import-range";

const KARACHI_MORNING = new Date("2026-12-11T06:00:00Z"); // 11:00 in Karachi

function setting(over: Partial<ImportRangeSetting>): ImportRangeSetting {
  return { preset: "ALL", basis: "INVOICE_DATE", from: null, to: null, timeZone: "Asia/Karachi", ...over };
}

test("no setting and no server default → every overdue invoice", () => {
  assert.equal(importRangeCondition(null, undefined), "");
});

test("no setting → server default (QBO_IMPORT_FROM) still works as before", () => {
  assert.equal(
    importRangeCondition(null, "2026-12-10T23:45:00+05:00"),
    " AND MetaData.CreateTime >= '2026-12-10T23:45:00+05:00'",
  );
});

test("a chosen range wins over the server default", () => {
  assert.equal(importRangeCondition(setting({ preset: "ALL" }), "2026-12-10"), "");
});

test("last 30 days by invoice date counts back from today in the supplier's time zone", () => {
  assert.equal(
    importRangeCondition(setting({ preset: "LAST_30_DAYS" }), undefined, KARACHI_MORNING),
    " AND TxnDate >= '2026-11-11'",
  );
});

test("custom range by date added uses whole days in the supplier's time zone", () => {
  const s = setting({ preset: "CUSTOM", basis: "ADDED_TO_QUICKBOOKS", from: "2026-12-11", to: "2026-12-11" });
  assert.equal(
    importRangeCondition(s, undefined, KARACHI_MORNING),
    " AND MetaData.CreateTime >= '2026-12-11T00:00:00+05:00' AND MetaData.CreateTime < '2026-12-12T00:00:00+05:00'",
  );
});

test("custom range by invoice date includes the last day", () => {
  const s = setting({ preset: "CUSTOM", from: "2026-10-01", to: "2026-10-31" });
  assert.equal(importRangeCondition(s, undefined), " AND TxnDate >= '2026-10-01' AND TxnDate <= '2026-10-31'");
});

test("time zone helpers", () => {
  assert.equal(todayIn("Asia/Karachi", new Date("2026-12-10T20:00:00Z")), "2026-12-11"); // 1 am next day there
  assert.equal(todayIn("America/Los_Angeles", new Date("2026-12-10T20:00:00Z")), "2026-12-10");
  assert.equal(utcOffsetOn("2026-12-11", "Asia/Karachi"), "+05:00");
  assert.equal(utcOffsetOn("2026-12-11", "America/New_York"), "-05:00");
  assert.equal(utcOffsetOn("2026-07-01", "America/New_York"), "-04:00"); // summer time
  assert.equal(utcOffsetOn("2026-12-11", "UTC"), "+00:00");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("parseImportRange accepts a clean preset and drops custom dates for it", () => {
  const s = parseImportRange({ preset: "LAST_90_DAYS", basis: "INVOICE_DATE", from: "2026-01-01", timeZone: "Asia/Karachi" });
  assert.deepEqual(s, setting({ preset: "LAST_90_DAYS" }));
});

test("parseImportRange rejects bad input with a readable message", () => {
  const bad: unknown[] = [
    { preset: "FOREVER" },
    { preset: "ALL", basis: "SOMETHING" },
    { preset: "ALL", timeZone: "Mars/Olympus" },
    { preset: "CUSTOM" },
    { preset: "CUSTOM", from: "2026-02-30" },
    { preset: "CUSTOM", from: "2026-12-10", to: "2026-12-01" },
    { preset: "CUSTOM", from: "2026-12-10' OR 1=1 --" },
  ];
  for (const body of bad) assert.throws(() => parseImportRange(body), ImportRangeError, JSON.stringify(body));
});
