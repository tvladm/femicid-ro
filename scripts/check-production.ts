/**
 * Checks a production configuration without printing any secret.
 *
 *   npm run check:production                # environment variables only
 *   npm run check:production -- --connect   # also connects to the database
 *
 * Reads the process environment and, if present, .env.production.local
 * (for example from `vercel env pull .env.production.local`). Exits with 1
 * when anything must be fixed.
 */
import pg from "pg";
import { checkProductionEnv, type CheckResult } from "../src/lib/config/production-check.ts";
import { databaseSsl } from "../src/lib/db/ssl.ts";

const results: CheckResult[] = checkProductionEnv(process.env);

if (process.argv.includes("--connect") && process.env.DATABASE_URL) {
  const connectionString = process.env.DATABASE_URL;
  const client = new pg.Client({ connectionString, ssl: databaseSsl(connectionString), connectionTimeoutMillis: 10_000 });
  try {
    await client.connect();
    const { rows: [role] } = await client.query<{ superuser: boolean; bypass: boolean; app: boolean }>(
      `select rolsuper as superuser, rolbypassrls as bypass, pg_has_role(current_user, 'femicid_app', 'member') as app
         from pg_roles where rolname = current_user`,
    );
    if (role.superuser || role.bypass) results.push({ level: "fail", message: "The database role can bypass row-level security: use femicid_web." });
    else if (!role.app) results.push({ level: "fail", message: "The database role is not a member of femicid_app." });
    else results.push({ level: "ok", message: "Database: connected with a least-privilege role." });

    const { rows: [schema] } = await client.query<{ latest: string | null }>("select to_regclass('femicid.contact_messages')::text as latest");
    if (!schema.latest) results.push({ level: "fail", message: "Database: migrations are missing (run supabase db push --remote)." });
    else results.push({ level: "ok", message: "Database: migrations applied." });

    const { rows: [settings] } = await client.query<{ kind: string; coverage_start: string | null }>(
      "select kind, coverage_start::text from femicid.dataset_settings",
    );
    if (settings?.kind !== "production") results.push({ level: "fail", message: "Database: the dataset is not marked production (demo data must not be served)." });
    else results.push({ level: "ok", message: "Database: production dataset." });
    if (!settings?.coverage_start) results.push({ level: "fail", message: "Database: set the coverage start date in /admin/setari before the first build." });
    else results.push({ level: "ok", message: "Database: coverage start date is set." });
  } catch (error) {
    results.push({ level: "fail", message: `Database: could not connect or read (${(error as { code?: string }).code ?? "error"}).` });
  } finally {
    await client.end().catch(() => {});
  }
}

const mark = { ok: "ok  ", warn: "warn", fail: "FAIL" } as const;
for (const r of results) console.log(`${mark[r.level]}  ${r.message}`);
const failures = results.filter((r) => r.level === "fail").length;
console.log(failures ? `\n${failures} problem(s) to fix.` : "\nNo problems found.");
process.exit(failures ? 1 : 0);
