/**
 * Prepares the LOCAL Supabase stack for the admin end-to-end tests
 * (npm run test:e2e:admin):
 * - re-imports the fictional demo dataset (replacing local demo cases),
 * - clears local rate-limit counters,
 * - creates fresh test accounts (admin + editor) with an enrolled
 *   authenticator factor, and writes their credentials and TOTP secrets to
 *   test-results/e2e-admin.json (git-ignored) for the tests.
 * Refuses to run against anything but a local stack.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { totp } from "../tests/helpers/totp.ts";

function env(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`${name} is not set (copy .env.local.example to .env.local).`);
  return v;
}

const SUPABASE_URL = env("SUPABASE_URL");
const host = new URL(SUPABASE_URL).hostname;
if (host !== "127.0.0.1" && host !== "localhost") throw new Error("e2e-admin-setup only runs against a local Supabase stack.");
const dbHost = new URL(env("DATABASE_URL")).hostname;
if (dbHost !== "127.0.0.1" && dbHost !== "localhost") throw new Error("e2e-admin-setup only runs against a local database.");

execFileSync("node", ["scripts/db-import-demo.ts"], { stdio: "inherit" });

const db = new pg.Client({ connectionString: env("DATABASE_URL") });
await db.connect();
await db.query("delete from femicid.rate_limits");
await db.query("delete from femicid.contact_messages");
// Discovery starts empty: no sources, no candidates; quick politeness interval, AI off.
await db.query("delete from femicid.candidate_articles");
await db.query("delete from femicid.news_sources");
await db.query(
  "update femicid.ingestion_settings set min_host_interval_seconds = 1, ai_monthly_budget_usd = 0, schedule_enabled = false, max_fetches_per_run = 30",
);

const service = createClient(SUPABASE_URL, env("SUPABASE_SECRET_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
const accounts: Record<string, { email: string; password: string; secret: string; name: string }> = {};

for (const role of ["admin", "editor"] as const) {
  const email = `e2e-${role}@femicid.test`;
  const password = `E2e${role[0].toUpperCase()}${role.slice(1)}Pass2026`;
  const name = role === "admin" ? "Administrator Test" : "Editor Test";
  // Start from a clean account every run (deletes the factor too).
  for (let page = 1; page < 20; page++) {
    const { data } = await service.auth.admin.listUsers({ page, perPage: 200 });
    for (const u of data.users.filter((u) => u.email === email)) await service.auth.admin.deleteUser(u.id);
    if (data.users.length < 200) break;
  }
  const { data: created, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  await db.query(
    "insert into femicid.administrators (user_id, email, display_name, role) values ($1, $2, $3, $4)",
    [created.user.id, email, name, role],
  );

  const client = createClient(SUPABASE_URL, env("SUPABASE_PUBLISHABLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  const { data: factor, error: enrollError } = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "e2e" });
  if (enrollError) throw enrollError;
  const { error: verifyError } = await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(factor.totp.secret) });
  if (verifyError) throw verifyError;
  accounts[role] = { email, password, secret: factor.totp.secret, name };
}
await db.end();

mkdirSync("test-results", { recursive: true });
writeFileSync("test-results/e2e-admin.json", JSON.stringify(accounts, null, 2));
console.log("Admin e2e accounts ready.");
