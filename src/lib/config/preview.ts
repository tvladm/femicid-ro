/**
 * Administrator preview of the public site while it is private
 * (FEMICID_SITE_MODE=private). An administrator starts it from the admin
 * dashboard (a Server Action that checks the session); the action sets a
 * short-lived, signed cookie on the administrator's own browser, and the
 * proxy then serves the real public pages to that browser only, uncached.
 * Public pages themselves never set this cookie.
 *
 * The signing key is derived from FEMICID_SYNC_SECRET with a fixed label, so
 * no new secret is needed; without it, the preview is unavailable.
 */

export const PREVIEW_COOKIE = "femicid_preview";
export const PREVIEW_HOURS = 8;

const encoder = new TextEncoder();

async function hmac(key: string | CryptoKey, message: string): Promise<ArrayBuffer> {
  const k =
    typeof key === "string"
      ? await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
      : key;
  return crypto.subtle.sign("HMAC", k, encoder.encode(message));
}

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function previewKey(secret: string): Promise<CryptoKey> {
  const derived = await hmac(secret, "femicid-admin-preview-v1");
  return crypto.subtle.importKey("raw", derived, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

export function previewSecret(env: Record<string, string | undefined> = process.env): string | null {
  const secret = env.FEMICID_SYNC_SECRET?.trim();
  return secret && secret.length >= 32 ? secret : null;
}

/** `<expiry in unix seconds>.<signature>` */
export async function createPreviewToken(secret: string, nowMs: number = Date.now()): Promise<string> {
  const expires = Math.floor(nowMs / 1000) + PREVIEW_HOURS * 3600;
  return `${expires}.${hex(await hmac(await previewKey(secret), `preview:${expires}`))}`;
}

export async function verifyPreviewToken(token: string | undefined, secret: string | null, nowMs: number = Date.now()): Promise<boolean> {
  if (!token || !secret) return false;
  const match = /^(\d{10})\.([0-9a-f]{64})$/.exec(token);
  if (!match) return false;
  const expires = Number(match[1]);
  if (expires * 1000 <= nowMs || expires * 1000 > nowMs + PREVIEW_HOURS * 3600 * 1000 + 60_000) return false;
  const expected = hex(await hmac(await previewKey(secret), `preview:${expires}`));
  // Constant-time comparison.
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ match[2].charCodeAt(i);
  return diff === 0;
}
