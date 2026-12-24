import type { Metadata } from "next";
import Link from "next/link";
import { CandidateTable } from "@/components/admin/ingestion/CandidateTable";
import { AdminPage, Alert, BUTTON, CONTROL, PageHeading } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/session";
import { CANDIDATE_FILTERS, type CandidateFilterKey } from "@/lib/ingestion/labels";
import { CANDIDATE_PAGE_SIZE, candidateCounts, listCandidates } from "@/lib/ingestion/queries";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Articole descoperite" };

function single(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

const DECISION_MESSAGES: Record<string, string> = {
  publicat: "Cazul a fost publicat. Nu mai sunt articole de analizat.",
  "in-verificare": "Cazul a fost creat și așteaptă confirmarea unui al doilea administrator. Nu mai sunt articole de analizat.",
  adaugat: "Articolele au fost adăugate la cazul existent. Nu mai sunt articole de analizat.",
  respins: "Articolele au fost respinse. Nu mai sunt articole de analizat.",
};

export default async function CandidatesPage({ searchParams }: PageProps<"/admin/candidati">) {
  await requireAdmin();
  const params = await searchParams;
  const filterParam = single(params.statut);
  const filter: CandidateFilterKey = CANDIDATE_FILTERS.some((f) => f.key === filterParam) ? (filterParam as CandidateFilterKey) : "open";
  const q = single(params.q)?.slice(0, 200) ?? null;
  const page = Math.max(1, Math.min(10_000, Number(single(params.pagina)) || 1));
  const [{ items, total }, counts] = await Promise.all([listCandidates(filter, page, q), candidateCounts()]);
  const pages = Math.max(1, Math.ceil(total / CANDIDATE_PAGE_SIZE));
  const decision = single(params.mesaj);
  const decisionMessage = decision ? DECISION_MESSAGES[decision] : undefined;
  const decidedCase = single(params.caz);
  const countOf: Partial<Record<CandidateFilterKey, number>> = {
    open: counts.open,
    weak: counts.weak,
    needs_verification: counts.needs_verification,
    saved: counts.saved,
    likely_irrelevant: counts.likely_irrelevant,
    duplicates: counts.duplicates,
    queued: counts.queued,
    failed: counts.failed,
  };

  const href = (overrides: Record<string, string | null>) => {
    const sp = new URLSearchParams();
    const merged = { statut: filter === "open" ? null : filter, q, ...overrides };
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
    const s = sp.toString();
    return s ? `/admin/candidati?${s}` : "/admin/candidati";
  };

  return (
    <AdminPage>
      <PageHeading
        title="Articole descoperite"
        lead="Articole găsite automat sau importate. Analiza AI decide singură: publică femicidele, adaugă relatările ulterioare la cazul lor și respinge restul. Verificați periodic cazurile din „Aprobate”."
        actions={
          <Link href="/admin/import" className={BUTTON.secondary}>
            Importă un articol
          </Link>
        }
      />

      {decisionMessage && (
        <div className="mt-5">
          <Alert tone="success">
            {decisionMessage}{" "}
            {decidedCase && /^[0-9a-f-]{36}$/i.test(decidedCase) && (
              <Link href={`/admin/cazuri/${decidedCase}`} className="font-medium underline">
                Deschide cazul
              </Link>
            )}
          </Alert>
        </div>
      )}

      <nav aria-label="Statut" className="mt-6">
        <ul className="flex flex-wrap gap-x-5 gap-y-2 border-b border-line">
          {CANDIDATE_FILTERS.map((f) => (
            <li key={f.key}>
              <Link
                href={href({ statut: f.key === "open" ? null : f.key, pagina: null })}
                aria-current={filter === f.key ? "page" : undefined}
                className={`-mb-px inline-block border-b-2 pb-2 text-[0.9375rem] ${filter === f.key ? "border-burgundy font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
              >
                {f.label}
                {countOf[f.key] !== undefined && <span className="tabular ml-1.5 text-[0.8125rem] text-muted">{countOf[f.key]}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {filter === "weak" && (
        <p className="mt-5 max-w-3xl text-[0.9375rem] text-ink-2">
          Aici sunt articolele în care analiza automată a găsit doar termeni înrudiți (un deces, violență, o femeie menționată),
          fără o descriere clară a uciderii unei femei. Ele nu trebuie verificate pe rând: lista „De analizat” conține
          articolele cu semnale clare.
        </p>
      )}

      <form role="search" action="/admin/candidati" className="mt-5 flex flex-wrap items-end gap-3">
        {filter !== "open" && <input type="hidden" name="statut" value={filter} />}
        <div className="min-w-[16rem] flex-1">
          <label htmlFor="q" className="block text-[0.875rem] font-medium text-ink">
            Caută
          </label>
          <input id="q" name="q" type="search" defaultValue={q ?? ""} placeholder="Titlu, publicație sau adresă" className={`${CONTROL} mt-1.5 h-10`} />
        </div>
        <button type="submit" className={BUTTON.secondary}>
          Caută
        </button>
      </form>

      <p className="mt-5 text-[0.875rem] text-muted">
        {total} {total === 1 ? "articol" : "articole"} în selecție.
      </p>
      <div className="mt-2">
        <CandidateTable items={items} caption="Articole descoperite" />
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
