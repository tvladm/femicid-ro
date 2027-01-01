import { z } from "zod";

/**
 * The form on /contact: what may be sent. Used by the page and by the Server
 * Action; the database repeats the limits
 * (supabase/migrations/20270101180000_contact_messages.sql).
 */

export const MESSAGE_MAX_LENGTH = 5000;
export const EMAIL_MAX_LENGTH = 254;

/**
 * A field that people never see. Programs that fill in every field give
 * themselves away. Its name must be one that browsers do not fill in from
 * somebody's address book.
 */
export const TRAP_FIELD = "subject";

export interface ContactMessage {
  /** Null unless the sender wants an answer. */
  email: string | null;
  message: string;
}

export type ContactErrors = Partial<Record<keyof ContactMessage, string>>;

/** Same line ends everywhere, without the control characters that the database refuses or nobody sees. */
function clean(value: unknown): string {
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim() : "";
}

const EMAIL_ERROR = "Verifică adresa de e-mail sau lasă câmpul gol.";

const schema = z.object({
  email: z.email(EMAIL_ERROR).max(EMAIL_MAX_LENGTH, EMAIL_ERROR).nullable(),
  message: z
    .string()
    .min(1, "Scrie mesajul.")
    .max(MESSAGE_MAX_LENGTH, `Mesajul poate avea cel mult ${new Intl.NumberFormat("ro-RO").format(MESSAGE_MAX_LENGTH)} de caractere.`),
});

export function parseContactForm(form: FormData): { ok: true; data: ContactMessage } | { ok: false; errors: ContactErrors } {
  const result = schema.safeParse({ email: clean(form.get("email")) || null, message: clean(form.get("message")) });
  if (result.success) return { ok: true, data: result.data };
  const errors: ContactErrors = {};
  for (const issue of result.error.issues) errors[issue.path[0] as keyof ContactErrors] ??= issue.message;
  return { ok: false, errors };
}
