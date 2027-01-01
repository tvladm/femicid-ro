import "server-only";
import { actorLabel, type AdminUser } from "@/lib/auth/types";
import { isMissingTable } from "@/lib/contact/messages";
import { getPool, withTransaction, type Queryable } from "@/lib/db/pool";
import { writeAudit } from "./audit";
import { AdminError } from "./errors";

/** Messages sent from /contact, for /admin/mesaje. The journal never holds what they say. */

export interface AdminMessage {
  id: string;
  createdAt: Date;
  email: string | null;
  message: string;
  solvedAt: Date | null;
}

export const MESSAGE_PAGE_SIZE = 25;

export async function listMessages(solved: boolean, page: number): Promise<AdminMessage[]> {
  const { rows } = await getPool().query<{ id: string; created_at: Date; email: string | null; message: string; solved_at: Date | null }>(
    `select id, created_at, email, message, solved_at
       from femicid.contact_messages
      where (solved_at is not null) = $1
      order by created_at desc, id
      limit $2 offset $3`,
    [solved, MESSAGE_PAGE_SIZE, (page - 1) * MESSAGE_PAGE_SIZE],
  );
  return rows.map((r) => ({ id: r.id, createdAt: r.created_at, email: r.email, message: r.message, solvedAt: r.solved_at }));
}

/** How many messages are new and how many solved; null while the table does not exist. */
export async function countMessages(): Promise<{ new: number; solved: number } | null> {
  try {
    const { rows } = await getPool().query<{ new: string; solved: string }>(
      `select count(*) filter (where solved_at is null) as new, count(*) filter (where solved_at is not null) as solved
         from femicid.contact_messages`,
    );
    return { new: Number(rows[0].new), solved: Number(rows[0].solved) };
  } catch (error) {
    if (isMissingTable(error)) return null;
    throw error;
  }
}

async function changeMessage(admin: AdminUser, id: string, action: string, change: (db: Queryable) => Promise<{ rowCount: number | null }>): Promise<void> {
  await withTransaction(async (db) => {
    if (!(await change(db)).rowCount) throw new AdminError("Mesajul nu mai există. Reîncărcați pagina.");
    await writeAudit(db, { userId: admin.userId, label: actorLabel(admin) }, { action, entityType: "message", entityId: id });
  });
}

export async function setMessageSolved(admin: AdminUser, id: string, solved: boolean): Promise<void> {
  await changeMessage(admin, id, solved ? "message.solved" : "message.reopened", (db) =>
    db.query("update femicid.contact_messages set solved_at = case when $2 then coalesce(solved_at, now()) end where id = $1", [id, solved]),
  );
}

export async function deleteMessage(admin: AdminUser, id: string): Promise<void> {
  await changeMessage(admin, id, "message.deleted", (db) => db.query("delete from femicid.contact_messages where id = $1", [id]));
}
