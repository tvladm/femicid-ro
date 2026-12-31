import type { Metadata } from "next";
import { CheckDuplicatesButton, IngestionSettingsForm, RequeueForAiButton, RunSyncButton } from "@/components/admin/ingestion/forms";
import { AdminPage, Alert, OpenMark, PageHeading, Section } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/session";
import { formatRomanianDateTime } from "@/lib/formatting/dates";
import { aiSetupState, getAnthropicConfig } from "@/lib/ingestion/anthropic";
import { priceFor } from "@/lib/ingestion/costs";
import { RUN_STATUS_LABELS, RUN_TRIGGER_LABELS } from "@/lib/ingestion/labels";
import { ingestionOverview, listRuns, queuedCount } from "@/lib/ingestion/queries";
import { aiReanalysisCount } from "@/lib/ingestion/review";

// Session-dependent page: always rendered per request.
export const instant = false;
// The duplicate check (a Server Action of this page) may take up to four minutes.
export const maxDuration = 300;

export const metadata: Metadata = { title: "Sincronizare" };

const usd = (value: number) =>
  new Intl.NumberFormat("ro-RO", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value);

export default async function SyncPage() {
  const admin = await requireAdmin();
  const [overview, runs, reanalysable, queued] = await Promise.all([ingestionOverview(), listRuns(20), aiReanalysisCount(), queuedCount()]);
  const { settings, spend } = overview;
  const setup = aiSetupState();
  const provider = setup === "ready" ? "anthropic" : "heuristic";
  const config = getAnthropicConfig();
  const priced = priceFor(config.model) !== null;
  const scheduleReady = (process.env.FEMICID_SYNC_SECRET?.trim().length ?? 0) >= 32;

  const aiStatus =
    setup === "off"
      ? "Dezactivată: nu este configurat un furnizor AI pe server. Articolele sunt analizate doar cu reguli automate, fără costuri. Dacă tocmai ați adăugat variabilele în Vercel, publicați din nou site-ul (Redeploy), ca să fie citite."
      : setup === "provider_value"
        ? "Dezactivată: variabila FEMICID_AI_PROVIDER lipsește pe server sau nu are valoarea „anthropic”. Corectați-o în Vercel și publicați din nou site-ul (Redeploy)."
        : setup === "missing_key"
          ? "Dezactivată: FEMICID_AI_PROVIDER este „anthropic”, dar variabila ANTHROPIC_API_KEY lipsește pe server sau este goală. Adăugați cheia în Vercel și publicați din nou site-ul (Redeploy)."
          : settings.aiMonthlyBudgetUsd <= 0
        ? `Furnizor configurat (${config.model}), dar bugetul lunar este 0, deci analiza AI este oprită.`
        : !priced
          ? `Furnizor configurat (${config.model}), dar prețul modelului nu este cunoscut, deci analiza AI nu poate respecta bugetul și este omisă.`
          : `Activă: ${config.model}, efort ${config.effort}. Buget lunar ${usd(settings.aiMonthlyBudgetUsd)}, cel mult ${settings.aiMaxCallsPerRun} apeluri pe rulare.`;

  const aiActive = setup === "ready" && settings.aiMonthlyBudgetUsd > 0 && priced;
  const perCall = spend.calls > 0 ? spend.usd / spend.calls : null;

  return (
    <AdminPage narrow>
      <PageHeading
        title="Sincronizare"
        lead={
          overview.lastSuccessfulRunAt
            ? `Ultima sincronizare reușită: ${formatRomanianDateTime(overview.lastSuccessfulRunAt)}.`
            : "Nicio sincronizare reușită până acum."
        }
      />

      <Section title="Stare">
        <dl className="divide-y divide-line border-y border-line text-[0.9375rem]">
          <div className="grid gap-1 py-3 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4">
            <dt className="text-muted">Analiză AI</dt>
            <dd className="text-ink">{aiStatus}</dd>
          </div>
          <div className="grid gap-1 py-3 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4">
            <dt className="text-muted">Cost AI estimat luna aceasta</dt>
            <dd className="tabular text-ink">
              {usd(spend.usd)} ({spend.calls} {spend.calls === 1 ? "apel" : "apeluri"})
            </dd>
          </div>
          <div className="grid gap-1 py-3 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4">
            <dt className="text-muted">Sincronizare programată</dt>
            <dd className="text-ink">
              {settings.scheduleEnabled ? "Activă" : "Oprită"} ·{" "}
              {scheduleReady
                ? "punctul de acces /api/sync este configurat"
                : "punctul de acces /api/sync nu este configurat (lipsește FEMICID_SYNC_SECRET)"}
            </dd>
          </div>
        </dl>
      </Section>

      <Section title="Sincronizare manuală" description="Verifică sursele care au ajuns la termen și analizează articolele din coadă, în limitele de mai jos.">
        <RunSyncButton />
      </Section>

      {admin.role === "admin" && aiActive && (
        <Section
          title="Analiză AI pentru articolele existente"
          description={`AI-ul analizează toate articolele și decide singur: publică femicidele, adaugă relatările ulterioare la cazul lor și respinge restul. Articolele sortate doar cu reguli („De analizat”, „Semnale slabe”, „Probabil irelevante”) sunt trimise singure la AI la fiecare rulare, cât timp bugetul permite; butonul de mai jos le trimite pe toate imediat. Cele marcate de un editor nu sunt atinse.${
            perCall ? ` Cost estimat: aproximativ ${usd(perCall * reanalysable)} (media apelurilor de luna aceasta), în limita bugetului lunar.` : " Costul rămâne în limita bugetului lunar."
          }`}
        >
          <RequeueForAiButton count={reanalysable} />
        </Section>
      )}

      {admin.role === "admin" && aiActive && (
        <Section
          title="Duplicate între cazurile publicate"
          description="AI-ul primește toate cazurile publicate, întâi pe județe, apoi pe toate odată, și le caută pe cele care par același incident. Pentru ele primește toate articolele, recitite de pe site-urile de știri unde se poate, hotărăște care descriu aceeași crimă și alege articolul care rămâne (între articole la fel de bune contează ordinea publicațiilor). Celelalte sunt unite cu el și nu mai apar pe site (rămân în baza de date și în jurnal). Un articol ales de dumneavoastră ca sursă principală rămâne. Cazurile în care nu s-a schimbat nimic de la ultima verificare sunt sărite. O verificare completă costă de obicei sub 50 de cenți, în limita bugetului lunar."
        >
          {queued > 0 && (
            <p className="mb-3 text-[0.9375rem] text-ink-2">
              Mai sunt {queued.toLocaleString("ro-RO")} articole în coadă. Cazurile lor nu sunt încă publicate, așa că rulați verificarea (din nou) după ce
              coada se golește.
            </p>
          )}
          <CheckDuplicatesButton />
        </Section>
      )}

      {admin.role === "admin" ? (
        <Section title="Limite de procesare">
          <IngestionSettingsForm
            aiConfigured={provider === "anthropic"}
            initial={{
              scheduleEnabled: settings.scheduleEnabled,
              aiMonthlyBudgetUsd: settings.aiMonthlyBudgetUsd,
              aiMaxCallsPerRun: settings.aiMaxCallsPerRun,
              maxFetchesPerRun: settings.maxFetchesPerRun,
              minHostIntervalSeconds: settings.minHostIntervalSeconds,
              discoveryFilter: settings.discoveryFilter,
              maxBackfillStepsPerRun: settings.maxBackfillStepsPerRun,
            }}
          />
        </Section>
      ) : (
        <Section title="Limite de procesare">
          <Alert>Doar administratorii pot schimba limitele și bugetul.</Alert>
        </Section>
      )}

      <Section title="Rulări recente">
        {runs.length === 0 ? (
          <p className="text-[0.9375rem] text-muted">Nicio rulare.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {runs.map((r) => (
              <li key={r.id} className="py-3 text-[0.9375rem]">
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-6 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0">
                      <span className="text-ink">{formatRomanianDateTime(r.startedAt)}</span>{" "}
                      <span className="text-ink-2">
                        · {RUN_TRIGGER_LABELS[r.trigger]}
                        {r.triggeredByName ? ` (${r.triggeredByName})` : ""} · {RUN_STATUS_LABELS[r.status]}
                      </span>
                      <span className="block text-[0.875rem] text-muted">
                        Surse: {r.sourcesChecked} · articole noi: {r.candidatesCreated} · analizate: {r.candidatesAnalyzed} · apeluri AI: {r.aiCalls} (
                        {usd(r.estimatedCostUsd)}) · erori: {r.failures}
                      </span>
                    </span>
                    <OpenMark />
                  </summary>
                  {r.log.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-[0.875rem]">
                      {r.log.map((l, i) => (
                        <li key={i} className={l.level === "info" ? "text-ink-2" : "text-accent"}>
                          {l.message}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-[0.875rem] text-muted">Fără mesaje.</p>
                  )}
                </details>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </AdminPage>
  );
}
