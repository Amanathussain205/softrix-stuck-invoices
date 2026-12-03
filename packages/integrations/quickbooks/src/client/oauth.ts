import { QboConfig } from "./config";

const AUTHORIZE_URL = "https://appcenter.intuit.com/connect/oauth2";
const TOKEN_URL = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
const ACCOUNTING_SCOPE = "com.intuit.quickbooks.accounting";

// What we keep (encrypted) for each connected QuickBooks company.
export interface QboTokens {
  accessToken: string;
  refreshToken: string;
  realmId: string; // the QuickBooks company ID
  accessTokenExpiresAt: string; // ISO time
  refreshTokenExpiresAt: string; // ISO time
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number; // seconds (about 1 hour)
  x_refresh_token_expires_in: number; // seconds (about 100 days)
}

// Step 1 of OAuth: the page we send the supplier to, where they click "Connect".
export function buildAuthorizeUrl(config: QboConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    scope: ACCOUNTING_SCOPE,
    redirect_uri: config.redirectUri,
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

async function requestTokens(config: QboConfig, body: URLSearchParams, realmId: string): Promise<QboTokens> {
  const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  if (!res.ok) {
    throw new Error(`QuickBooks token request failed (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as TokenResponse;
  const now = Date.now();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    realmId,
    accessTokenExpiresAt: new Date(now + data.expires_in * 1000).toISOString(),
    refreshTokenExpiresAt: new Date(now + data.x_refresh_token_expires_in * 1000).toISOString(),
  };
}

// Step 2 of OAuth: swap the one-time code from the callback for real tokens.
export function exchangeCodeForTokens(config: QboConfig, code: string, realmId: string): Promise<QboTokens> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
  });
  return requestTokens(config, body, realmId);
}

// Access tokens last about an hour; this gets a fresh one without asking the supplier again.
export function refreshQboTokens(config: QboConfig, tokens: QboTokens): Promise<QboTokens> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: tokens.refreshToken,
  });
  return requestTokens(config, body, tokens.realmId);
}

export function accessTokenExpiresSoon(tokens: QboTokens, withinMs = 5 * 60 * 1000): boolean {
  return new Date(tokens.accessTokenExpiresAt).getTime() - Date.now() < withinMs;
}
