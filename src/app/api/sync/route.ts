import { timingSafeEqual } from "node:crypto";
import { usesDatabase } from "@/lib/config/site";
import { runSync } from "@/lib/ingestion/pipeline";

/**
 * Scheduled synchronization endpoint, called by an external scheduler
 * (cron) with `Authorization: Bearer <FEMICID_SYNC_SECRET>`. It discovers
 * new articles and analyses the queued ones; what the AI finds to be a
 * femicide is published (see pipeline.ts).
 * Disabled (404) when no secret is configured or the site has no database.
 * Runs only when "schedule" is enabled in the admin settings.
 */

export const maxDuration = 300;

const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

function authorized(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return false;
  const given = Buffer.from(match[1].trim());
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handle(request: Request): Promise<Response> {
  const secret = process.env.FEMICID_SYNC_SECRET?.trim();
  if (!secret || secret.length < 32 || !usesDatabase()) {
    return Response.json({ error: "not_found" }, { status: 404, headers: HEADERS });
  }
  if (!authorized(request, secret)) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: { ...HEADERS, "WWW-Authenticate": "Bearer" } });
  }
  try {
    const summary = await runSync({ trigger: "schedule", triggeredBy: null });
    return Response.json(summary, { headers: HEADERS });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "sync_failed" }, { status: 500, headers: HEADERS });
  }
}

export const GET = handle;
export const POST = handle;
