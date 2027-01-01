import { describe, expect, it } from "vitest";
import dataset from "@/data/demo/dataset.json";
import type { AgeGroupKey } from "@/lib/classification/categories";
import { toPublicCase, type PublicCase } from "@/lib/data/public-case";
import { COUNTRIES, type CountryKey, type RegionCode } from "@/lib/geography/countries";
import { casesOfCountry, summarize, yearRange } from "@/lib/statistics/aggregate";
import { chartScale } from "@/lib/statistics/chart";
import { csvCell, statisticsCsvRows, toCsv } from "@/lib/statistics/csv";
import { ageFinding, countyFinding, listOf, monthFinding, relationshipFinding, statisticsTitle } from "@/lib/statistics/findings";
import type { Period } from "@/lib/statistics/periods";
import { buildStatisticsReport, type StatisticsData } from "@/lib/statistics/report";
import type { Distribution, MonthPoint } from "@/lib/statistics/stats";
import { inCountry, parseStatisticsParams, serializeStatisticsView, statisticsHref, statisticsTabs } from "@/lib/statistics/url";
import type { Dataset } from "@/types/case";

const demo = dataset as Dataset;
const cases = demo.cases.map(toPublicCase);
const data: StatisticsData = {
  country: "ro",
  cases,
  range: yearRange(cases),
  coverageStart: demo.meta.coverageStart,
  coverageGaps: demo.meta.coverageGaps,
  cutoff: demo.meta.lastUpdated!, // 2026-12-15
};
const ALL: Period = { kind: "all" };
const year = (y: number): Period => ({ kind: "year", year: y });

describe("page address", () => {
  const defaults = { ro: year(2026), md: year(2025) };
  const parse = (query: string) => parseStatisticsParams(new URLSearchParams(query), defaults);

  it("reads place, year and tab, and ignores what it does not know", () => {
    expect(parse("")).toEqual({ country: "ro", county: null, period: year(2026), tab: "luni" });
    expect(parse("judet=cluj&an=2025&vezi=victime")).toEqual({ country: "ro", county: "CJ", period: year(2025), tab: "victime" });
    expect(parse("raion=chisinau")).toEqual({ country: "md", county: "MD-CU", period: year(2025), tab: "luni" });
    expect(parse("an=toti")).toMatchObject({ period: ALL });
    expect(parse("judet=narnia&an=abc&vezi=altceva")).toEqual({ country: "ro", county: null, period: year(2026), tab: "luni" });
  });

  it("leaves defaults out and survives a round trip", () => {
    expect(serializeStatisticsView({ country: "ro", county: null, period: year(2026), tab: "luni" }, defaults)).toBe("");
    for (const query of ["judet=cluj&an=2025&vezi=autori", "an=toti", "judet=bucuresti", "vezi=judete", "tara=moldova&an=2026", "raion=cahul&vezi=judete"]) {
      expect(serializeStatisticsView(parse(query), defaults)).toBe(query);
    }
  });

  it("keeps the tab and a chosen year when the country changes", () => {
    const moved = (query: string, country: CountryKey) => statisticsHref(inCountry(parse(query), country, defaults), defaults);
    expect(moved("judet=cluj&vezi=victime", "md")).toBe("/statistici?tara=moldova&vezi=victime");
    expect(moved("an=2024", "md")).toBe("/statistici?tara=moldova&an=2024");
    expect(moved("raion=cahul", "ro")).toBe("/statistici");
  });

  it("calls the regions by their name", () => {
    expect(statisticsTabs("ro").map((t) => t.label)).toEqual(["Pe luni", "Pe județe", "Victime", "Autori"]);
    expect(statisticsTabs("md").map((t) => t.label)).toEqual(["Pe luni", "Pe raioane", "Victime", "Autori"]);
  });
});

describe("chart scale", () => {
  it("starts at zero with whole steps and at most six grid lines", () => {
    expect(chartScale(0)).toEqual({ step: 1, domain: 5 });
    expect(chartScale(2)).toEqual({ step: 1, domain: 5 });
    expect(chartScale(7)).toEqual({ step: 2, domain: 8 });
    expect(chartScale(13)).toEqual({ step: 5, domain: 15 });
    expect(chartScale(250)).toEqual({ step: 50, domain: 250 });
    for (let max = 0; max <= 400; max++) {
      const { step, domain } = chartScale(max);
      expect(domain).toBeGreaterThanOrEqual(max);
      expect(domain % step).toBe(0);
      expect(domain / step).toBeLessThanOrEqual(6);
    }
  });
});

