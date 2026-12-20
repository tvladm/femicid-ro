import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { getPool } from "@/lib/db/pool";

/**
 * Database-backed fixed-window rate limiting, shared by all server instances.
 * Identifiers are hashed before storage; raw IP and e-mail addresses are
 * never written to the database.
 */

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  // Set by the hosting platform's proxy (e.g. Vercel). Without one, all
  // requests share the "unknown" bucket, which errs on the side of limiting.
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
}

/** Returns false when `limit` attempts within `windowSeconds` were exceeded. */
export async function consumeRateLimit(scope: string, identifier: string, limit: number, windowSeconds: number) {
  const key = `${scope}:${hash(identifier.toLowerCase())}`;
  const { rows } = await getPool().query<{ allowed: boolean }>(
    "select femicid.consume_rate_limit($1, $2, $3) as allowed",
    [key, limit, windowSeconds],
  );
  return rows[0]?.allowed ?? false;
}
