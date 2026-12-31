import type { AgeGroupKey } from "@/lib/classification/categories";
import { CASE_NOUN, formatQuantity, quantityNoun } from "@/lib/formatting/plural";
import { chartScale } from "@/lib/statistics/chart";
import { ageFinding } from "@/lib/statistics/findings";
import type { StatisticsReport } from "@/lib/statistics/report";
import { SUPPRESSED_COUNT, demographicCount, share } from "@/lib/statistics/stats";
import { ColumnChart } from "./ColumnChart";
import type { Mark } from "./marks";
import { DataTable, StatPanel } from "./StatPanel";

const AGE_LABEL: Record<AgeGroupKey, string> = {
  under18: "Sub 18",
  "18-24": "18–24",
  "25-34": "25–34",
  "35-44": "35–44",
  "45-54": "45–54",
  "55-64": "55–64",
  "65plus": "65+",
  unknown: "Nu se știe",
};

export const SUPPRESSION_NOTE = `„${SUPPRESSED_COUNT}”: grupurile foarte mici nu au cifra exactă, ca nimeni să nu poată fi recunoscut.`;

/** "Victime": age groups, and whether the victims lived in a town or a village. */
export function VictimsPanel({ report, onDownload }: { report: StatisticsReport; onDownload: () => void }) {
  const { county, overview, ages, areas } = report;
  const narrowScope = county !== null;
  const finding = ageFinding(ages);
  const scale = chartScale(Math.max(0, ...ages.categories.map((c) => c.count)));

  const groups = ages.categories.map((c) => ({ ...c, shown: demographicCount(c.count, { minorGroup: c.key === "under18", narrowScope }) }));
  const marks: Mark[] = groups.map(({ key, label, count, shown }) => ({
    key,
    label: AGE_LABEL[key],
    count,
    value: shown.text,
    drawn: !shown.hidden,
    tone: key === "unknown" ? "unknown" : finding.named.has(key) ? "named" : "value",
    description: `${key === "unknown" ? "Vârstă necunoscută" : label}: ${shown.text}`,
  }));

  const area = Object.fromEntries(areas.categories.map((c) => [c.key, { count: c.count, ...demographicCount(c.count, { narrowScope }) }]));
  const cases = (a: { count: number; text: string; hidden: boolean }) => (a.count === 0 ? "Niciun caz" : `${a.text} ${a.hidden ? CASE_NOUN.many : quantityNoun(a.count, CASE_NOUN)}`);

  const notes: string[] = [];
  if (overview.incidentsWithUnknownVictimCount > 0) {
    const n = overview.incidentsWithUnknownVictimCount;
    notes.push(`${n === 1 ? "Într-un caz" : `În ${formatQuantity(n, CASE_NOUN)}`} nu știm câte victime au fost.`);
  }
  if (groups.some((g) => g.shown.hidden) || area.urban.hidden || area.rural.hidden) notes.push(SUPPRESSION_NOTE);

  return (
    <StatPanel
      title="Ce vârstă aveau victimele?"
      finding={finding.text}
      notes={notes}
      onDownload={onDownload}
      table={
        <DataTable
          caption="Vârsta victimelor"
          headers={["Vârsta", "Victime", "Din vârstele cunoscute"]}
          rows={groups.map(({ key, label, count, shown }) => [
            key === "unknown" ? "Nu se știe" : label,
            shown.text,
            key === "unknown" || shown.hidden || ages.known === 0 ? "—" : `${share(count, ages.known)}%`,
          ])}
        />
      }
    >
      {ages.total > 0 && <ColumnChart label="Victime pe grupe de vârstă" marks={marks} scale={scale} />}
      <h3 className="title-small mt-12">Unde locuiau?</h3>
      <p className="mt-3 text-[1.0625rem] leading-7 text-ink-2 md:text-[1.125rem]">
        {areas.known === 0 ? (
          "Nu știm în niciun caz dacă în mediul urban sau în mediul rural."
        ) : (
          <>
            {cases(area.urban)} în mediul urban, {area.rural.count === 0 ? "niciunul" : area.rural.text} în mediul rural.
            {area.unknown.count > 0 && ` ${area.unknown.count === 1 ? "Într-un caz" : `În ${formatQuantity(area.unknown.count, CASE_NOUN)}`} nu se știe.`}
          </>
        )}
      </p>
    </StatPanel>
  );
}
