import Link from "next/link";
import type { ReactNode } from "react";
import { archiveHref } from "@/lib/archive/filters";
import { CASE_NOUN, formatNumber, formatQuantity } from "@/lib/formatting/plural";
import { capitalize } from "@/lib/formatting/text";
import { COUNTRIES, getRegion, type RegionCode } from "@/lib/geography/countries";
import { countyFinding, listOf } from "@/lib/statistics/findings";
import type { StatisticsReport } from "@/lib/statistics/report";
import { BarList } from "./BarList";
import type { Mark } from "./marks";
import { DataTable, StatPanel } from "./StatPanel";

/** "Pe județe" or "Pe raioane": a bar for every region with several cases, the others by name. */
export function CountiesPanel({ report, onDownload }: { report: StatisticsReport; onDownload: () => void }) {
  const { period, country, county: selected, ranking, unassigned, noCoverage } = report;
  const { noun, regions, including } = COUNTRIES[country];
  const finding = countyFinding(ranking, unassigned, country, selected);
  const year = period.kind === "year" ? period.year : null;
  const href = (code: RegionCode) => archiveHref({ county: code, year });

  const withCases = ranking.filter((r) => r.count > 0);
  const several = withCases.filter((r) => r.count > 1);
  const bars = several.length > 0 ? several : withCases;
  const single = several.length > 0 ? withCases.filter((r) => r.count === 1) : [];
  const none = ranking.filter((r) => r.count === 0 && !noCoverage.has(r.code));

  const marks: Mark[] = bars.map(({ code, count }) => {
    const { name } = getRegion(code);
    return {
      key: code,
      label: name,
      count,
      value: formatNumber(count),
      drawn: true,
      tone: finding.named.has(code) ? "named" : "value",
      description: `${name}: ${formatQuantity(count, CASE_NOUN)}`,
      href: href(code),
    };
  });

  const nameText = (code: RegionCode) => <span className={code === selected ? "font-bold text-accent" : ""}>{getRegion(code).name}</span>;

  const notes: string[] = [];
  if (withCases.length > 0) notes.push(`Cazuri în ${withCases.length} din cele ${regions.length} de ${noun.many} (${including}).`);
  if (unassigned > 0) notes.push(`${formatQuantity(unassigned, CASE_NOUN)} ${unassigned === 1 ? "nu are" : "nu au"} ${noun.theOne} identificat.`);

  return (
    <StatPanel
      title={`În ce ${noun.many} am documentat cazurile?`}
      finding={finding.text}
      notes={notes}
      onDownload={onDownload}
      table={
        withCases.length > 0 && (
          <DataTable
            caption={`Cazuri pe ${noun.many}`}
            headers={[capitalize(noun.one), "Cazuri"]}
            rows={withCases.map((r) => [getRegion(r.code).name, formatNumber(r.count)])}
          />
        )
      }
    >
      {withCases.length > 0 && (
        <>
          <BarList label={`Cazuri pe ${noun.many}`} marks={marks} />
          <dl className="mt-8 border-t border-line">
            {single.length > 0 && (
              <NameRow term="Câte un caz">
                {single.map(({ code }, i) => (
                  <span key={code}>
                    {i > 0 && ", "}
                    <Link href={href(code)} prefetch={false} className="underline-offset-4 transition-colors duration-150 hover:text-accent hover:underline">
                      {nameText(code)}
                    </Link>
                  </span>
                ))}
              </NameRow>
            )}
            {none.length > 0 && (
              <NameRow term="Niciun caz" quiet>
                {none.map(({ code }, i) => (
                  <span key={code}>
                    {i > 0 && ", "}
                    {nameText(code)}
                  </span>
                ))}
              </NameRow>
            )}
            {noCoverage.size > 0 && (
              <NameRow term="Fără monitorizare" quiet>
                {listOf([...noCoverage].map((code) => getRegion(code).name))}
              </NameRow>
            )}
          </dl>
        </>
      )}
    </StatPanel>
  );
}

function NameRow({ term, quiet = false, children }: { term: string; quiet?: boolean; children: ReactNode }) {
  return (
    <div className="grid gap-x-3 gap-y-1 border-b border-line py-5 text-[1rem] leading-7 md:grid-cols-[17rem_minmax(0,1fr)] md:text-[1.125rem]">
      <dt className={quiet ? "text-ink-2" : ""}>{term}</dt>
      <dd className={quiet ? "text-ink-2" : ""}>{children}</dd>
    </div>
  );
}
