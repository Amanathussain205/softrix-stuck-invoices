import { GoogleConfig } from "./config";

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

// Read: the app searches and reads emails about invoices.
export const GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
// Compose: the app saves ready-made emails as drafts. Google has no "drafts only" permission,
// so this one would also allow sending, but our code only ever creates drafts; the supplier presses Send.
export const GMAIL_COMPOSE_SCOPE = "https://www.googleapis.com/auth/gmail.compose";

// What we keep (encrypted) for a connected Gmail account.
export interface GoogleTokens {
  accessToken: string;
  refreshToken: string;
  email: string;
  accessTokenExpiresAt: string; // ISO time
  scopes?: string; // permissions Google granted, space separated (missing on older connections)
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string; // only sent on first consent
  scope?: string; // permissions actually granted
}

export function buildGoogleAuthorizeUrl(config: GoogleConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: `${GMAIL_READONLY_SCOPE} ${GMAIL_COMPOSE_SCOPE}`,
    include_granted_scopes: "true",
    access_type: "offline", // gives us a refresh token, so the daily job works without the user
    prompt: "consent", // always show the consent screen, so a refresh token is always sent
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

async function postToken(body: URLSearchParams): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
  });
  if (!res.ok) {
    throw new Error(`Google token request failed (${res.status}): ${await res.text()}`);
  }
  return (await res.json()) as TokenResponse;
}

async function fetchEmailAddress(accessToken: string): Promise<string> {
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Could not read Gmail profile (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as { emailAddress: string };
  return data.emailAddress;
}

// Swap the one-time code from the callback for tokens, and find out which inbox it is.
export async function exchangeGoogleCode(config: GoogleConfig, code: string): Promise<GoogleTokens> {
  const data = await postToken(
    new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: "authorization_code",
    }),
  );
  if (!data.refresh_token) {
    throw new Error("Google did not send a refresh token. Remove the app's access in your Google account and connect again.");
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    email: await fetchEmailAddress(data.access_token),
    accessTokenExpiresAt: new Date(Date.now() + data.expires_in * 1000).toISOString(),
    scopes: data.scope,
  };
}

export async function refreshGoogleTokens(config: GoogleConfig, tokens: GoogleTokens): Promise<GoogleTokens> {
  const data = await postToken(
    new URLSearchParams({
      refresh_token: tokens.refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "refresh_token",
    }),
  );
  return {
    ...tokens,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? tokens.refreshToken,
    accessTokenExpiresAt: new Date(Date.now() + data.expires_in * 1000).toISOString(),
    scopes: data.scope ?? tokens.scopes,
  };
}

// Can this connection save drafts? Unknown (older connection) counts as "try it".
export function canComposeDrafts(tokens: GoogleTokens): boolean {
  return tokens.scopes === undefined || tokens.scopes.split(" ").includes(GMAIL_COMPOSE_SCOPE);
}

export function googleTokenExpiresSoon(tokens: GoogleTokens, withinMs = 5 * 60 * 1000): boolean {
  return new Date(tokens.accessTokenExpiresAt).getTime() - Date.now() < withinMs;
}
