import { createHash, createHmac, timingSafeEqual } from "crypto";

// A login session is a signed cookie: <data>.<signature>. Nobody can change the
// data (for example to another supplier's id) without the secret from .env.

export interface SessionData {
  supplierId: string;
  expiresAt: number; // milliseconds since 1970
}

// SESSION_SECRET if set; otherwise derived from the encryption key, so existing setups keep working.
export function sessionSecret(env: NodeJS.ProcessEnv = process.env): string {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (env.CREDENTIALS_ENCRYPTION_KEY) {
    return createHash("sha256").update(`session:${env.CREDENTIALS_ENCRYPTION_KEY}`).digest("base64");
  }
  throw new Error("Set SESSION_SECRET (or CREDENTIALS_ENCRYPTION_KEY) in .env");
}

function sign(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function createSessionToken(data: SessionData, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${encoded}.${sign(encoded, secret)}`;
}

// The session inside a token, or null if it was changed, is broken or has expired.
export function readSessionToken(token: string | undefined, secret: string, now = Date.now()): SessionData | null {
  if (!token) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  const expected = Buffer.from(sign(encoded, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionData;
    if (typeof data.supplierId !== "string" || typeof data.expiresAt !== "number") return null;
    return data.expiresAt > now ? data : null;
  } catch {
    return null;
  }
}
