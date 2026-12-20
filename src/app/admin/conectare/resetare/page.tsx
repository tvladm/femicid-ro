import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/admin/auth/AuthForms";
import { AuthCard, TextLink } from "@/components/admin/ui";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Resetarea parolei" };

export default function ResetPage() {
  return (
    <AuthCard
      title="Resetarea parolei"
      lead="Introduceți adresa contului de administrare. Veți primi un link pentru alegerea unei parole noi."
      footer={<TextLink href="/admin/conectare">Înapoi la conectare</TextLink>}
    >
      <ResetPasswordForm />
    </AuthCard>
  );
}
