import { QboConfig, qboApiBaseUrl } from "./config";
import { QboTokens } from "./oauth";

const MINOR_VERSION = "75";
const PAGE_SIZE = 1000;

// The parts of a QuickBooks invoice we use.
export interface QboInvoice {
  Id: string;
  DocNumber?: string;
  TxnDate: string;
  DueDate?: string;
  TotalAmt: number;
  Balance: number;
  CurrencyRef?: { value: string; name?: string };
  CustomerRef: { value: string; name?: string };
  BillEmail?: { Address?: string };
}

export class QboAuthError extends Error {}

async function runQuery<T>(config: QboConfig, tokens: QboTokens, entity: string, sql: string): Promise<T[]> {
  const results: T[] = [];
  let start = 1;

  // QuickBooks returns at most 1000 rows per request, so we fetch page by page.
  while (true) {
    const pagedSql = `${sql} STARTPOSITION ${start} MAXRESULTS ${PAGE_SIZE}`;
    const url =
      `${qboApiBaseUrl(config)}/v3/company/${tokens.realmId}/query` +
      `?query=${encodeURIComponent(pagedSql)}&minorversion=${MINOR_VERSION}`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${tokens.accessToken}`, Accept: "application/json" },
    });
    if (res.status === 401) {
      throw new QboAuthError("QuickBooks rejected the access token; reconnect or refresh it");
    }
    if (!res.ok) {
      throw new Error(`QuickBooks query failed (${res.status}): ${await res.text()}`);
    }

    const data = (await res.json()) as { QueryResponse?: Record<string, unknown> };
    const page = (data.QueryResponse?.[entity] as T[] | undefined) ?? [];
    results.push(...page);
    if (page.length < PAGE_SIZE) break;
    start += PAGE_SIZE;
  }

  return results;
}

// Unpaid invoices whose due date has passed. With config.importFrom set, only those
// created in QuickBooks at or after that time (older ones, like sandbox samples, are skipped).
export function fetchOverdueInvoices(config: QboConfig, tokens: QboTokens, today = new Date()): Promise<QboInvoice[]> {
  const todayStr = today.toISOString().slice(0, 10);
  const createdFilter = config.importFrom ? ` AND MetaData.CreateTime >= '${config.importFrom}'` : "";
  const sql = `SELECT * FROM Invoice WHERE Balance > '0' AND DueDate < '${todayStr}'${createdFilter}`;
  return runQuery<QboInvoice>(config, tokens, "Invoice", sql);
}
