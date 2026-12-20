import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { getAdminMfaMode, signInStep } from "@/lib/config/admin-mfa";
import { getPool } from "@/lib/db/pool";
import { createSupabaseServerClient } from "./supabase";
import type { AdminRole, AdminUser } from "./types";

/**
 * Data Access Layer for administrator identity and authorization.
 *
 * Authentication: Supabase Auth (password + authenticator app, unless
 * FEMICID_ADMIN_MFA=off; see src/lib/config/admin-mfa.ts). The access token
 * is verified with getClaims() on every request.
 * Authorization: an active row in femicid.administrators for the user, and
 * an aal2 session (second factor verified) whenever the authenticator is
 * required or the account has one. Both are re-checked in every admin page
 * AND every Server Action; nothing trusts the client.
 */

export { actorLabel, type AdminRole, type AdminUser } from "./types";

export type AdminSession =
  | { state: "signed_out" }
  | { state: "not_authorized"; email: string | null }
  | { state: "mfa_enroll"; email: string }
  | { state: "mfa_verify"; email: string }
  | { state: "ok"; admin: AdminUser };

interface AdministratorRow {
  user_id: string;
  email: string;
  display_name: string;
  role: AdminRole;
}

async function findActiveAdministrator(userId: string): Promise<AdministratorRow | null> {
  const { rows } = await getPool().query<AdministratorRow>(
    "select user_id, email, display_name, role from femicid.administrators where user_id = $1 and active",
    [userId],
  );
  return rows[0] ?? null;
}

/** The current request's administrator session (memoized per request). */
export const getAdminSession = cache(async (): Promise<AdminSession> => {
  // Always evaluated per request (token expiry depends on the clock).
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return { state: "signed_out" };

  const email = typeof claims.email === "string" ? claims.email : null;
  const row = await findActiveAdministrator(claims.sub);
  if (!row) return { state: "not_authorized", email };

  // claims.aal comes from the verified token; the factor list (fetched from
  // the Auth server, not read from the cookie) only decides whether to offer
  // enrollment or verification.
  if (claims.aal !== "aal2") {
    const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
    // If the factor list cannot be read, never fall through to "ok".
    if (factorsError) return { state: "mfa_verify", email: row.email };
    const step = signInStep(claims.aal, factors?.totp.length ?? 0, getAdminMfaMode());
    if (step !== "ok") return { state: step, email: row.email };
  }

  return {
    state: "ok",
    admin: { userId: row.user_id, email: row.email, displayName: row.display_name, role: row.role },
  };
});

export const ADMIN_PATHS = {
  signIn: "/admin/conectare",
  mfaEnroll: "/admin/conectare/configurare",
  mfaVerify: "/admin/conectare/verificare",
  denied: "/admin/acces-refuzat",
  home: "/admin",
} as const;

/**
 * Returns the signed-in administrator or redirects to the right step of the
 * sign-in flow. `role: "admin"` restricts to administrators who manage
 * accounts and settings; "editor" (default) allows every active account.
 */
export async function requireAdmin(role: AdminRole = "editor"): Promise<AdminUser> {
  const session = await getAdminSession();
  switch (session.state) {
    case "signed_out":
      redirect(ADMIN_PATHS.signIn);
    case "not_authorized":
      redirect(ADMIN_PATHS.denied);
    case "mfa_enroll":
      redirect(ADMIN_PATHS.mfaEnroll);
    case "mfa_verify":
      redirect(ADMIN_PATHS.mfaVerify);
    case "ok":
      if (role === "admin" && session.admin.role !== "admin") redirect(ADMIN_PATHS.denied);
      return session.admin;
  }
}
