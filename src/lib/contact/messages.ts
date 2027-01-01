import "server-only";
import { getPool, type Queryable } from "@/lib/db/pool";
import type { ContactMessage } from "./validation";

/** How long a message is kept, answered or not. /confidentialitate says the same. */
const KEPT_MONTHS = 12;

/**
 * The owner creates the table by hand in the hosted database
 * (docs/DATABASE.md). Until then the form says that it cannot send, and
 * nothing else may stop: neither the administration area nor the collection.
 */
export function isMissingTable(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "42P01";
}

export async function saveMessage({ email, message }: ContactMessage): Promise<void> {
  await getPool().query("insert into femicid.contact_messages (email, message) values ($1, $2)", [email, message]);
}

/** Called by every synchronization. */
export async function deleteOldMessages(db: Queryable): Promise<void> {
  try {
    await db.query("delete from femicid.contact_messages where created_at < now() - make_interval(months => $1)", [KEPT_MONTHS]);
  } catch (error) {
    if (!isMissingTable(error)) throw error;
  }
}
