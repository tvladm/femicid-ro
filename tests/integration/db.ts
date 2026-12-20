import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";

/**
 * Creates a fresh database with all migrations applied. On the local
 * Supabase stack the auth schema exists only in "postgres", so a minimal
 * auth.users stub stands in for it here (only its primary key is referenced).
 */

export const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const APP_ROLE = "femicid_web";
const APP_PASSWORD = process.env.TEST_APP_ROLE_PASSWORD ?? "femicid_web_local_only";

export interface TestDatabase {
  name: string;
  /** Superuser-level connection (setup and assertions only). */
  admin: pg.Client;
  /** Connection string for the least-privilege application role. */
  appUrl: string;
  drop(): Promise<void>;
}

function withDatabase(url: string, database: string, user?: { name: string; password: string }): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  if (user) {
    u.username = user.name;
    u.password = user.password;
  }
  return u.toString();
}

export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `femicid_test_${process.pid}_${Date.now()}`;
  const root = new pg.Client({ connectionString: ADMIN_URL });
  await root.connect();
  await root.query(`create database ${name}`);
  await root.end();

  const admin = new pg.Client({ connectionString: withDatabase(ADMIN_URL, name) });
  await admin.connect();
  await admin.query("create schema if not exists auth");
  await admin.query("create table if not exists auth.users (id uuid primary key, email text)");
  const dir = new URL("../../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await admin.query(readFileSync(new URL(file, dir), "utf8"));
  }
  await admin.query(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = '${APP_ROLE}') then
      create role ${APP_ROLE} login password '${APP_PASSWORD}' in role femicid_app;
    end if; end $$;`);

  return {
    name,
    admin,
    appUrl: withDatabase(ADMIN_URL, name, { name: APP_ROLE, password: APP_PASSWORD }),
    async drop() {
      await admin.end();
      const r = new pg.Client({ connectionString: ADMIN_URL });
      await r.connect();
      await r.query(`drop database if exists ${name} with (force)`);
      await r.end();
    },
  };
}

/** Inserts an auth user + administrator row and returns the AdminUser. */
export async function createAdministrator(db: TestDatabase, role: "admin" | "editor" = "admin") {
  const { rows } = await db.admin.query<{ id: string }>(
    "insert into auth.users (id, email) values (gen_random_uuid(), $1) returning id",
    [`${role}-${Math.random().toString(36).slice(2)}@femicid.test`],
  );
  const userId = rows[0].id;
  const email = `${role}@femicid.test`;
  await db.admin.query(
    "insert into femicid.administrators (user_id, email, display_name, role) values ($1, $2, $3, $4)",
    [userId, email, `Test ${role}`, role],
  );
  return { userId, email, displayName: `Test ${role}`, role };
}
