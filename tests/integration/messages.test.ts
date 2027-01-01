import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminUser } from "@/lib/auth/types";
import { createAdministrator, createTestDatabase, type TestDatabase } from "./db";

let db: TestDatabase;
let editor: AdminUser;

// Modules that read DATABASE_URL are imported after the test database exists.
let contact: typeof import("@/lib/contact/messages");
let messages: typeof import("@/lib/admin/messages");
let pool: typeof import("@/lib/db/pool");

beforeAll(async () => {
  db = await createTestDatabase();
  process.env.DATABASE_URL = db.appUrl;
  contact = await import("@/lib/contact/messages");
  messages = await import("@/lib/admin/messages");
  pool = await import("@/lib/db/pool");
  editor = await createAdministrator(db, "editor");
});

afterAll(async () => {
  await pool?.getPool().end();
  await db?.drop();
});

const stored = async () => (await db.admin.query<{ message: string }>("select message from femicid.contact_messages order by message")).rows.map((r) => r.message);

describe("messages from the contact page", () => {
  it("are listed, solved, reopened and deleted, and the journal does not repeat them", async () => {
    await contact.saveMessage({ email: "ana@fictiv.test", message: "Lipsește un caz fictiv." });
    expect(await messages.countMessages()).toEqual({ new: 1, solved: 0 });
    const [message] = await messages.listMessages(false, 1);
    expect(message).toMatchObject({ email: "ana@fictiv.test", message: "Lipsește un caz fictiv.", solvedAt: null });

    await messages.setMessageSolved(editor, message.id, true);
    expect(await messages.listMessages(false, 1)).toEqual([]);
    expect(await messages.listMessages(true, 1)).toHaveLength(1);
    await messages.setMessageSolved(editor, message.id, false);
    expect(await messages.countMessages()).toEqual({ new: 1, solved: 0 });

    await messages.deleteMessage(editor, message.id);
    expect(await stored()).toEqual([]);
    await expect(messages.deleteMessage(editor, message.id)).rejects.toThrow(/nu mai există/);

    const { rows } = await db.admin.query("select action, entity_id, details from femicid.audit_logs where entity_type = 'message' order by id");
    expect(rows).toEqual(["message.solved", "message.reopened", "message.deleted"].map((action) => ({ action, entity_id: message.id, details: {} })));
  });

  it("cannot be changed by the website, and the database repeats the limits", async () => {
    await contact.saveMessage({ email: null, message: "Text fictiv" });
    await expect(pool.getPool().query("update femicid.contact_messages set message = 'altceva'")).rejects.toThrow(/permission denied/);
    await expect(contact.saveMessage({ email: null, message: "" })).rejects.toThrow(/check constraint/);
    await expect(contact.saveMessage({ email: null, message: "a".repeat(5001) })).rejects.toThrow(/check constraint/);
    await contact.saveMessage({ email: null, message: "ș".repeat(5000) });
    await db.admin.query("delete from femicid.contact_messages");
  });

  it("are deleted after twelve months, solved or not", async () => {
    await db.admin.query(`insert into femicid.contact_messages (message, created_at, solved_at) values
      ('vechi', now() - interval '12 months 1 day', null), ('vechi, rezolvat', now() - interval '13 months', now()), ('recent', now() - interval '11 months', null)`);
    await contact.deleteOldMessages(pool.getPool());
    expect(await stored()).toEqual(["recent"]);
  });

  it("do not stop the rest of the site while the table is missing", async () => {
    await db.admin.query("alter table femicid.contact_messages rename to contact_messages_absent");
    try {
      expect(await messages.countMessages()).toBeNull();
      await contact.deleteOldMessages(pool.getPool());
    } finally {
      await db.admin.query("alter table femicid.contact_messages_absent rename to contact_messages");
    }
  });
});
