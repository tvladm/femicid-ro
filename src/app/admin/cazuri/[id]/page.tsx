import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuditList } from "@/components/admin/AuditList";
import { CaseForm } from "@/components/admin/CaseForm";
import { DeleteDraftPanel, MergePanel, UnmergePanel } from "@/components/admin/DangerZone";
import { FlashMessage } from "@/components/admin/FlashMessage";
import { SourcesPanel } from "@/components/admin/SourcesPanel";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { WorkflowPanel } from "@/components/admin/WorkflowPanel";
import { AdminPage, Alert, Section, TextLink } from "@/components/admin/ui";
import { listAudit } from "@/lib/admin/audit-read";
import { getCase, possibleDuplicates, requireIndependentApproval } from "@/lib/admin/cases";
import { availableActions, CLASSIFICATION_LABELS, publicationBlockers } from "@/lib/admin/workflow";
import { requireAdmin } from "@/lib/auth/session";
import { formatRomanianDateTime } from "@/lib/formatting/dates";

// Session-dependent page: always rendered per request.
export const instant = false;

export const metadata: Metadata = { title: "Caz" };

const MESSAGES: Record<string, string> = {
  creat: "Ciorna a fost creată. Verificați datele, apoi trimiteți cazul la verificare.",
  "sursa-adaugata": "Articolul descoperit a fost adăugat ca sursă a acestui caz.",
  unit: "Cazurile au fost unite. Verificați detaliile acestui caz (data, victimele, relația) și completați-le din sursele mutate.",
  separat: "Cazurile au fost separate. Verificarea duplicatelor nu le mai unește.",
};

export default async function AdminCasePage({ params, searchParams }: PageProps<"/admin/cazuri/[id]">) {
  const admin = await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const c = await getCase(id);
  if (!c) notFound();
  const [history, duplicates] = await Promise.all([listAudit({ caseId: c.id, pageSize: 100 }), possibleDuplicates(c)]);

  const editable = c.workflowStatus !== "merged";
  const actions = availableActions(c.workflowStatus);
  const blockers = publicationBlockers({
    classificationStatus: c.fields.classificationStatus,
    primaryArticleId: c.primaryArticleId,
    articleCount: c.articles.length,
    victimCount: c.fields.victimCount,
    victimRows: c.fields.victimAges.length,
  });
  const message = typeof sp.mesaj === "string" ? MESSAGES[sp.mesaj] : undefined;
  const selfReview = requireIndependentApproval() && c.workflowStatus === "in_review" && c.reviewRequestedBy === admin.userId;

  return (
    <AdminPage narrow>
      <TextLink href="/admin/cazuri">← Cazuri</TextLink>
      <header className="mt-3 border-b border-line pb-5">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={c.workflowStatus} />
          <span className="text-[0.8125rem] text-muted">{CLASSIFICATION_LABELS[c.fields.classificationStatus]}</span>
        </div>
        <h1 className="mt-2 font-serif text-[1.75rem] leading-[1.2] font-normal tracking-[-0.01em] text-ink">{c.title}</h1>
        <p className="mt-2 text-[0.8125rem] text-muted">
          Identificator <code className="text-ink-2">{c.id}</code> · creat {formatRomanianDateTime(c.createdAt)} · actualizat{" "}
          {formatRomanianDateTime(c.updatedAt)}
          {c.publishedAt && <> · publicat prima dată {formatRomanianDateTime(c.publishedAt)}</>}
        </p>
      </header>

      <div className="mt-5 grid gap-4">
        {message && <FlashMessage message={message} />}
        {c.workflowStatus === "merged" && c.mergedIntoId && (
          <Alert>
            Acest caz a fost unit cu{" "}
            <Link href={`/admin/cazuri/${c.mergedIntoId}`} className="font-medium underline">
              alt caz
            </Link>{" "}
            și nu mai este numărat. Este păstrat pentru istoric.
            <UnmergePanel caseId={c.id} version={c.version} />
          </Alert>
        )}
        {c.mergedFrom.length > 0 && (
          <Alert>
            Cazuri unite în acesta:{" "}
            {c.mergedFrom.map((m, i) => (
              <span key={m.id}>
                {i > 0 && ", "}
                <Link href={`/admin/cazuri/${m.id}`} className="underline">
                  {m.title}
                </Link>
              </span>
            ))}
          </Alert>
        )}
        {selfReview && <Alert>Ați trimis acest caz la verificare; un alt administrator trebuie să îl publice.</Alert>}
        <WorkflowPanel caseId={c.id} version={c.version} actions={actions} blockers={blockers} />
      </div>

      <Section title="Surse" id="surse" description="Primul articol ales ca sursă principală dă titlul public al cazului (dacă nu există un titlu afișat).">
        <SourcesPanel caseId={c.id} articles={c.articles} editable={editable} />
      </Section>

      {editable && (
        <Section title="Detalii" id="detalii">
          <CaseForm mode="edit" caseId={c.id} version={c.version} initial={c.fields} published={c.workflowStatus === "published"} />
        </Section>
      )}

      <Section title="Istoric" id="istoric" description="Toate modificările acestui caz, în ordine inversă cronologică.">
        <AuditList entries={history.entries} />
      </Section>

      {editable && (
        <Section title="Duplicate" id="duplicate">
          <MergePanel caseId={c.id} version={c.version} candidates={duplicates} />
        </Section>
      )}

      {c.workflowStatus === "draft" && !c.publishedAt && (
        <Section title="Ștergere" id="stergere">
          <DeleteDraftPanel caseId={c.id} version={c.version} />
        </Section>
      )}
    </AdminPage>
  );
}
