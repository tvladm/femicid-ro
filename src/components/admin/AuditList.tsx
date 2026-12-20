import Link from "next/link";
import type { AuditRecord } from "@/lib/admin/audit-read";
import { auditActionLabel, fieldLabel, formatAuditValue } from "@/lib/admin/audit-labels";
import { formatRomanianDateTime } from "@/lib/formatting/dates";

type Changes = Record<string, { from: unknown; to: unknown }>;

function isChanges(value: unknown): value is Changes {
  return typeof value === "object" && value !== null && Object.values(value).every((v) => typeof v === "object" && v !== null && "to" in v);
}

/** Audit entries with field-level changes. Exact victim ages appear only here (admin-only). */
export function AuditList({ entries, showCaseLinks = false }: { entries: AuditRecord[]; showCaseLinks?: boolean }) {
  if (entries.length === 0) return <p className="py-4 text-[0.9375rem] text-muted">Nicio înregistrare.</p>;
  return (
    <ol className="divide-y divide-line border-y border-line">
      {entries.map((e) => {
        const changes = isChanges(e.details.changes) ? e.details.changes : null;
        const reason = typeof e.details.reason === "string" ? e.details.reason : null;
        return (
          <li key={e.id} className="grid gap-1.5 py-3 text-[0.9375rem]">
            <p className="text-ink">
              <time dateTime={e.occurredAt.toISOString()} className="tabular text-[0.8125rem] text-muted">
                {formatRomanianDateTime(e.occurredAt)}
              </time>
              <span className="mx-2 text-line-strong" aria-hidden>
                ·
              </span>
              <span className="font-medium">{e.actorLabel.replace(/\s*<[^>]*>$/, "")}</span> {auditActionLabel(e.action)}
              {showCaseLinks && e.caseId && e.action !== "case.deleted" && (
                <>
                  {" "}
                  <Link href={`/admin/cazuri/${e.caseId}`} className="text-burgundy underline decoration-burgundy/40 underline-offset-4 hover:decoration-burgundy">
                    deschide cazul
                  </Link>
                </>
              )}
            </p>
            {reason && <p className="text-ink-2">Motiv: {reason}</p>}
            {changes && Object.keys(changes).length > 0 && (
              <dl className="grid gap-0.5 text-[0.875rem]">
                {Object.entries(changes).map(([field, change]) => (
                  <div key={field} className="flex flex-wrap gap-x-2">
                    <dt className="text-muted">{fieldLabel(field)}:</dt>
                    <dd className="text-ink-2">
                      {field === "internalNotes" ? (
                        "modificate"
                      ) : (
                        <>
                          <del className="text-muted">{formatAuditValue(field, change.from)}</del> → {formatAuditValue(field, change.to)}
                        </>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        );
      })}
    </ol>
  );
}
