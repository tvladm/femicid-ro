"use server";

import { clientIp, consumeRateLimit } from "@/lib/auth/rate-limit";
import { usesDatabase } from "@/lib/config/site";
import { saveMessage } from "@/lib/contact/messages";
import { TRAP_FIELD, parseContactForm, type ContactErrors } from "@/lib/contact/validation";

export interface SendResult {
  sent?: boolean;
  error?: string;
  fieldErrors?: ContactErrors;
}

const HOUR = 60 * 60;

/**
 * Receives the form on /contact. Anybody can call it, so everything is checked
 * here again and the number of messages is limited, for one connection and in
 * total. The messages are read in /admin/mesaje.
 */
export async function sendMessage(form: FormData): Promise<SendResult> {
  if (!usesDatabase()) return { error: "Versiune demonstrativă: mesajele nu se trimit." };
  if (form.get(TRAP_FIELD)) return { error: "Mesajul pare trimis de un program și nu a fost păstrat. Reîncarcă pagina și încearcă din nou." };
  const parsed = parseContactForm(form);
  if (!parsed.ok) return { fieldErrors: parsed.errors };
  try {
    const allowed =
      (await consumeRateLimit("contact:ip", await clientIp(), 10, HOUR)) && (await consumeRateLimit("contact:all", "all", 300, 24 * HOUR));
    if (!allowed) return { error: "Am primit prea multe mesaje într-un timp scurt. Încearcă din nou mai târziu." };
    await saveMessage(parsed.data);
    return { sent: true };
  } catch (error) {
    // Only the kind of error: the database's own text can repeat what the person wrote.
    console.error("Contact message not saved", (error as { code?: string }).code ?? (error as Error).name);
    return { error: "Mesajul nu a putut fi trimis. Încearcă din nou mai târziu." };
  }
}
