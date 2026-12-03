// Outside accounts a supplier connects to the tool.
export const CONNECTION_PROVIDERS = ["QUICKBOOKS", "GOOGLE", "ARIBA"] as const;
export type ConnectionProvider = (typeof CONNECTION_PROVIDERS)[number];

export const CONNECTION_STATUSES = [
  "ACTIVE",  // working
  "EXPIRED", // token or password needs renewing
  "REVOKED", // supplier disconnected it
  "ERROR",   // last check failed
] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];