describe("page title", () => {
  it("names the quantity, the county and the years", () => {
    const range = { first: 2024, last: 2026 };
    expect(statisticsTitle(44, null, year(2026), range, 2026)).toEqual({ quantity: "44 de cazuri", place: null, years: "2026" });
    expect(statisticsTitle(1, "CJ", year(2025), range, 2026)).toEqual({ quantity: "1 caz", place: "în Cluj", years: "2025" });
    expect(statisticsTitle(135, null, ALL, range, 2026).years).toBe("2024–2026");
    // Up to the current year, also before its first case.
    expect(statisticsTitle(135, null, ALL, range, 2027).years).toBe("2024–2027");
    expect(statisticsTitle(3, null, ALL, { first: 2027, last: 2027 }, 2027).years).toBe("2027");
    expect(statisticsTitle(0, "CV", year(2026), range, 2026)).toEqual({ quantity: "Niciun caz", place: "în Covasna", years: "2026" });
  });

  it("does not say that there were no cases before the first one is added", () => {
    expect(statisticsTitle(0, null, year(2026), null, 2026)).toEqual({ quantity: "Niciun caz adăugat încă", place: null, years: null });
    expect(statisticsTitle(0, "MD-CU", ALL, null, 2026)).toEqual({ quantity: "Niciun caz adăugat încă", place: "în Chișinău", years: null });
  });
});

describe("sentence about the months", () => {
  const months = (counts: number[], y = 2026): MonthPoint[] =>
    counts.map((count, i) => ({ key: `${y}-${String(i + 1).padStart(2, "0")}`, year: y, month: i + 1, count, available: true, partial: false }));
  const text = (counts: number[], period: Period = year(2026), currentYear = 2026) => monthFinding(months(counts), period, currentYear).text;

  it("names the month with the most cases, or up to three equal ones", () => {
    expect(text([1, 5, 2])).toBe("În februarie am documentat 5 cazuri, cele mai multe din acest an.");
    expect(text([1, 5, 2], year(2026), 2027)).toBe("În februarie am documentat 5 cazuri, cele mai multe din 2026.");
    expect(text([1, 5, 2], ALL)).toBe("În februarie 2026 am documentat 5 cazuri, cele mai multe într-o lună.");
    expect(text([3, 0, 3, 3])).toBe("Cele mai multe cazuri, câte 3, au fost în ianuarie, martie și aprilie.");
  });

  it("makes no ranking out of many equal months, a single case or none", () => {
    expect(text([2, 2, 2, 2, 1])).toBe("Nu am documentat mai mult de 2 cazuri într-o lună.");
    expect(text([1, 1, 0])).toBe("Nu am documentat mai mult de un caz într-o lună.");
    expect(text([0, 1, 0])).toBe("Singurul caz este din februarie.");
    expect(text([0, 0])).toBe("Nu am documentat niciun caz.");
  });

  it("marks exactly the months it names", () => {
    expect([...monthFinding(months([3, 0, 3]), year(2026), 2026).named]).toEqual(["2026-01", "2026-03"]);
    expect(monthFinding(months([1, 1, 1, 1]), year(2026), 2026).named.size).toBe(0);
  });
});

describe("sentence about the counties", () => {
  const ranking = (counts: Partial<Record<RegionCode, number>>, country: CountryKey = "ro") =>
    COUNTRIES[country].regions.map(({ code }) => ({ code, count: counts[code] ?? 0 })).sort((a, b) => b.count - a.count);

  it("names the county with the most cases, or equal ones", () => {
    expect(countyFinding(ranking({ B: 12, CJ: 6 }), 0, "ro", null).text).toBe("În București am documentat 12 cazuri, cele mai multe din țară.");
    expect(countyFinding(ranking({ B: 2, CJ: 2, IS: 1 }), 0, "ro", null).text).toMatch(/^Cele mai multe cazuri, câte 2, au fost în (București și Cluj|Cluj și București)\.$/);
    expect(countyFinding(ranking({ CJ: 1 }), 0, "ro", null).text).toBe("Singurul caz este din Cluj.");
    expect(countyFinding(ranking({}), 0, "ro", null).text).toBe("Nu am documentat niciun caz.");
  });

  it("places a selected county in the whole", () => {
    expect(countyFinding(ranking({ B: 12, CJ: 6 }), 0, "ro", "CJ").text).toBe("În Cluj am documentat 6 din cele 18 cazuri din țară.");
    expect(countyFinding(ranking({ B: 12, CJ: 6 }), 2, "ro", "CJ").text).toBe("În Cluj am documentat 6 din cele 18 cazuri cu județul cunoscut.");
    expect(countyFinding(ranking({ B: 12 }), 0, "ro", "CJ")).toEqual({ text: "În Cluj nu am documentat niciun caz.", named: new Set(["CJ"]) });
  });
});

