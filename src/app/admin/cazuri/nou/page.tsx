import type { Metadata } from "next";
import { CaseForm } from "@/components/admin/CaseForm";
import { AdminPage, PageHeading, TextLink } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/config/site";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Caz nou" };

export default async function NewCasePage() {
  await requireAdmin();
  return (
    <AdminPage narrow>
      <TextLink href="/admin/cazuri">← Cazuri</TextLink>
      <div className="mt-3">
        <PageHeading
          title="Caz nou"
          lead="Un caz corespunde unui singur incident, indiferent câte articole îl relatează. Completați doar ce afirmă sursele; restul rămâne necunoscut."
        />
      </div>
      <div className="mt-8">
        <CaseForm mode="create" allowDemoUrls={isDemoMode()} />
      </div>
    </AdminPage>
  );
}
