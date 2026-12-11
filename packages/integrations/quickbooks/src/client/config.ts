export interface QboConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  environment: "sandbox" | "production";
  // Default for suppliers who haven't picked a time range on the Connections page yet:
  // only invoices created in QuickBooks at or after this time are imported (QBO_IMPORT_FROM,
  // e.g. 2026-12-10 or 2026-12-10T23:45:00+05:00). Empty = import all overdue invoices.
  importFrom?: string;
}

export function qboConfigFromEnv(env: NodeJS.ProcessEnv = process.env): QboConfig {
  const { QBO_CLIENT_ID, QBO_CLIENT_SECRET, QBO_REDIRECT_URI, QBO_ENVIRONMENT, QBO_IMPORT_FROM } = env;
  if (!QBO_CLIENT_ID || !QBO_CLIENT_SECRET || !QBO_REDIRECT_URI) {
    throw new Error("QBO_CLIENT_ID, QBO_CLIENT_SECRET and QBO_REDIRECT_URI must be set in .env");
  }
  return {
    clientId: QBO_CLIENT_ID,
    clientSecret: QBO_CLIENT_SECRET,
    redirectUri: QBO_REDIRECT_URI,
    environment: QBO_ENVIRONMENT === "production" ? "production" : "sandbox",
    importFrom: parseImportFrom(QBO_IMPORT_FROM),
  };
}

export function qboApiBaseUrl(config: QboConfig): string {
  return config.environment === "production"
    ? "https://quickbooks.api.intuit.com"
    : "https://sandbox-quickbooks.api.intuit.com";
}

// Accepts a date (2026-12-10) or a date-time with a time zone (2026-12-10T23:45:00+05:00).
function parseImportFrom(value: string | undefined): string | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  const ok = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2}))?$/.test(v) && !Number.isNaN(Date.parse(v));
  if (!ok) {
    throw new Error(`QBO_IMPORT_FROM must look like 2026-12-10 or 2026-12-10T23:45:00+05:00, got "${v}"`);
  }
  return v;
}