describe("sentence about the districts of the Republic of Moldova", () => {
  const text = (counts: Partial<Record<RegionCode, number>>, unassigned: number, selected: RegionCode | null) =>
    countyFinding(
      COUNTRIES.md.regions.map(({ code }) => ({ code, count: counts[code] ?? 0 })).sort((a, b) => b.count - a.count),
      unassigned,
      "md",
      selected,
    ).text;

  it("speaks about „raioane”", () => {
    expect(text({ "MD-CU": 3, "MD-CA": 1 }, 0, null)).toBe("În Chișinău am documentat 3 cazuri, cele mai multe din țară.");
    expect(text({ "MD-CU": 3, "MD-CA": 1 }, 1, "MD-CA")).toBe("În Cahul am documentat 1 din cele 4 cazuri cu raionul cunoscut.");
    expect(text({ "MD-CU": 1, "MD-CA": 1, "MD-OR": 1, "MD-SO": 1 }, 0, null)).toBe("Nu am documentat mai mult de un caz într-un raion.");
  });
});

describe("sentence about the ages", () => {
  const ages = (counts: Partial<Record<AgeGroupKey, number>>): Distribution<AgeGroupKey> => {
    const keys: AgeGroupKey[] = ["under18", "18-24", "25-34", "35-44", "45-54", "55-64", "65plus", "unknown"];
    const categories = keys.map((key) => ({ key, label: key, count: counts[key] ?? 0 }));
    const total = categories.reduce((s, c) => s + c.count, 0);
    return { categories, total, known: total - (counts.unknown ?? 0) };
  };

  it("names the largest group with its denominator", () => {
    expect(ageFinding(ages({ "35-44": 6, "65plus": 7, unknown: 3 })).text).toBe(
      "Grupa de vârstă cu cele mai multe victime: 65 de ani și peste. Știm vârsta pentru 13 din cele 16 victime.",
    );
  });

  it("never singles out minors, and needs enough known ages", () => {
    expect(ageFinding(ages({ under18: 8, "35-44": 3 }))).toEqual({ text: "Știm vârsta tuturor celor 11 victime.", named: new Set() });
    expect(ageFinding(ages({ "35-44": 3, "65plus": 1 })).named.size).toBe(0);
    expect(ageFinding(ages({ unknown: 4 })).text).toBe("Nu știm vârsta niciunei victime.");
    expect(ageFinding(ages({})).text).toBe("Nu știm câte victime au fost.");
  });
});

describe("sentence about the perpetrators", () => {
  const text = (yes: number, no: number, narrowScope: boolean) =>
    relationshipFinding({ yes, no, unknown: 5, total: yes + no + 5 }, narrowScope).text;

  it("counts partners among the known relationships only", () => {
    expect(text(25, 17, false)).toBe("În 25 din cele 42 de cazuri în care știm relația, autorul era partenerul sau fostul partener al victimei.");
    expect(text(0, 0, false)).toBe("Nu știm relația dintre autor și victimă.");
    expect(text(1, 0, false)).toBe("În singurul caz în care știm relația, autorul era partenerul sau fostul partener al victimei.");
  });

  it("never gives away one or two cases of a single county, not even by subtraction", () => {
    for (let yes = 0; yes <= 8; yes++) {
      for (let no = 0; no <= 8; no++) {
        const known = yes + no;
        if (known === 0) continue;
        const sentence = text(yes, no, true);
        if (known < 3) expect(sentence).toBe("Sunt prea puține cazuri cu informație ca să arătăm cifra exactă.");
        else if (yes === 1 || yes === 2) expect(sentence).toMatch(/^În 1–2 din cele /);
        else if (no === 1 || no === 2) expect(sentence).toMatch(/^În cele mai multe din cele /);
      }
    }
  });
});

describe("report", () => {
  it("agrees with the map for every year and for all years", () => {
    for (const period of [year(2024), year(2025), year(2026), ALL]) {
      const report = buildStatisticsReport(data, period, null);
      const map = summarize(cases, period, "ro");
      expect(report.overview.incidents).toBe(map.total);
      expect(report.unassigned).toBe(map.unassigned);
      expect(Object.fromEntries(report.ranking.map((r) => [r.code, r.count]))).toEqual(map.byCounty);
      const months = report.years.filter((y) => period.kind === "all" || y.year === period.year).flatMap((y) => y.months);
      expect(months.reduce((s, m) => s + m.count, 0) + report.undated).toBe(map.total);
    }
  });

  it("lists the years newest first and compares an unfinished one with the same span", () => {
    const report = buildStatisticsReport(data, year(2026), null);
    expect(report.years.map((y) => [y.year, y.count, y.partial])).toEqual([
      [2026, 46, true],
      [2025, 48, false],
      [2024, 41, false],
    ]);
    expect(report.comparison).toMatchObject({ previousYear: 2025, previous: report.years[1].sameSpan, fullYear: false });
  });

  it("keeps the national ranking and the coverage gaps when a county is selected", () => {
    const report = buildStatisticsReport(data, year(2024), "CJ");
    expect(report.ranking.reduce((s, r) => s + r.count, 0) + report.unassigned).toBe(41);
    expect(report.overview.incidents).toBe(report.ranking.find((r) => r.code === "CJ")!.count);
    expect([...report.noCoverage].sort()).toEqual(["MH", "SJ"]);
  });
});

