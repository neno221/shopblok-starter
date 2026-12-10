// M9 T133 (SEC-18): short-lived HMAC-SHA256 tokens for `GET /next/preview?token=…`, replacing the
// long-lived raw `?secret=` query parameter so `PREVIEW_SECRET` never sits in URLs, server logs,
// browser history, or `Referer` headers. Free of `"server-only"` and `next/*` so Payload's config
// (`payload/live-preview.ts`) and Playwright E2E specs can import it cleanly.
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

/** Tokens expire 5 minutes after Live Preview generates the iframe URL. */
export const PREVIEW_TOKEN_TTL_SECONDS = 300;

const HKDF_SALT = "shopblok";
const HKDF_INFO = "shopblok cms preview v1";

export type PreviewClaims = {
  readonly path: string;
  readonly exp: number;
};

function signingKey(secret: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, HKDF_SALT, HKDF_INFO, 32));
}

function signBody(body: string, secret: string): string {
  return createHmac("sha256", signingKey(secret)).update(body).digest("base64url");
}

/** Signs `{ path, exp }` with an HKDF key derived from `PREVIEW_SECRET`. */
export function signPreviewToken(
  path: string,
  secret: string,
  nowMs = Date.now(),
  ttlSeconds = PREVIEW_TOKEN_TTL_SECONDS,
): string {
  const trimmedSecret = secret.trim();
  if (trimmedSecret === "") throw new Error("preview signing secret must not be blank");
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const body = Buffer.from(JSON.stringify({ path, exp }), "utf8").toString("base64url");
  return `${body}.${signBody(body, trimmedSecret)}`;
}

/**
 * Verifies a preview token's HMAC signature and expiry (`exp >= now`). Returns `{ path, exp }` on
 * success, or `null` when missing, malformed, forged, or expired.
 */
export function verifyPreviewToken(
  token: string | null | undefined,
  secret: string | undefined,
  nowMs = Date.now(),
): PreviewClaims | null {
  if (typeof token !== "string" || typeof secret !== "string") return null;
  const trimmedSecret = secret.trim();
  if (trimmedSecret === "") return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const body = token.slice(0, dot);
  const givenSig = token.slice(dot + 1);
  if (givenSig === "") return null;

  const expectedSig = signBody(body, trimmedSecret);
  const a = Buffer.from(givenSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  if (typeof record.path !== "string" || typeof record.exp !== "number") return null;
  if (!Number.isSafeInteger(record.exp)) return null;
  const nowSec = Math.floor(nowMs / 1000);
  if (nowSec > record.exp) return null;
  return { path: record.path, exp: record.exp };
}
