import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/admin/auth/AuthForms";
import { AuthCard, TextLink } from "@/components/admin/ui";
import { ADMIN_PATHS, getAdminSession } from "@/lib/auth/session";

export const instant = false;
export const metadata: Metadata = { title: "Conectare" };

export default async function SignInPage() {
  const session = await getAdminSession();
  if (session.state !== "signed_out") redirect(ADMIN_PATHS.home);
  return (
    <AuthCard
      title="Conectare"
      lead="Zonă rezervată administratorilor platformei. Conturile sunt create doar prin invitație."
      footer={<TextLink href="/admin/conectare/resetare">Ați uitat parola?</TextLink>}
    >
      <SignInForm />
    </AuthCard>
  );
}
