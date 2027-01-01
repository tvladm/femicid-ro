/**
 * Administrator accounts (command line only; never exposed in the web app).
 *
 *   npm run admin -- invite  --email ana@example.org --name "Ana" --role admin
 *   npm run admin -- grant   --email ana@example.org --name "Ana" --role editor
 *   npm run admin -- role    --email ana@example.org --role admin
 *   npm run admin -- deactivate --email ana@example.org
 *   npm run admin -- reset-mfa --email ana@example.org
 *   npm run admin -- create-local --email dev@example.test --name "Dev" --role admin --password '…'
 *
 * invite       Sends a Supabase Auth invitation e-mail and authorizes the account.
 * grant        Authorizes an existing Supabase Auth user (e.g. created in the dashboard).
 * role         Changes the role of an existing administrator.
 * deactivate   Revokes access immediately (the auth user is kept).
 * reset-mfa    Removes the account's authenticator factors (lost phone). After
 *              verifying the person's identity out of band; they set up a new
 *              authenticator at their next sign-in.
 * create-local Creates a confirmed user with a password. Refused unless
 *              SUPABASE_URL points at a local stack (127.0.0.1 / localhost).
 *
 * Environment: SUPABASE_URL, SUPABASE_SECRET_KEY (server secret — keep it out
 * of the web application's environment), DATABASE_URL, NEXT_PUBLIC_SITE_URL
 * (used for the invitation link).
 */
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { databaseSsl } from "../src/lib/db/ssl.ts";

const ACTOR = "Linie de comandă (scripts/admin.ts)";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    email: { type: "string" },
    name: { type: "string" },
    role: { type: "string" },
    password: { type: "string" },
  },
});

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) fail(`${name} is not set.`);
  return value;
}

const command = positionals[0];
const email = values.email?.trim().toLowerCase();
if (!command || !email) fail("Usage: npm run admin -- <invite|grant|role|deactivate|reset-mfa|create-local> --email <address> [...]");
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("Invalid e-mail address.");
const role = values.role;
if (role !== undefined && role !== "admin" && role !== "editor") fail('--role must be "admin" or "editor".');

const supabase = createClient(env("SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const databaseUrl = env("DATABASE_URL");
const db = new pg.Client({ connectionString: databaseUrl, ssl: databaseSsl(databaseUrl), application_name: "femicid-ro-admin-cli" });

async function findUserId(address: string): Promise<string | null> {
  for (let page = 1; page < 100; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`Could not list users: ${error.message}`);
    const user = data.users.find((u) => u.email?.toLowerCase() === address);
    if (user) return user.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function audit(action: string, userId: string, details: Record<string, unknown>) {
  await db.query(
    `insert into femicid.audit_logs (actor_label, action, entity_type, entity_id, details) values ($1, $2, 'administrator', $3, $4)`,
    [ACTOR, action, userId, JSON.stringify({ email, ...details })],
  );
}

async function authorize(userId: string) {
  const name = values.name?.trim();
  if (!name) fail("--name is required.");
  if (!role) fail("--role is required.");
  await db.query(
    `insert into femicid.administrators (user_id, email, display_name, role, active)
     values ($1, $2, $3, $4, true)
     on conflict (user_id) do update set email = excluded.email, display_name = excluded.display_name,
       role = excluded.role, active = true`,
    [userId, email, name, role],
  );
  await audit("administrator.granted", userId, { role, displayName: name });
}

await db.connect();
try {
  switch (command) {
    case "invite": {
      const site = process.env.NEXT_PUBLIC_SITE_URL?.trim();
      const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, {
        redirectTo: site ? new URL("/admin/auth/confirm", site).toString() : undefined,
      });
      if (error) fail(`Invitation failed: ${error.message}`);
      await authorize(data.user.id);
      console.log(`Invitation sent to ${email}; the account is authorized as ${role}.`);
      break;
    }
    case "grant": {
      const userId = await findUserId(email);
      if (!userId) fail(`No Supabase Auth user with e-mail ${email}.`);
      await authorize(userId);
      console.log(`${email} is authorized as ${role}.`);
      break;
    }
    case "role": {
      if (!role) fail("--role is required.");
      const { rows } = await db.query<{ user_id: string }>(
        "update femicid.administrators set role = $2 where lower(email) = $1 returning user_id",
        [email, role],
      );
      if (!rows[0]) fail(`${email} is not an administrator.`);
      await audit("administrator.role_changed", rows[0].user_id, { role });
      console.log(`${email} now has the role ${role}.`);
      break;
    }
    case "deactivate": {
      const { rows } = await db.query<{ user_id: string }>(
        "update femicid.administrators set active = false where lower(email) = $1 returning user_id",
        [email],
      );
      if (!rows[0]) fail(`${email} is not an administrator.`);
      await audit("administrator.deactivated", rows[0].user_id, {});
      console.log(`${email} can no longer access the administration area.`);
      break;
    }
    case "reset-mfa": {
      const userId = await findUserId(email);
      if (!userId) fail(`No Supabase Auth user with e-mail ${email}.`);
      const { data, error } = await supabase.auth.admin.mfa.listFactors({ userId });
      if (error) fail(`Could not list factors: ${error.message}`);
      for (const factor of data.factors) {
        const { error: deleteError } = await supabase.auth.admin.mfa.deleteFactor({ id: factor.id, userId });
        if (deleteError) fail(`Could not remove a factor: ${deleteError.message}`);
      }
      await audit("administrator.mfa_reset", userId, { removedFactors: data.factors.length });
      console.log(`Removed ${data.factors.length} authenticator factor(s) for ${email}. A new one is set up at the next sign-in.`);
      break;
    }
    case "create-local": {
      const host = new URL(env("SUPABASE_URL")).hostname;
      if (host !== "127.0.0.1" && host !== "localhost") fail("create-local only works against a local Supabase stack.");
      const password = values.password;
      if (!password) fail("--password is required.");
      let userId = await findUserId(email);
      if (!userId) {
        const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
        if (error) fail(`Could not create user: ${error.message}`);
        userId = data.user.id;
      }
      await authorize(userId);
      console.log(`Local administrator ${email} (${role}) is ready. Sign in at /admin/conectare.`);
      break;
    }
    default:
      fail(`Unknown command "${command}".`);
  }
} finally {
  await db.end();
}
