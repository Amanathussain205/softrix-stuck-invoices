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

// Unpaid invoices whose due date has passed. rangeCondition narrows them to the supplier's chosen
// time range (see importRangeCondition); "" brings in every overdue invoice.
export function fetchOverdueInvoices(
  config: QboConfig,
  tokens: QboTokens,
  rangeCondition: string,
  today = new Date(),
): Promise<QboInvoice[]> {
  const todayStr = today.toISOString().slice(0, 10);
  const sql = `SELECT * FROM Invoice WHERE Balance > '0' AND DueDate < '${todayStr}'${rangeCondition}`;
  return runQuery<QboInvoice>(config, tokens, "Invoice", sql);
}

// These invoices as QuickBooks has them now, paid or not. An invoice that was deleted in
// QuickBooks is simply missing from the answer.
export async function fetchInvoicesByIds(config: QboConfig, tokens: QboTokens, ids: string[]): Promise<QboInvoice[]> {
  const found: QboInvoice[] = [];
  // Ids come from QuickBooks itself (digits only); anything else is dropped rather than put in the query.
  const safe = ids.filter((id) => /^\d+$/.test(id));
  for (let i = 0; i < safe.length; i += 100) {
    const list = safe
      .slice(i, i + 100)
      .map((id) => `'${id}'`)
      .join(", ");
    found.push(...(await runQuery<QboInvoice>(config, tokens, "Invoice", `SELECT * FROM Invoice WHERE Id IN (${list})`)));
  }
  return found;
}
