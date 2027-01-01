import "server-only";
import pg from "pg";
import { databaseSsl } from "./ssl";

/**
 * PostgreSQL access for the server only.
 *
 * DATABASE_URL must use the least-privilege application role (a login role
 * that is a member of "femicid_app"; see docs/DATABASE.md), never the
 * "postgres" superuser or a Supabase service key. On Supabase, use the
 * connection pooler URL in transaction mode for serverless deployments.
 *
 * Every query is parameterized; never interpolate values into SQL text.
 */

const DATE_OID = 1082;

// Keep DATE columns as "YYYY-MM-DD" strings: stored calendar dates are never
// parsed into JavaScript Date objects (time zones would shift them).
const types = {
  getTypeParser(oid: number, format?: "text" | "binary") {
    if (oid === DATE_OID) return (value: string) => value;
    return pg.types.getTypeParser(oid, format);
  },
};

const globalForPool = globalThis as unknown as { femicidPool?: pg.Pool };

export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. It is required when FEMICID_DATA_SOURCE is database or database-demo.",
    );
  }
  return url;
}

export function getPool(): pg.Pool {
  if (!globalForPool.femicidPool) {
    const connectionString = getDatabaseUrl();
    globalForPool.femicidPool = new pg.Pool({
      connectionString,
      ssl: databaseSsl(connectionString),
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      // Abort runaway queries instead of holding connections.
      statement_timeout: 15_000,
      application_name: "femicid-ro",
      types,
    });
  }
  return globalForPool.femicidPool;
}

export type Queryable = Pick<pg.PoolClient, "query">;

/** Runs `fn` in a transaction; rolls back on any thrown error. */
export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
