import { IMPORT_BASES, IMPORT_PRESETS, ImportRangeSetting } from "@softrix/shared";

// Turns the supplier's chosen time range into the extra QuickBooks query condition.
// Kept free of database and network calls, so it can be tested on its own.

export class ImportRangeError extends Error {
  readonly status = 400;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// Checks what the browser sent and returns a clean setting, or throws a 400 with a readable message.
export function parseImportRange(body: unknown): ImportRangeSetting {
  const b = (body ?? {}) as Record<string, unknown>;
  const preset = b.preset;
  const basis = b.basis ?? "INVOICE_DATE";
  const timeZone = typeof b.timeZone === "string" && b.timeZone ? b.timeZone : "UTC";

  if (!(IMPORT_PRESETS as readonly unknown[]).includes(preset)) {
    throw new ImportRangeError("Pick a time range from the list.");
  }
  if (!(IMPORT_BASES as readonly unknown[]).includes(basis)) {
    throw new ImportRangeError("Pick whether to go by invoice date or by the date it was added to QuickBooks.");
  }
  if (!isTimeZone(timeZone)) throw new ImportRangeError(`Unknown time zone "${timeZone}".`);

  const setting: ImportRangeSetting = {
    preset: preset as ImportRangeSetting["preset"],
    basis: basis as ImportRangeSetting["basis"],
    from: null,
    to: null,
    timeZone,
  };
  if (setting.preset !== "CUSTOM") return setting;

  const from = typeof b.from === "string" && b.from ? b.from : null;
  const to = typeof b.to === "string" && b.to ? b.to : null;
  if (!from && !to) throw new ImportRangeError("Choose a start date, an end date, or both.");
  if (from && !isRealDate(from)) throw new ImportRangeError("The start date is not a valid date.");
  if (to && !isRealDate(to)) throw new ImportRangeError("The end date is not a valid date.");
  if (from && to && from > to) throw new ImportRangeError("The start date is after the end date.");
  return { ...setting, from, to };
}

// Today's date (YYYY-MM-DD) in the given time zone.
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

// The time zone's UTC offset on that day, as QuickBooks wants it: "+05:00", "-08:00", "+00:00".
export function utcOffsetOn(date: string, timeZone: string): string {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(new Date(`${date}T12:00:00Z`))
    .find((p) => p.type === "timeZoneName")?.value;
  const m = name?.match(/GMT([+-]\d{2}):?(\d{2})?/);
  return m ? `${m[1]}:${m[2] ?? "00"}` : "+00:00";
}

// The actual first and last day (inclusive) the setting covers right now. Null = open on that side.
export function resolveImportRange(setting: ImportRangeSetting, now: Date = new Date()) {
  const today = todayIn(setting.timeZone, now);
  switch (setting.preset) {
    case "ALL":
      return { from: null, to: null };
    case "LAST_30_DAYS":
      return { from: addDays(today, -30), to: null };
    case "LAST_90_DAYS":
      return { from: addDays(today, -90), to: null };
    case "CUSTOM":
      return { from: setting.from, to: setting.to };
  }
}

// Extra condition for the QuickBooks invoice query, starting with " AND", or "" for no limit.
// Without a setting, the server default (QBO_IMPORT_FROM: added to QuickBooks at or after that time) applies.
export function importRangeCondition(
  setting: ImportRangeSetting | null,
  serverDefault: string | undefined,
  now: Date = new Date(),
): string {
  if (!setting) return serverDefault ? ` AND MetaData.CreateTime >= '${serverDefault}'` : "";

  const { from, to } = resolveImportRange(setting, now);
  let sql = "";
  if (setting.basis === "INVOICE_DATE") {
    if (from) sql += ` AND TxnDate >= '${from}'`;
    if (to) sql += ` AND TxnDate <= '${to}'`;
  } else {
    // Whole days in the supplier's time zone: from midnight on the first day to midnight after the last.
    if (from) sql += ` AND MetaData.CreateTime >= '${from}T00:00:00${utcOffsetOn(from, setting.timeZone)}'`;
    if (to) {
      const next = addDays(to, 1);
      sql += ` AND MetaData.CreateTime < '${next}T00:00:00${utcOffsetOn(next, setting.timeZone)}'`;
    }
  }
  return sql;
}
