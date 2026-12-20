import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeleteSourceForm, RunSyncButton, SourceForm } from "@/components/admin/ingestion/forms";
import { AdminPage, Alert, PageHeading, Section, TextLink } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/session";
import { formatRomanianDateTime } from "@/lib/formatting/dates";
import { COUNTIES_BY_NAME } from "@/lib/geography/counties";
import { getSource } from "@/lib/ingestion/queries";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Sursă" };

export default async function SourcePage({ params }: PageProps<"/admin/surse/[id]">) {
  await requireAdmin("admin");
  const { id } = await params;
  const s = await getSource(id);
  if (!s) notFound();
  return (
    <AdminPage narrow>
      <TextLink href="/admin/surse">← Surse</TextLink>
      <div className="mt-3">
        <PageHeading
          title={s.name}
          lead={
            <>
              {s.lastCheckedAt ? `Verificată ultima dată ${formatRomanianDateTime(s.lastCheckedAt)}` : "Încă neverificată"} ·{" "}
              {s.candidates} {s.candidates === 1 ? "articol descoperit" : "articole descoperite"}
            </>
          }
        />
      </div>
      {s.lastError && (
        <div className="mt-5">
          <Alert tone="error">Ultima eroare: {s.lastError}</Alert>
        </div>
      )}
      <Section title="Verificare manuală" description="Verifică acum doar această sursă, chiar dacă intervalul obișnuit nu a trecut, apoi analizează articolele noi.">
        <RunSyncButton sourceId={s.id} label="Verifică acum" />
      </Section>
      <Section title="Configurare">
        <SourceForm
          counties={COUNTIES_BY_NAME.map((c) => ({ code: c.code, name: c.name }))}
          initial={{
            id: s.id,
            name: s.name,
            kind: s.kind,
            feedUrl: s.feedUrl,
            homepageUrl: s.homepageUrl ?? "",
            searchQuery: s.searchQuery ?? "",
            linkPattern: s.linkPattern ?? "",
            scope: s.scope,
            countyCode: s.countyCode ?? "",
            enabled: s.enabled,
            monitor: s.monitor,
            termsCheckedAt: s.termsCheckedAt ? formatRomanianDateTime(s.termsCheckedAt) : null,
            pollIntervalHours: s.pollIntervalHours,
            maxItemsPerRun: s.maxItemsPerRun,
            notes: s.notes ?? "",
          }}
        />
      </Section>
      <Section title="Ștergere">
        <DeleteSourceForm id={s.id} />
      </Section>
    </AdminPage>
  );
}
