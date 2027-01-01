import { archiveHref } from "@/lib/archive/filters";
import { CASE_NOUN, formatNumber } from "@/lib/formatting/plural";
import { relationshipFinding } from "@/lib/statistics/findings";
import type { StatisticsReport } from "@/lib/statistics/report";
import { ADDITIONAL_INDICATORS, demographicCount, share } from "@/lib/statistics/stats";
import { BarList } from "./BarList";
import type { Mark } from "./marks";
import { DataTable, StatPanel } from "./StatPanel";
import { SUPPRESSION_NOTE } from "./VictimsPanel";

/** An article about an investigation speaks of a suspect, and both are counted here. */
const PERPETRATOR_NOTE =
  "„Autor” este persoana pe care presa o numește autor sau suspect. Orice persoană este considerată nevinovată până la o hotărâre definitivă.";

/** "Autori": who the perpetrator was to the victim, and the earlier warning signs. */
export function PerpetratorsPanel({ report, onDownload }: { report: StatisticsReport; onDownload: () => void }) {
  const { period, country, county, relationships, indicators } = report;
  const narrowScope = county !== null;
  const finding = relationshipFinding(indicators.intimatePartner, narrowScope);
  const year = period.kind === "year" ? period.year : null;

  const groups = relationships.categories.map((c) => ({ ...c, shown: demographicCount(c.count, { narrowScope }) }));
  const marks: Mark[] = groups.map(({ key, label, count, shown }) => ({
    key,
    label,
    count,
    value: shown.text,
    drawn: !shown.hidden,
    tone: key === "unknown" ? "unknown" : finding.named.has(key) ? "named" : "value",
    description: `${label}: ${shown.text} ${count === 1 && !shown.hidden ? CASE_NOUN.one : CASE_NOUN.many}`,
    href: count > 0 && !shown.hidden ? archiveHref({ country, county, year, relationship: key }) : undefined,
  }));

  const signs = ADDITIONAL_INDICATORS.filter((ind) => ind.key !== "intimatePartner").map(({ key, label }) => {
    const t = indicators[key];
    return { label, yes: demographicCount(t.yes, { narrowScope }), no: demographicCount(t.no, { narrowScope }), unknown: t.unknown };
  });
  const suppressed = groups.some((g) => g.shown.hidden) || signs.some((s) => s.yes.hidden || s.no.hidden);

  return (
    <StatPanel
      title="Ce legătură avea autorul cu victima?"
      finding={finding.text}
      notes={suppressed ? [PERPETRATOR_NOTE, SUPPRESSION_NOTE] : [PERPETRATOR_NOTE]}
      onDownload={onDownload}
      table={
        <DataTable
          caption="Relația autorului cu victima"
          headers={["Relația", "Cazuri", "Din relațiile cunoscute"]}
          rows={groups.map(({ key, label, count, shown }) => [
            label,
            shown.text,
            key === "unknown" || shown.hidden || relationships.known === 0 ? "—" : `${share(count, relationships.known)}%`,
          ])}
        />
      }
    >
      <BarList label="Cazuri după relația autorului cu victima" marks={marks} />
      <h3 className="title-small mt-12">Au existat semne dinainte?</h3>
      <p className="mt-3 mb-6 text-[1.0625rem] leading-7 text-pretty text-ink-2 md:text-[1.125rem]">
        „Nu se știe” înseamnă că presa nu a scris despre asta, nu că răspunsul este „nu”.
      </p>
      <DataTable
        wide
        hideCaption
        caption="Semnale dinaintea cazurilor"
        headers={["Semnal", "Da", "Nu", "Nu se știe"]}
        rows={signs.map((s) => [s.label, s.yes.text, s.no.text, formatNumber(s.unknown)])}
      />
    </StatPanel>
  );
}
