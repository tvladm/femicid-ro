/**
 * FEMICID_ADMIN_MFA controls whether administrators must use an
 * authenticator app (TOTP) in addition to their password.
 *
 * - unset or "required" (default): every account sets up the authenticator on
 *   first sign-in, and every admin page and action needs an aal2 session.
 * - "off" (the owner's decision, 20 December 2026): password only. Accounts
 *   that have already set up an authenticator keep being asked for its code,
 *   so nobody loses protection they chose.
 */

export type AdminMfaMode = "required" | "off";

export function getAdminMfaMode(env: Record<string, string | undefined> = process.env): AdminMfaMode {
  const raw = env.FEMICID_ADMIN_MFA?.trim();
  if (!raw || raw === "required") return "required";
  if (raw === "off") return "off";
  throw new Error(`Unsupported FEMICID_ADMIN_MFA "${raw}". Supported: required, off.`);
}

export type SignInStep = "ok" | "mfa_verify" | "mfa_enroll";

/**
 * Which step an authorized administrator is at. `aal` comes from the verified
 * access token; `verifiedFactors` is the number of verified TOTP factors on
 * the account (from the Auth server).
 */
export function signInStep(aal: unknown, verifiedFactors: number, mode: AdminMfaMode): SignInStep {
  if (aal === "aal2") return "ok";
  if (verifiedFactors > 0) return "mfa_verify";
  return mode === "off" ? "ok" : "mfa_enroll";
}
