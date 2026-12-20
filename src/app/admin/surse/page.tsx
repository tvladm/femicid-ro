import type { Metadata } from "next";
import Link from "next/link";
import { FlashMessage } from "@/components/admin/FlashMessage";
import { EnableSourcesForm } from "@/components/admin/ingestion/forms";
import { AdminPage, Alert, BUTTON, PageHeading, Section } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/session";
import { formatRomanianDateTime } from "@/lib/formatting/dates";
import { getCounty, isCountyCode } from "@/lib/geography/counties";
import { listSources, type SourceListItem } from "@/lib/ingestion/queries";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Surse monitorizate" };

const MESSAGES: Record<string, string> = {
  adaugata: "Sursa a fost adăugată.",
  salvata: "Sursa a fost salvată.",
  stearsa: "Sursa a fost ștearsă.",
};

const KIND_LABELS: Record<SourceListItem["kind"], string> = {
  rss: "Flux RSS",
  sitemap: "Sitemap",
  listing: "Pagină de listă",
  gdelt: "Căutare GDELT",
};

function scopeLabel(s: SourceListItem): string {
  if (s.scope === "regional") return s.countyCode && isCountyCode(s.countyCode) ? `Regională · ${getCounty(s.countyCode).name}` : "Regională";
  return { national: "Națională", official: "Oficială", search: "Căutare", regional: "Regională" }[s.scope];
}

export default async function SourcesPage({ searchParams }: PageProps<"/admin/surse">) {
  await requireAdmin("admin");
  const [sources, sp] = await Promise.all([listSources(), searchParams]);
  const message = typeof sp.mesaj === "string" ? MESSAGES[sp.mesaj] : undefined;
  const disabled = sources.filter((s) => !s.enabled).length;
  const disabledNational = sources.filter((s) => !s.enabled && s.scope === "national").length;
  const active = sources.length - disabled;
  return (
    <AdminPage>
      <PageHeading
        title="Surse monitorizate"
        lead="Fluxuri RSS, sitemap-uri, pagini de listă și căutarea GDELT. Din fiecare sursă se rețin doar articolele care par să descrie uciderea unei femei; acestea sunt apoi descărcate și analizate automat."
        actions={
          <>
            <Link href="/admin/surse/catalog" className={BUTTON.secondary}>
              Catalogul de surse
            </Link>
            <Link href="/admin/surse/noua" className={BUTTON.primary}>
              Adaugă o sursă
            </Link>
          </>
        }
      />
      <div className="mt-5 grid gap-4">
        {message && <FlashMessage message={message} />}
        {sources.length === 0 && (
          <Alert>
            Nicio sursă configurată. Porniți din <Link href="/admin/surse/catalog" className={BUTTON.link}>catalogul de surse</Link> (publicații naționale,
            regionale și inspectoratele de poliție) sau adăugați un site anume. Sursele sunt create inactive până confirmați că termenii publicațiilor permit
            utilizarea.
          </Alert>
        )}
      </div>
      {disabled > 0 && (
        <Section
          title="Activare"
          description={`${active} ${active === 1 ? "sursă activă" : "surse active"}, ${disabled} ${disabled === 1 ? "inactivă" : "inactive"}. Sursele inactive nu sunt verificate.`}
        >
          <EnableSourcesForm disabled={disabled} disabledNational={disabledNational} />
        </Section>
      )}
      {sources.length > 0 && (
        <div className="mt-8 overflow-x-auto">
          <table className="w-full min-w-[64rem] border-collapse text-left text-[0.9375rem]">
            <caption className="sr-only">Surse monitorizate</caption>
            <thead>
              <tr className="border-b border-line-strong text-[0.8125rem] text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">Sursa</th>
                <th scope="col" className="py-2 pr-4 font-medium">Tip</th>
                <th scope="col" className="py-2 pr-4 font-medium">Stare</th>
                <th scope="col" className="py-2 pr-4 font-medium">Ultima verificare reușită</th>
                <th scope="col" className="py-2 pr-4 font-medium">Următoarea verificare</th>
                <th scope="col" className="py-2 text-right font-medium">Articole</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.id} className="border-b border-line align-top">
                  <td className="py-2.5 pr-4">
                    <Link href={`/admin/surse/${s.id}`} className="text-ink underline-offset-4 hover:underline">
                      {s.name}
                    </Link>
                    <span className="block text-[0.8125rem] break-all text-muted">{s.kind === "gdelt" ? s.searchQuery : s.feedUrl}</span>
                  </td>
                  <td className="py-2.5 pr-4 text-[0.875rem] text-ink-2">
                    {KIND_LABELS[s.kind]}
                    <span className="block text-[0.8125rem] text-muted">{scopeLabel(s)}</span>
                  </td>
                  <td className="py-2.5 pr-4 text-[0.875rem]">
                    {!s.enabled ? (
                      <span className="text-muted">Inactivă</span>
                    ) : s.lastError ? (
                      <span className="text-burgundy">
                        Eroare{s.consecutiveFailures > 1 ? ` (${s.consecutiveFailures} la rând)` : ""}: {s.lastError}
                      </span>
                    ) : s.monitor ? (
                      <span className="text-ink-2">Activă</span>
                    ) : (
                      <span className="text-ink-2">Doar pentru arhivă</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-4 text-[0.875rem] whitespace-nowrap text-ink-2">{s.lastSuccessAt ? formatRomanianDateTime(s.lastSuccessAt) : "—"}</td>
                  <td className="py-2.5 pr-4 text-[0.875rem] whitespace-nowrap text-ink-2">
                    {s.enabled && s.monitor ? (s.nextCheckAt ? formatRomanianDateTime(s.nextCheckAt) : "la următoarea sincronizare") : "—"}
                  </td>
                  <td className="tabular py-2.5 text-right text-ink-2">{s.candidates}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminPage>
  );
}
