"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { writeAudit } from "@/lib/admin/audit";
import { getSiteUrl } from "@/lib/config/site";
import { getPool } from "@/lib/db/pool";
import { clientIp, consumeRateLimit } from "@/lib/auth/rate-limit";
import { ADMIN_PATHS, getAdminSession } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/auth/supabase";

/**
 * Sign-in flow Server Actions. Messages are deliberately generic (no account
 * enumeration) and every step is rate limited.
 */

export interface FormState {
  error?: string;
  message?: string;
  email?: string;
}

const WINDOW = 15 * 60;

/**
 * Attempts for one account are limited per visitor, with a far higher limit
 * for everybody together: otherwise anyone who knows the administrator's
 * address could keep them out with a few wrong passwords.
 */
async function accountAttempt(scope: string, email: string, ip: string, perVisitor: number, together: number, window: number): Promise<boolean> {
  return (
    (await consumeRateLimit(`${scope}:email-ip`, `${email} ${ip}`, perVisitor, window)) &&
    (await consumeRateLimit(`${scope}:email`, email, together, window))
  );
}

const TOO_MANY = "Prea multe încercări. Așteptați 15 minute, apoi încercați din nou.";

const credentials = z.object({
  email: z.email().max(320),
  password: z.string().min(1).max(200),
});

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  const email = String(formData.get("email") ?? "").slice(0, 320);
  if (!parsed.success) return { error: "Introduceți o adresă de e-mail validă și parola.", email };

  const ip = await clientIp();
  const allowed =
    (await consumeRateLimit("login:ip", ip, 30, WINDOW)) && (await accountAttempt("login", parsed.data.email, ip, 8, 100, WINDOW));
  if (!allowed) return { error: TOO_MANY, email };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Adresa de e-mail sau parola nu este corectă.", email };
  redirect(ADMIN_PATHS.home);
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect(ADMIN_PATHS.signIn);
}

export interface EnrollState extends FormState {
  factorId?: string;
  qrCode?: string;
  secret?: string;
}

/** Starts authenticator-app enrollment (removing abandoned, unverified attempts). */
export async function startEnrollment(): Promise<EnrollState> {
  const session = await getAdminSession();
  if (session.state !== "mfa_enroll") redirect(ADMIN_PATHS.home);

  const supabase = await createSupabaseServerClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const factor of factors?.all ?? []) {
    if (factor.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "femicid.ro",
    friendlyName: `Aplicație de autentificare ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error || !data) return { error: "Configurarea nu a putut fi pornită. Încercați din nou." };
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

const codeSchema = z.object({
  factorId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/),
});

async function verifyCode(factorId: string, code: string, userKey: string): Promise<string | null> {
  if (!(await consumeRateLimit("mfa:user", userKey, 10, WINDOW))) return TOO_MANY;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  return error ? "Codul nu este corect sau a expirat. Introduceți codul afișat acum în aplicație." : null;
}

export async function confirmEnrollment(prev: EnrollState, formData: FormData): Promise<EnrollState> {
  const session = await getAdminSession();
  if (session.state !== "mfa_enroll") redirect(ADMIN_PATHS.home);
  const parsed = codeSchema.safeParse({ factorId: formData.get("factorId"), code: String(formData.get("code") ?? "").replace(/\s/g, "") });
  if (!parsed.success) return { ...prev, error: "Introduceți codul de 6 cifre din aplicație." };

  const error = await verifyCode(parsed.data.factorId, parsed.data.code, session.email);
  if (error) return { ...prev, error };

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  await writeAudit(getPool(), { userId: data?.claims.sub ?? null, label: session.email }, {
    action: "administrator.mfa_enrolled",
    entityType: "administrator",
    entityId: data?.claims.sub ?? null,
  });
  redirect(ADMIN_PATHS.home);
}

export async function verifyMfa(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getAdminSession();
  if (session.state !== "mfa_verify") redirect(ADMIN_PATHS.home);
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "Introduceți codul de 6 cifre din aplicație." };

  const supabase = await createSupabaseServerClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp[0];
  if (!factor) redirect(ADMIN_PATHS.mfaEnroll);

  const error = await verifyCode(factor.id, code, session.email);
  if (error) return { error };
  const next = String(formData.get("next") ?? "");
  redirect(next === "/admin/parola-noua" ? next : ADMIN_PATHS.home);
}

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.email().max(320).safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Introduceți o adresă de e-mail validă." };
  const ip = await clientIp();
  const allowed =
    (await consumeRateLimit("reset:ip", ip, 10, 3600)) && (await accountAttempt("reset", parsed.data, ip, 3, 10, 3600));
  // Same answer whether or not the account exists, and when rate limited.
  if (allowed) {
    const supabase = await createSupabaseServerClient();
    const site = getSiteUrl();
    await supabase.auth.resetPasswordForEmail(parsed.data, {
      redirectTo: site ? new URL("/admin/auth/confirm", site).toString() : undefined,
    });
  }
  return {
    message:
      "Dacă adresa aparține unui cont de administrare, veți primi în scurt timp un e-mail cu un link de resetare. Linkul poate fi folosit o singură dată.",
  };
}

const confirmSchema = z.object({
  token_hash: z.string().min(10).max(200).regex(/^[A-Za-z0-9_-]+$/),
  type: z.enum(["invite", "recovery"]),
});

/** Verifies an invitation or recovery link. A POST, so link scanners cannot consume it. */
export async function confirmEmailLink(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = confirmSchema.safeParse({ token_hash: formData.get("token_hash"), type: formData.get("type") });
  if (!parsed.success) return { error: "Linkul nu este valid." };
  if (!(await consumeRateLimit("confirm:ip", await clientIp(), 20, WINDOW))) return { error: TOO_MANY };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: parsed.data.token_hash, type: parsed.data.type });
  if (error) return { error: "Linkul a expirat sau a fost deja folosit. Cereți un link nou." };
  redirect("/admin/parola-noua");
}

const passwordSchema = z
  .object({
    password: z
      .string()
      .min(12, "Parola trebuie să aibă cel puțin 12 caractere.")
      .max(200)
      .regex(/[a-z]/, "Parola trebuie să conțină o literă mică.")
      .regex(/[A-Z]/, "Parola trebuie să conțină o literă mare.")
      .regex(/\d/, "Parola trebuie să conțină o cifră."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Parolele nu coincid.", path: ["confirm"] });

export async function setNewPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getAdminSession();
  if (session.state === "signed_out") redirect(ADMIN_PATHS.signIn);
  if (session.state === "not_authorized") redirect(ADMIN_PATHS.denied);
  // An account that already uses an authenticator app must verify it first.
  if (session.state === "mfa_verify") redirect(`${ADMIN_PATHS.mfaVerify}?next=/admin/parola-noua`);

  const parsed = passwordSchema.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Parola nu este validă." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return {
      error:
        error.code === "weak_password"
          ? "Parola este prea slabă sau a apărut într-o scurgere de date cunoscută. Alegeți alta."
          : error.code === "same_password"
            ? "Parola nouă trebuie să fie diferită de cea veche."
            : "Parola nu a putut fi schimbată. Cereți un link nou și încercați din nou.",
    };
  }
  const { data } = await supabase.auth.getClaims();
  await writeAudit(getPool(), { userId: data?.claims.sub ?? null, label: data?.claims.email ?? "necunoscut" }, {
    action: "administrator.password_changed",
    entityType: "administrator",
    entityId: data?.claims.sub ?? null,
  });
  redirect(ADMIN_PATHS.home);
}
