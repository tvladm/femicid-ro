import type { Metadata } from "next";
import { ImportBatchForm, ImportUrlForm } from "@/components/admin/ingestion/forms";
import { AdminPage, PageHeading, Section, TextLink } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/session";
import { MAX_BATCH } from "@/lib/ingestion/review";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Import articole" };

export default async function ImportPage() {
  await requireAdmin();
  return (
    <AdminPage narrow>
      <TextLink href="/admin/candidati">← Articole descoperite</TextLink>
      <div className="mt-3">
        <PageHeading
          title="Import articole"
          lead="Adăugați articole găsite manual sau arhive istorice. Adresele deja cunoscute nu sunt importate a doua oară; cele respinse de AI după reguli mai vechi sunt analizate din nou."
        />
      </div>
      <Section title="Un articol">
        <ImportUrlForm />
      </Section>
      <Section title="Mai multe articole (import istoric)">
        <ImportBatchForm max={MAX_BATCH} />
      </Section>
      <Section title="Ce se întâmplă cu articolul">
        <ul className="list-disc space-y-1.5 pl-5 text-[0.9375rem] leading-relaxed text-ink-2">
          <li>Pagina este descărcată doar dacă fișierul robots.txt al site-ului permite; conținutul cu acces restricționat nu este ocolit.</li>
          <li>Textul articolului este folosit doar temporar pentru analiză și nu este stocat. Se păstrează titlul, publicația, data, adresa și scurte citate ca dovezi.</li>
          <li>AI-ul completează datele și hotărăște: publică un caz nou, adaugă articolul la un caz existent sau îl respinge. Fără AI, decide un editor.</li>
        </ul>
      </Section>
    </AdminPage>
  );
}
