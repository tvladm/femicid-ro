import type { Metadata } from "next";
import Link from "next/link";
import { CaseTable } from "@/components/admin/CaseTable";
import { FlashMessage } from "@/components/admin/FlashMessage";
import { AdminPage, BUTTON, CONTROL, PageHeading } from "@/components/admin/ui";
import { ADMIN_PAGE_SIZE, listCases, NO_COUNTY, type CaseListQuery } from "@/lib/admin/cases";
import { WORKFLOW_STATUS_LABELS } from "@/lib/admin/workflow";
import { WORKFLOW_STATUSES, type WorkflowStatus } from "@/lib/admin/validation";
import { requireAdmin } from "@/lib/auth/session";
import { COUNTIES_BY_NAME, COUNTY_CODES } from "@/lib/geography/counties";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Cazuri" };

const TABS: { key: CaseListQuery["status"]; label: string }[] = [
  { key: "active", label: "Toate" },
  ...WORKFLOW_STATUSES.map((s) => ({ key: s, label: WORKFLOW_STATUS_LABELS[s] })),
];

function single(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export default async function AdminCasesPage({ searchParams }: PageProps<"/admin/cazuri">) {
  await requireAdmin();
  const params = await searchParams;
  const statusParam = single(params.statut);
  const status: CaseListQuery["status"] = (WORKFLOW_STATUSES as readonly string[]).includes(statusParam ?? "") ? (statusParam as WorkflowStatus) : "active";
  const countyParam = single(params.judet);
  const county = countyParam && (countyParam === NO_COUNTY || (COUNTY_CODES as readonly string[]).includes(countyParam)) ? countyParam : null;
  const q = single(params.q)?.slice(0, 200) ?? null;
  const page = Math.max(1, Math.min(10_000, Number(single(params.pagina)) || 1));
  const { items, total } = await listCases({ status, county, q, page });
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));

  const href = (overrides: Record<string, string | null>) => {
    const sp = new URLSearchParams();
    const merged = { statut: status === "active" ? null : status, judet: county, q, ...overrides };
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
    const s = sp.toString();
    return s ? `/admin/cazuri?${s}` : "/admin/cazuri";
  };

  return (
    <AdminPage>
      <PageHeading
        title="Cazuri"
        lead={`${total} ${total === 1 ? "caz" : "cazuri"} în selecție.`}
        actions={
          <div className="flex flex-wrap gap-3">
            <a href="/admin/cazuri/descarca" download className={BUTTON.secondary}>
              Descarcă lista (CSV)
            </a>
            <Link href="/admin/cazuri/nou" className={BUTTON.primary}>
              Caz nou
            </Link>
          </div>
        }
      />
      {single(params.mesaj) === "sters" && (
        <div className="mt-5">
          <FlashMessage message="Ciorna a fost ștearsă." />
        </div>
      )}

      <nav aria-label="Statut" className="mt-6">
        <ul className="flex flex-wrap gap-x-5 gap-y-2 border-b border-line">
          {TABS.map((t) => (
            <li key={t.key}>
              <Link
                href={href({ statut: t.key === "active" ? null : t.key, pagina: null })}
                aria-current={status === t.key ? "page" : undefined}
                className={`-mb-px inline-block border-b-2 pb-2 text-[0.9375rem] ${status === t.key ? "border-burgundy font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <form role="search" action="/admin/cazuri" className="mt-5 flex flex-wrap items-end gap-3">
        {status !== "active" && <input type="hidden" name="statut" value={status ?? ""} />}
        <div className="min-w-[16rem] flex-1">
          <label htmlFor="q" className="block text-[0.875rem] font-medium text-ink">
            Caută
          </label>
          <input id="q" name="q" type="search" defaultValue={q ?? ""} placeholder="Titlu, localitate, publicație, adresă sau identificator" className={`${CONTROL} mt-1.5 h-10`} />
        </div>
        <div className="w-56">
          <label htmlFor="judet" className="block text-[0.875rem] font-medium text-ink">
            Județ
          </label>
          <select id="judet" name="judet" defaultValue={county ?? ""} className={`${CONTROL} mt-1.5 h-10`}>
            <option value="">Toate</option>
            <option value={NO_COUNTY}>Fără județ</option>
            {COUNTIES_BY_NAME.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={BUTTON.secondary}>
          Filtrează
        </button>
      </form>

      <div className="mt-6">
        <CaseTable items={items} caption="Lista cazurilor" />
      </div>

      {pages > 1 && (
        <nav aria-label="Paginare" className="mt-6 flex items-center gap-4 text-[0.9375rem]">
          {page > 1 ? <Link href={href({ pagina: String(page - 1) })} className={BUTTON.link}>← Anterioare</Link> : <span className="text-muted">← Anterioare</span>}
          <span className="text-ink-2">
            Pagina {page} din {pages}
          </span>
          {page < pages ? <Link href={href({ pagina: String(page + 1) })} className={BUTTON.link}>Următoare →</Link> : <span className="text-muted">Următoare →</span>}
        </nav>
      )}
    </AdminPage>
  );
}
