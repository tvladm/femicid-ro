import type { Metadata } from "next";
import { SignOutButton } from "@/components/admin/SignOutButton";
import { AuthCard, TextLink } from "@/components/admin/ui";
import { getAdminSession } from "@/lib/auth/session";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Acces refuzat" };

export default async function DeniedPage() {
  const session = await getAdminSession();
  const signedIn = session.state !== "signed_out";
  return (
    <AuthCard
      title="Acces refuzat"
      lead={
        session.state === "ok"
          ? "Contul dumneavoastră nu are permisiunea necesară pentru această pagină. Doar administratorii cu rol de administrator pot gestiona conturile și setările."
          : "Acest cont nu are acces la administrarea platformei sau a fost dezactivat. Dacă credeți că este o greșeală, contactați un administrator."
      }
      footer={session.state === "ok" ? <TextLink href="/admin">Înapoi la panou</TextLink> : signedIn ? <SignOutButton /> : <TextLink href="/admin/conectare">Conectare</TextLink>}
    >
      {null}
    </AuthCard>
  );
}
