import Link from "next/link";
import type { AdminCaseListItem } from "@/lib/admin/cases";
import { CLASSIFICATION_LABELS } from "@/lib/admin/workflow";
import { formatPartialDate, formatRomanianDateTime } from "@/lib/formatting/dates";
import { COUNTIES } from "@/lib/geography/counties";
import { StatusBadge } from "./StatusBadge";

const COUNTY_NAME = new Map(COUNTIES.map((c) => [c.code as string, c.name]));

export function CaseTable({ items, caption }: { items: AdminCaseListItem[]; caption: string }) {
  if (items.length === 0) return <p className="py-6 text-[0.9375rem] text-muted">Niciun caz.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] border-collapse text-left text-[0.9375rem]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line-strong text-[0.8125rem] text-muted">
            <th scope="col" className="py-2 pr-4 font-medium">Titlu</th>
            <th scope="col" className="py-2 pr-4 font-medium">Județ</th>
            <th scope="col" className="py-2 pr-4 font-medium">Data incidentului</th>
            <th scope="col" className="py-2 pr-4 font-medium">Statut</th>
            <th scope="col" className="py-2 pr-4 font-medium">Clasificare</th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">Surse</th>
            <th scope="col" className="py-2 font-medium">Actualizat</th>
          </tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr key={c.id} className="border-b border-line align-top hover:bg-wash/60">
              <td className="max-w-[28rem] py-2.5 pr-4">
                <Link href={`/admin/cazuri/${c.id}`} className="text-ink underline-offset-4 hover:underline">
                  {c.title}
                </Link>
                {c.locality && <span className="block text-[0.8125rem] text-muted">{c.locality}</span>}
              </td>
              <td className="py-2.5 pr-4 whitespace-nowrap text-ink-2">{c.countyCode ? COUNTY_NAME.get(c.countyCode) : "—"}</td>
              <td className="py-2.5 pr-4 whitespace-nowrap text-ink-2">
                {c.incidentDate && c.incidentDatePrecision ? formatPartialDate({ value: c.incidentDate, precision: c.incidentDatePrecision }) : "necunoscută"}
              </td>
              <td className="py-2.5 pr-4">
                <StatusBadge status={c.workflowStatus} />
              </td>
              <td className="py-2.5 pr-4 text-[0.875rem] text-ink-2">{CLASSIFICATION_LABELS[c.classificationStatus]}</td>
              <td className="tabular py-2.5 pr-4 text-right text-ink-2">{c.articleCount}</td>
              <td className="py-2.5 text-[0.8125rem] whitespace-nowrap text-muted">{formatRomanianDateTime(c.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
