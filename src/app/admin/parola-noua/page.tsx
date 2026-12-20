import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NewPasswordForm } from "@/components/admin/auth/AuthForms";
import { AuthCard } from "@/components/admin/ui";
import { ADMIN_PATHS, getAdminSession } from "@/lib/auth/session";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Parolă nouă" };

export default async function NewPasswordPage() {
  const session = await getAdminSession();
  if (session.state === "signed_out") redirect(ADMIN_PATHS.signIn);
  if (session.state === "not_authorized") redirect(ADMIN_PATHS.denied);
  if (session.state === "mfa_verify") redirect(`${ADMIN_PATHS.mfaVerify}?next=/admin/parola-noua`);
  return (
    <AuthCard title="Parolă nouă" lead="Alegeți o parolă pe care nu o folosiți în altă parte.">
      <NewPasswordForm />
    </AuthCard>
  );
}