describe("report of the Republic of Moldova", () => {
  // Fictional cases moved to two districts, because the demo data has none there.
  const moved = cases
    .filter((c) => c.year === 2024)
    .slice(0, 5)
    .map((c, i): PublicCase => ({ ...c, id: `test-md-${i}`, country: "md", countyCode: i < 3 ? "MD-CU" : "MD-CA" }));
  const { cases: own, range } = casesOfCountry([...cases, ...moved], "md");
  const report = buildStatisticsReport({ ...data, country: "md", cases: own, range }, year(2024), null);

  it("counts only its own cases, in its own districts", () => {
    expect(report.overview).toMatchObject({ incidents: 5, countiesWithCases: 2, unassigned: 0 });
    expect(report.ranking).toHaveLength(37);
    expect(report.ranking.slice(0, 3)).toEqual([
      { code: "MD-CU", count: 3 },
      { code: "MD-CA", count: 2 },
      { code: "MD-AN", count: 0 },
    ]);
    expect(report.years.map((y) => y.year)).toEqual([2024]);
    // The gaps of 2024 are counties of Romania.
    expect(report.noCoverage.size).toBe(0);
  });

  it("names the country and its districts in the CSV", () => {
    const rows = statisticsCsvRows(report, { range, cutoff: data.cutoff, isDemo: true });
    expect(rows).toEqual(
      expect.arrayContaining([
        { section: "meta", category: "tara", value: "Republica Moldova" },
        { section: "meta", category: "raion", value: "toate" },
        { section: "raioane", category: "Chișinău", value: 3 },
      ]),
    );
    expect(rows.some((r) => r.section === "judete")).toBe(false);
  });
});

describe("CSV export", () => {
  const rows = (period: Period, county: RegionCode | null) =>
    statisticsCsvRows(buildStatisticsReport(data, period, county), { range: data.range, cutoff: data.cutoff, isDemo: true });
  const DEMOGRAPHIC = new Set(["varsta_victime", "relatie_autor", "mediu", "intimatePartner", "previousViolence", "protectionOrder", "previousThreats"]);

  it("writes the same totals as the page and says the data is fictional", () => {
    const all = rows(year(2026), null);
    expect(all.find((r) => r.category === "incidente")!.value).toBe(46);
    expect(all.filter((r) => r.section === "pe_luni").reduce((s, r) => s + Number(r.value), 0)).toBeLessThanOrEqual(46);
    expect(String(all.find((r) => r.category === "sursa")!.value)).toMatch(/FICTIVE/);
  });

  it("hides groups of one or two in a single county, and minors everywhere", () => {
    const sections = new Set(rows(year(2026), "CJ").map((r) => r.section));
    const demographic = rows(year(2026), "CJ").filter((r) => DEMOGRAPHIC.has(r.section) && r.category !== "informatie_indisponibila");
    expect([...sections].filter((s) => DEMOGRAPHIC.has(s)).length).toBeGreaterThanOrEqual(4);
    expect(demographic.some((r) => r.value === "<3")).toBe(true);
    expect(demographic.filter((r) => r.value === 1 || r.value === 2)).toEqual([]);
    for (const period of [year(2024), year(2025), year(2026), ALL]) {
      const minors = rows(period, null).find((r) => r.section === "varsta_victime")!;
      expect([1, 2]).not.toContain(minors.value);
    }
  });

  it("quotes cells and neutralises formulas", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('spune "da"')).toBe('"spune ""da"""');
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell(-3)).toBe("-3");
    expect(csvCell(null)).toBe("");
    const text = toCsv([{ section: "judete", category: "Iași", value: 2 }]);
    expect(text.startsWith("\uFEFFsectiune,categorie,valoare,numitor,nota\r\n")).toBe(true);
    expect(text).toContain("judete,Iași,2,,\r\n");
  });
});

describe("lists in sentences", () => {
  it("join the last item with „și”", () => {
    expect(listOf(["mai"])).toBe("mai");
    expect(listOf(["mai", "iunie"])).toBe("mai și iunie");
    expect(listOf(["mai", "iunie", "august"])).toBe("mai, iunie și august");
  });
});
