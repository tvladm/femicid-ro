import type { Metadata } from "next";
import { ConfirmLinkForm } from "@/components/admin/auth/AuthForms";
import { Alert, AuthCard, TextLink } from "@/components/admin/ui";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Confirmare" };

/**
 * Landing page for invitation and password-recovery e-mails. The one-time
 * token is verified only when the person presses the button (a POST), so
 * e-mail security scanners that open links cannot consume it.
 */
export default async function ConfirmPage({ searchParams }: PageProps<"/admin/auth/confirm">) {
  const { token_hash: tokenHash, type } = await searchParams;
  const valid = typeof tokenHash === "string" && (type === "invite" || type === "recovery");
  return (
    <AuthCard
      title={type === "invite" ? "Invitație" : "Parolă nouă"}
      lead={
        type === "invite"
          ? "Ați fost invitat(ă) să administrați platforma. Continuați pentru a vă alege parola."
          : "Continuați pentru a alege o parolă nouă."
      }
      footer={<TextLink href="/admin/conectare">Înapoi la conectare</TextLink>}
    >
      {valid ? <ConfirmLinkForm tokenHash={tokenHash} type={type} /> : <Alert tone="error">Linkul nu este complet sau nu este valid.</Alert>}
    </AuthCard>
  );
}
