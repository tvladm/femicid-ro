import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EnrollMfaForm } from "@/components/admin/auth/AuthForms";
import { SignOutButton } from "@/components/admin/SignOutButton";
import { AuthCard } from "@/components/admin/ui";
import { ADMIN_PATHS, getAdminSession } from "@/lib/auth/session";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Autentificare în doi pași" };

export default async function EnrollPage() {
  const session = await getAdminSession();
  if (session.state !== "mfa_enroll") redirect(ADMIN_PATHS.home);
  return (
    <AuthCard
      title="Autentificare în doi pași"
      lead={
        <p>
          Pentru siguranța datelor, fiecare cont de administrare folosește, pe lângă parolă, un cod generat de o aplicație de autentificare
          de pe telefon. Configurarea durează un minut și se face o singură dată.
        </p>
      }
      footer={<SignOutButton />}
    >
      <EnrollMfaForm />
    </AuthCard>
  );
}
