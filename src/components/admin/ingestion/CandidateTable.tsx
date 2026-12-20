import Link from "next/link";
import { formatRomanianDate, formatRomanianDateTime } from "@/lib/formatting/dates";
import { COUNTIES } from "@/lib/geography/counties";
import { AI_CLASSIFICATION_LABELS, CANDIDATE_STATUS_LABELS } from "@/lib/ingestion/labels";
import type { CandidateListItem } from "@/lib/ingestion/queries";

const COUNTY_NAME = new Map(COUNTIES.map((c) => [c.code as string, c.name]));

export function CandidateStatusBadge({ status }: { status: CandidateListItem["status"] }) {
  const style =
    status === "pending_review" || status === "needs_verification"
      ? "border-ink-2/40 bg-surface text-ink"
      : status === "approved" || status === "associated"
        ? "border-burgundy/30 bg-burgundy-soft text-burgundy-dark"
        : status === "failed"
          ? "border-burgundy/40 bg-surface text-burgundy"
          : "border-line-strong bg-wash text-ink-2";
  return (
    <span className={`inline-block rounded-xs border px-1.5 py-0.5 text-[0.75rem] font-medium whitespace-nowrap ${style}`}>
      {CANDIDATE_STATUS_LABELS[status]}
    </span>
  );
}

export function DuplicateBadge({ level }: { level: "likely" | "possible" }) {
  return (
    <span className="inline-block rounded-xs border border-burgundy/40 px-1.5 py-0.5 text-[0.75rem] font-medium whitespace-nowrap text-burgundy">
      {level === "likely" ? "Probabil duplicat" : "Posibil duplicat"}
    </span>
  );
}

export function CandidateTable({ items, caption }: { items: CandidateListItem[]; caption: string }) {
  if (items.length === 0) return <p className="py-6 text-[0.9375rem] text-muted">Niciun articol.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] border-collapse text-left text-[0.9375rem]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line-strong text-[0.8125rem] text-muted">
            <th scope="col" className="py-2 pr-4 font-medium">Titlu original</th>
            <th scope="col" className="py-2 pr-4 font-medium">Publicație</th>
            <th scope="col" className="py-2 pr-4 font-medium">Analiză automată</th>
            <th scope="col" className="py-2 pr-4 font-medium">Județ</th>
            <th scope="col" className="py-2 pr-4 font-medium">Statut</th>
            <th scope="col" className="py-2 font-medium">Descoperit</th>
          </tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr key={c.id} className="border-b border-line align-top hover:bg-wash/60">
              <td className="max-w-[30rem] py-2.5 pr-4">
                <Link href={`/admin/candidati/${c.id}`} className="text-ink underline-offset-4 hover:underline">
                  {c.title}
                </Link>
                {c.groupSize > 1 && <span className="mt-0.5 block text-[0.8125rem] text-ink-2">+ încă {c.groupSize - 1} {c.groupSize === 2 ? "articol" : "articole"} despre același incident</span>}
                {c.duplicateLevel && (
                  <span className="mt-1 block">
                    <DuplicateBadge level={c.duplicateLevel} />
                  </span>
                )}
                {c.lastError && c.status !== "pending_review" && <span className="mt-1 block text-[0.8125rem] text-burgundy">{c.lastError}</span>}
              </td>
              <td className="py-2.5 pr-4 text-ink-2">
                {c.publicationName ?? "—"}
                {c.publishedOn && <span className="block text-[0.8125rem] text-muted">{formatRomanianDate(c.publishedOn)}</span>}
              </td>
              <td className="py-2.5 pr-4 text-[0.875rem] text-ink-2">{c.classification ? AI_CLASSIFICATION_LABELS[c.classification] : "—"}</td>
              <td className="py-2.5 pr-4 whitespace-nowrap text-ink-2">{c.countyCode ? COUNTY_NAME.get(c.countyCode) : "—"}</td>
              <td className="py-2.5 pr-4">
                <CandidateStatusBadge status={c.status} />
              </td>
              <td className="py-2.5 text-[0.8125rem] whitespace-nowrap text-muted">{formatRomanianDateTime(c.discoveredAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
