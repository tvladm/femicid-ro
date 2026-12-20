import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { VerifyMfaForm } from "@/components/admin/auth/AuthForms";
import { SignOutButton } from "@/components/admin/SignOutButton";
import { AuthCard } from "@/components/admin/ui";
import { ADMIN_PATHS, getAdminSession } from "@/lib/auth/session";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Verificare" };

export default async function VerifyPage({ searchParams }: PageProps<"/admin/conectare/verificare">) {
  const session = await getAdminSession();
  if (session.state !== "mfa_verify") redirect(ADMIN_PATHS.home);
  const { next } = await searchParams;
  return (
    <AuthCard title="Verificare" lead="Introduceți codul din aplicația de autentificare." footer={<SignOutButton />}>
      <VerifyMfaForm next={next === "/admin/parola-noua" ? next : undefined} />
    </AuthCard>
  );
}
