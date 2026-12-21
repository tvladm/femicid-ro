import type { Metadata } from "next";
import Link from "next/link";
import { AuditList } from "@/components/admin/AuditList";
import { CaseTable } from "@/components/admin/CaseTable";
import { AdminPage, Alert, BUTTON, PageHeading, Section } from "@/components/admin/ui";
import { listAudit } from "@/lib/admin/audit-read";
import { listCases, statusCounts } from "@/lib/admin/cases";
import { getDatasetSettings } from "@/lib/admin/settings";
import { WORKFLOW_STATUS_LABELS } from "@/lib/admin/workflow";
import { WORKFLOW_STATUSES } from "@/lib/admin/validation";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminMfaMode } from "@/lib/config/admin-mfa";
import { PREVIEW_HOURS, previewSecret } from "@/lib/config/preview";
import { getSiteMode } from "@/lib/config/site-mode";
import { startSitePreview, stopSitePreview } from "./preview-actions";
import { formatNumber } from "@/lib/formatting/plural";
import { formatRomanianDateTime } from "@/lib/formatting/dates";
import { candidateCounts, ingestionOverview } from "@/lib/ingestion/queries";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Panou" };

export default async function AdminOverview() {
  const admin = await requireAdmin();
  const [counts, inReview, published, audit, settings, candidates, ingestion] = await Promise.all([
    statusCounts(),
    listCases({ status: "in_review", county: null, q: null, page: 1 }),
    listCases({ status: "published", county: null, q: null, page: 1 }),
    listAudit({ pageSize: 12 }),
    getDatasetSettings(),
    candidateCounts(),
    ingestionOverview(),
  ]);
  const usd = new Intl.NumberFormat("ro-RO", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const discovery = [
    { label: "De analizat", value: candidates.open, href: "/admin/candidati" },
    { label: "Posibile duplicate", value: candidates.duplicates, href: "/admin/candidati?statut=duplicates" },
    { label: "În coadă", value: candidates.queued, href: "/admin/candidati?statut=queued" },
    { label: "Eșuate", value: candidates.failed, href: "/admin/candidati?statut=failed" },
    { label: "Respinse", value: candidates.rejected, href: "/admin/candidati?statut=rejected" },
  ];

  return (
    <AdminPage>
      <PageHeading
        title="Panou de administrare"
        lead={
          settings.publicDataChangedAt
            ? `Ultima modificare a datelor publice: ${formatRomanianDateTime(settings.publicDataChangedAt)}.`
            : "Datele publice nu au fost încă modificate."
        }
        actions={
          <Link href="/admin/cazuri/nou" className={BUTTON.primary}>
            Caz nou
          </Link>
        }
      />

      {getAdminMfaMode() === "off" && (
        <div className="mt-6">
          <Alert tone="info">
            Autentificarea în doi pași este dezactivată: conturile de administrare se conectează doar cu parola. Folosiți o
            parolă lungă, unică pentru acest site.
          </Alert>
        </div>
      )}
      {getSiteMode() === "private" && (
        <div className="mt-6">
          <Alert tone="info">
            Site-ul public este închis (mod privat): vizitatorii văd doar pagina „Platforma este în pregătire”. Colectarea și
            verificarea funcționează normal; cazurile aprobate devin vizibile după deschiderea site-ului.
          </Alert>
          {previewSecret() && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <form action={startSitePreview}>
                <button type="submit" className={BUTTON.secondary}>
                  Vezi site-ul public (doar pe acest dispozitiv)
                </button>
              </form>
              <form action={stopSitePreview}>
                <button type="submit" className={BUTTON.link}>
                  Închide previzualizarea
                </button>
              </form>
              <p className="w-full text-[0.875rem] text-muted">
                Previzualizarea arată harta, arhiva și statisticile cu cazurile publicate, doar în acest browser, timp de{" "}
                {PREVIEW_HOURS} ore. Vizitatorii văd în continuare pagina „în pregătire”.
              </p>
            </div>
          )}
        </div>
      )}

      {!settings.coverageStart && (
        <div className="mt-6">
          <Alert tone="error">
            Data de început a monitorizării nu este setată, așa că site-ul public nu poate fi generat din baza de date.{" "}
            {admin.role === "admin" ? (
              <Link href="/admin/setari" className="font-medium underline">
                Setați-o acum
              </Link>
            ) : (
              "Un administrator trebuie să o seteze."
            )}
          </Alert>
        </div>
      )}

      <Section title="Cazuri după statut">
        <dl className="grid grid-cols-2 border-y border-line sm:grid-cols-5">
          {WORKFLOW_STATUSES.map((s) => (
            <div key={s} className="border-line px-1 py-3 sm:border-r sm:px-4 sm:first:pl-0 sm:last:border-r-0">
              <dt className="text-[0.8125rem] text-muted">{WORKFLOW_STATUS_LABELS[s]}</dt>
              <dd className="mt-0.5">
                <Link href={`/admin/cazuri?statut=${s}`} className="tabular font-serif text-[1.75rem] text-ink hover:text-burgundy">
                  {formatNumber(counts[s])}
                </Link>
              </dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section
        title="Articole descoperite"
        description={
          <>
            {ingestion.lastSuccessfulRunAt
              ? `Ultima sincronizare reușită: ${formatRomanianDateTime(ingestion.lastSuccessfulRunAt)}.`
              : "Nicio sincronizare reușită până acum."}{" "}
            Cost AI estimat luna aceasta: {usd.format(ingestion.spend.usd)}.{" "}
            <Link href="/admin/sincronizare" className="underline underline-offset-4">
              Sincronizare
            </Link>
          </>
        }
      >
        <dl className="grid grid-cols-2 border-y border-line sm:grid-cols-5">
          {discovery.map((d) => (
            <div key={d.label} className="border-line px-1 py-3 sm:border-r sm:px-4 sm:first:pl-0 sm:last:border-r-0">
              <dt className="text-[0.8125rem] text-muted">{d.label}</dt>
              <dd className="mt-0.5">
                <Link href={d.href} className="tabular font-serif text-[1.75rem] text-ink hover:text-burgundy">
                  {formatNumber(d.value)}
                </Link>
              </dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="În verificare" description="Cazuri care așteaptă o decizie de publicare.">
        <CaseTable items={inReview.items.slice(0, 10)} caption="Cazuri în verificare" />
        {inReview.total > 10 && (
          <Link href="/admin/cazuri?statut=in_review" className={`${BUTTON.link} mt-3 inline-block`}>
            Toate cele {inReview.total} cazuri în verificare
          </Link>
        )}
      </Section>

      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section title="Modificate recent (publicate)">
          <ul className="divide-y divide-line border-y border-line">
            {published.items.slice(0, 8).map((c) => (
              <li key={c.id} className="py-2.5 text-[0.9375rem]">
                <Link href={`/admin/cazuri/${c.id}`} className="text-ink underline-offset-4 hover:underline">
                  {c.title}
                </Link>
                <span className="block text-[0.8125rem] text-muted">{formatRomanianDateTime(c.updatedAt)}</span>
              </li>
            ))}
            {published.items.length === 0 && <li className="py-3 text-[0.9375rem] text-muted">Niciun caz publicat.</li>}
          </ul>
        </Section>
        <Section title="Activitate recentă">
          <AuditList entries={audit.entries} showCaseLinks />
          <Link href="/admin/jurnal" className={`${BUTTON.link} mt-3 inline-block`}>
            Jurnalul complet
          </Link>
        </Section>
      </div>
    </AdminPage>
  );
}
