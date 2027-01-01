import { databaseSsl } from "../db/ssl.ts";

/**
 * Checks a production configuration (environment variables) before or after
 * deployment: `npm run check:production` (scripts/check-production.ts).
 * Messages never contain the values themselves, only what is wrong.
 */

export type CheckLevel = "ok" | "warn" | "fail";

export interface CheckResult {
  level: CheckLevel;
  message: string;
}

type Env = Record<string, string | undefined>;

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

function httpsUrl(value: string | undefined): URL | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** Legacy Supabase keys are JWTs; a service-role one must never reach the web app. */
function isServiceRoleJwt(key: string): boolean {
  const payload = key.split(".")[1];
  if (!payload) return false;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))?.role === "service_role";
  } catch {
    return false;
  }
}

export function checkProductionEnv(env: Env): CheckResult[] {
  const results: CheckResult[] = [];
  const ok = (message: string) => results.push({ level: "ok", message });
  const warn = (message: string) => results.push({ level: "warn", message });
  const fail = (message: string) => results.push({ level: "fail", message });
  const set = (name: string) => Boolean(env[name]?.trim());

  if (env.FEMICID_DATA_SOURCE?.trim() === "database") ok("FEMICID_DATA_SOURCE is database.");
  else fail('FEMICID_DATA_SOURCE must be "database" in production.');

  const siteMode = env.FEMICID_SITE_MODE?.trim() || "public";
  if (siteMode !== "public" && siteMode !== "private") fail('FEMICID_SITE_MODE must be "private", "public" or unset.');
  else ok(siteMode === "private" ? "Site mode: private (public pages closed)." : "Site mode: public.");

  const indexing = env.FEMICID_ALLOW_INDEXING?.trim();
  if (indexing === "true" && siteMode === "private") fail("FEMICID_ALLOW_INDEXING=true contradicts FEMICID_SITE_MODE=private.");
  else if (indexing === "true") warn("Search engines may index the site: only after the public-release blockers in TASKS.md are done.");
  else ok("Search engines are asked not to index the site.");

  if (!set("DATABASE_URL")) fail("DATABASE_URL is not set.");
  else {
    try {
      const db = new URL(env.DATABASE_URL!.trim());
      const user = decodeURIComponent(db.username);
      if (!/^postgres(ql)?:$/.test(db.protocol)) fail("DATABASE_URL must be a postgresql:// connection string.");
      else if (user === "postgres" || user.startsWith("postgres.") || user === "supabase_admin") fail("DATABASE_URL must use the least-privilege femicid_web role, not postgres.");
      else ok("DATABASE_URL uses a dedicated login role.");
      if (db.hostname.endsWith(".pooler.supabase.com") && db.port !== "6543") warn("DATABASE_URL: use the pooler's transaction mode (port 6543) for serverless functions.");
      if (!db.password) fail("DATABASE_URL has no password.");
      const sslMode = db.searchParams.get("sslmode");
      if (sslMode ? sslMode !== "disable" && sslMode !== "no-verify" : databaseSsl(db.href)) ok("The connection to the database is encrypted and verified.");
      else fail("DATABASE_URL: the connection would not be protected; add ?sslmode=verify-full (not needed for Supabase).");
    } catch {
      fail("DATABASE_URL is not a valid connection string.");
    }
  }

  if (httpsUrl(env.SUPABASE_URL)) ok("SUPABASE_URL is an https address.");
  else fail("SUPABASE_URL must be the project's https address.");

  const publishable = env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  if (!publishable) fail("SUPABASE_PUBLISHABLE_KEY is not set.");
  else if (publishable.startsWith("sb_secret_") || isServiceRoleJwt(publishable)) fail("SUPABASE_PUBLISHABLE_KEY holds a SECRET key: use the publishable key, and rotate the secret key.");
  else ok("SUPABASE_PUBLISHABLE_KEY is set and is not a secret key.");

  if (set("SUPABASE_SECRET_KEY")) fail("SUPABASE_SECRET_KEY must not be set on the website (command-line scripts only).");
  else ok("SUPABASE_SECRET_KEY is not set on the website.");

  if (httpsUrl(env.NEXT_PUBLIC_SITE_URL)) ok("NEXT_PUBLIC_SITE_URL is an https address.");
  else fail("NEXT_PUBLIC_SITE_URL must be the site's public https address.");

  const sync = env.FEMICID_SYNC_SECRET?.trim() ?? "";
  if (sync.length >= 32 && new Set(sync).size >= 10) ok("FEMICID_SYNC_SECRET is long enough.");
  else if (!sync) fail("FEMICID_SYNC_SECRET is not set: scheduled collection cannot run.");
  else fail("FEMICID_SYNC_SECRET must be a random value of at least 32 characters.");

  const maxSeconds = env.FEMICID_SYNC_MAX_SECONDS?.trim();
  if (maxSeconds && !(Number(maxSeconds) >= 30 && Number(maxSeconds) <= 280)) fail("FEMICID_SYNC_MAX_SECONDS must be between 30 and 280 (the function limit is 300 s).");

  if (set("FEMICID_TEST_FETCH_HOSTS")) fail("FEMICID_TEST_FETCH_HOSTS is for tests only and must not be set.");
  if (set("FEMICID_FETCH_PROXY")) warn("FEMICID_FETCH_PROXY is set: only needed where outbound traffic must use a proxy.");

  const contact = env.FEMICID_CONTACT_EMAIL?.trim();
  if (contact && !EMAIL.test(contact)) fail("FEMICID_CONTACT_EMAIL is not a valid e-mail address.");
  else if (!contact && siteMode === "public") warn("FEMICID_CONTACT_EMAIL is not set: pages say no contact address is published.");
  if (!set("FEMICID_OPERATOR_NAME") && siteMode === "public") warn("FEMICID_OPERATOR_NAME is not set: the privacy page calls itself a draft.");

  const mfa = env.FEMICID_ADMIN_MFA?.trim();
  if (mfa && mfa !== "required" && mfa !== "off") fail('FEMICID_ADMIN_MFA must be "required", "off" or unset.');
  else if (mfa === "off") warn("FEMICID_ADMIN_MFA=off: administrators sign in with a password only (owner's decision).");
  else ok("Administrators must use an authenticator app.");

  const independent = env.FEMICID_REQUIRE_INDEPENDENT_APPROVAL?.trim();
  if (independent && independent !== "true" && independent !== "false") fail('FEMICID_REQUIRE_INDEPENDENT_APPROVAL must be "true" or "false".');

  const provider = env.FEMICID_AI_PROVIDER?.trim();
  if (provider === "anthropic" && !set("ANTHROPIC_API_KEY")) fail("FEMICID_AI_PROVIDER=anthropic needs ANTHROPIC_API_KEY.");
  else if (provider && provider !== "anthropic") fail('FEMICID_AI_PROVIDER must be "anthropic" or unset.');
  else if (!provider && set("ANTHROPIC_API_KEY")) warn("ANTHROPIC_API_KEY is set but FEMICID_AI_PROVIDER is not: AI analysis stays off.");
  else ok(provider ? "AI analysis configured (it also needs a monthly budget in /admin/sincronizare)." : "AI analysis off (rule-based analyser).");

  return results;
}
