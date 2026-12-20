import type { Metadata } from "next";
import Link from "next/link";
import { AuditList } from "@/components/admin/AuditList";
import { AdminPage, BUTTON, PageHeading } from "@/components/admin/ui";
import { AUDIT_PAGE_SIZE, listAudit } from "@/lib/admin/audit-read";
import { requireAdmin } from "@/lib/auth/session";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Jurnal" };

export default async function AuditPage({ searchParams }: PageProps<"/admin/jurnal">) {
  await requireAdmin();
  const { pagina } = await searchParams;
  const page = Math.max(1, Math.min(100_000, Number(pagina) || 1));
  const { entries, total } = await listAudit({ page });
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  return (
    <AdminPage narrow>
      <PageHeading
        title="Jurnal de activitate"
        lead="Înregistrarea acțiunilor administrative. Intrările nu pot fi modificate sau șterse din aplicație, iar baza de date respinge orice modificare a lor."
      />
      <div className="mt-6">
        <AuditList entries={entries} showCaseLinks />
      </div>
      {pages > 1 && (
        <nav aria-label="Paginare" className="mt-6 flex items-center gap-4 text-[0.9375rem]">
          {page > 1 ? <Link href={`/admin/jurnal?pagina=${page - 1}`} className={BUTTON.link}>← Mai noi</Link> : <span className="text-muted">← Mai noi</span>}
          <span className="text-ink-2">
            Pagina {page} din {pages}
          </span>
          {page < pages ? <Link href={`/admin/jurnal?pagina=${page + 1}`} className={BUTTON.link}>Mai vechi →</Link> : <span className="text-muted">Mai vechi →</span>}
        </nav>
      )}
    </AdminPage>
  );
}
