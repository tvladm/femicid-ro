import type { Metadata } from "next";
import Link from "next/link";
import { BackfillForm, CancelBackfillButton } from "@/components/admin/ingestion/forms";
import { AdminPage, Alert, BUTTON, PageHeading, Section } from "@/components/admin/ui";
import { getDatasetSettings } from "@/lib/admin/settings";
import { requireAdmin } from "@/lib/auth/session";
import { formatRomanianDate, formatRomanianDateTime, todayInBucharest } from "@/lib/formatting/dates";
import { backfillEligibleCount, backfillSourceCount, listBackfillJobs, type BackfillJobItem } from "@/lib/ingestion/backfill";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Căutare istorică" };

const STATUS: Record<BackfillJobItem["status"], string> = {
  queued: "În așteptare",
  running: "În desfășurare",
  completed: "Încheiată",
  failed: "Oprită după erori",
  cancelled: "Oprită",
};

const KIND: Record<string, string> = { sitemap: "Sitemap", listing: "Pagini de listă", gdelt: "GDELT" };

export default async function BackfillPage() {
  await requireAdmin("admin");
  const today = todayInBucharest();
  const [jobs, eligible, total, settings] = await Promise.all([listBackfillJobs(), backfillEligibleCount(), backfillSourceCount(), getDatasetSettings()]);
  return (
    <AdminPage>
      <PageHeading
        title="Căutare istorică"
        lead="Caută în arhivele surselor active articole din anii trecuți. Căutarea avansează câțiva pași la fiecare sincronizare programată; articolele găsite sunt analizate, grupate pe incidente și apar în lista de verificare, ca și cele noi."
      />
      <Section
        title="Căutare nouă"
        description={
          <>
            Se folosesc sursele active de tip sitemap, pagini de listă și GDELT. Fluxurile RSS conțin doar articolele recente. GDELT acoperă aproximativ ultimele
            trei luni; pentru anii mai vechi contează sitemap-urile publicațiilor.
          </>
        }
      >
        {eligible === 0 && (
          <div className="mb-4">
            <Alert>
              Nu există nicio sursă nouă de căutat: sursele active cu sitemap sau pagini de listă au fost deja parcurse
              integral sau au o căutare în desfășurare. Pentru a le parcurge din nou (de exemplu după ce ați trecut filtrul pe
              „Larg”), bifați opțiunea de mai jos. Pentru alte publicații, activați surse din{" "}
              <Link href="/admin/surse" className={BUTTON.link}>
                lista de surse
              </Link>
              .
            </Alert>
          </div>
        )}
        <BackfillForm today={today} eligible={eligible} total={total} coverageStart={settings.coverageStart} />
      </Section>
      <Section title="Căutări">
        {jobs.length === 0 ? (
          <p className="text-[0.9375rem] text-muted">Nicio căutare pornită.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[60rem] border-collapse text-left text-[0.9375rem]">
              <caption className="sr-only">Căutări istorice</caption>
              <thead>
                <tr className="border-b border-line-strong text-[0.8125rem] text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">Sursa</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Perioada</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Stare</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Pași</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Adrese văzute</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Articole reținute</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">De analizat</th>
                  <th scope="col" className="py-2 font-medium">
                    <span className="sr-only">Acțiuni</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id} className="border-b border-line align-top">
                    <td className="py-2.5 pr-4">
                      {j.sourceName}
                      <span className="block text-[0.8125rem] text-muted">{KIND[j.sourceKind] ?? j.sourceKind}</span>
                    </td>
                    <td className="py-2.5 pr-4 text-[0.875rem] whitespace-nowrap text-ink-2">
                      {formatRomanianDate(j.fromDate)} – {formatRomanianDate(j.toDate)}
                    </td>
                    <td className="py-2.5 pr-4 text-[0.875rem]">
                      <span className={j.status === "failed" ? "text-burgundy" : "text-ink-2"}>{STATUS[j.status]}</span>
                      {j.lastError && <span className="block text-[0.8125rem] text-muted">{j.lastError}</span>}
                      {j.lastStepAt && <span className="block text-[0.8125rem] text-muted">Ultimul pas: {formatRomanianDateTime(j.lastStepAt)}</span>}
                    </td>
                    <td className="tabular py-2.5 pr-4 text-right text-ink-2">
                      {j.steps} / {j.maxSteps}
                      {j.pendingSitemaps ? <span className="block text-[0.8125rem] text-muted">{j.pendingSitemaps} fișiere rămase</span> : null}
                    </td>
                    <td className="tabular py-2.5 pr-4 text-right text-ink-2">{j.itemsSeen}</td>
                    <td className="tabular py-2.5 pr-4 text-right text-ink-2">{j.candidatesCreated}</td>
                    <td className="tabular py-2.5 pr-4 text-right text-ink-2">{j.queued}</td>
                    <td className="py-2.5 text-right">{(j.status === "queued" || j.status === "running") && <CancelBackfillButton id={j.id} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </AdminPage>
  );
}
