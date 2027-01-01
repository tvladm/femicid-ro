import { describe, expect, it } from "vitest";
import { COUNTY_CODES } from "@/lib/geography/counties";
import { CATALOGUE } from "@/lib/ingestion/catalogue";
import { scorePair, strongMatch, type IncidentFacts } from "@/lib/ingestion/dedup";
import {
  DiscoveryParseError,
  extractListingLinks,
  gdeltRequestUrl,
  gdeltSourceUrl,
  listingPageUrl,
  newestSitemaps,
  parseGdelt,
  parseSitemap,
  robotsSitemaps,
  sitemapDateHint,
  sitemapMayCover,
  slugTitle,
} from "@/lib/ingestion/discovery";
import { asListed, autoDecision, datedByReport, noCaseDecision } from "@/lib/ingestion/auto-publish";
import type { Extraction } from "@/lib/ingestion/extraction";
import { matchesTopic } from "@/lib/ingestion/heuristic";
import { mergeDates, mergeIncident, type IncidentMember } from "@/lib/ingestion/incident";

describe("discovery: URLs and sitemaps", () => {
  it("derives a provisional title from a descriptive slug only", () => {
    expect(slugTitle("https://stiri.fictiv.test/eveniment/femeie-ucisa-de-concubin-in-satul-x-123456.html")).toBe("femeie ucisa de concubin in satul x");
    expect(slugTitle("https://stiri.fictiv.test/articol/123456")).toBeNull();
    expect(slugTitle("https://stiri.fictiv.test/a/b")).toBeNull();
    expect(slugTitle("not a url")).toBeNull();
  });

  it("parses sitemap indexes, url sets and Google News titles", () => {
    const index = parseSitemap(
      `<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <sitemap><loc>https://stiri.fictiv.test/sitemap-2019-05.xml</loc><lastmod>2019-06-01</lastmod></sitemap>
        <sitemap><loc>https://stiri.fictiv.test/sitemap-news.xml</loc></sitemap>
        <sitemap><loc>javascript:alert(1)</loc></sitemap>
      </sitemapindex>`,
    );
    expect(index.kind).toBe("index");
    expect(index.sitemaps.map((s) => s.url)).toEqual(["https://stiri.fictiv.test/sitemap-2019-05.xml", "https://stiri.fictiv.test/sitemap-news.xml"]);

    const set = parseSitemap(
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
        <url><loc>https://stiri.fictiv.test/a/femeie-ucisa-in-orasul-fictiv-1.html</loc><lastmod>2019-05-03T10:00:00+03:00</lastmod>
          <news:news><news:publication_date>2019-05-02</news:publication_date><news:title>Femeie ucisă (FICTIV) &amp; anchetă</news:title></news:news></url>
        <url><loc>https://stiri.fictiv.test/b/barbat-retinut-dupa-crima-din-sat-2.html</loc></url>
      </urlset>`,
    );
    expect(set.kind).toBe("urlset");
    expect(set.entries[0]).toMatchObject({ title: "Femeie ucisă (FICTIV) & anchetă", provisionalTitle: false, publishedAt: expect.stringMatching(/^2019-05-0[12]/) });
    expect(set.entries[1]).toMatchObject({ title: "barbat retinut dupa crima din sat", provisionalTitle: true, publishedAt: null });
  });

  it("rejects entity declarations and non-sitemap documents", () => {
    expect(() => parseSitemap(`<!DOCTYPE x [<!ENTITY a "b">]><urlset></urlset>`)).toThrow(DiscoveryParseError);
    expect(() => parseSitemap("<rss></rss>")).toThrow(DiscoveryParseError);
  });

  it("reads date hints and decides which child sitemaps may cover a period", () => {
    expect(sitemapDateHint("https://x.fictiv.test/post-sitemap-2019-05.xml")).toEqual({ year: 2019, month: 5 });
    expect(sitemapDateHint("https://x.fictiv.test/sitemap/2018/")).toEqual({ year: 2018, month: null });
    expect(sitemapDateHint("https://x.fictiv.test/sitemap.xml?yyyy=2017&mm=3")).toEqual({ year: 2017, month: 3 });
    expect(sitemapDateHint("https://x.fictiv.test/post-sitemap7.xml")).toBeNull();
    const ref = (url: string, lastModified: string | null = null) => ({ url, lastModified });
    expect(sitemapMayCover(ref("https://x.fictiv.test/sitemap-2019-05.xml"), "2019-01-01", "2019-12-31")).toBe(true);
    expect(sitemapMayCover(ref("https://x.fictiv.test/sitemap-2020-05.xml"), "2019-01-01", "2019-12-31")).toBe(false);
    expect(sitemapMayCover(ref("https://x.fictiv.test/post-sitemap7.xml", "2018-02-01T00:00:00Z"), "2019-01-01", "2019-12-31")).toBe(false);
    expect(sitemapMayCover(ref("https://x.fictiv.test/post-sitemap7.xml"), "2019-01-01", "2019-12-31")).toBe(true);
  });

  it("prefers news sitemaps, then the most recent ones, for monitoring", () => {
    const refs = [
      { url: "https://x.fictiv.test/sitemap-2019-01.xml", lastModified: null },
      { url: "https://x.fictiv.test/sitemap-2020-03.xml", lastModified: null },
      { url: "https://x.fictiv.test/sitemap-2019-12.xml", lastModified: null },
    ];
    expect(newestSitemaps(refs, 2).map((r) => r.url)).toEqual(["https://x.fictiv.test/sitemap-2020-03.xml", "https://x.fictiv.test/sitemap-2019-12.xml"]);
    expect(newestSitemaps([...refs, { url: "https://x.fictiv.test/news-sitemap.xml", lastModified: null }], 2).map((r) => r.url)).toEqual([
      "https://x.fictiv.test/news-sitemap.xml",
    ]);
  });

  it("reads Sitemap lines from robots.txt", () => {
    expect(robotsSitemaps("User-agent: *\nDisallow: /cont\nSitemap: https://x.fictiv.test/sitemap_index.xml\nsitemap:https://x.fictiv.test/news.xml\nSitemap: /relative.xml")).toEqual([
      "https://x.fictiv.test/sitemap_index.xml",
      "https://x.fictiv.test/news.xml",
    ]);
  });
});

describe("discovery: listing pages", () => {
  const html = `<html><body>
    <nav><a href="/">Acasă</a><a href="/tag/crima">Crimă</a><a href="/autor/ion-popescu">Autor</a><a href="/eveniment/page/2">Pagina 2</a></nav>
    <a href="/eveniment/femeie-ucisa-de-sot-in-localitatea-fictiva-55.html">Femeie ucisă de soț într-o localitate fictivă (FICTIV)</a>
    <a href="/eveniment/femeie-ucisa-de-sot-in-localitatea-fictiva-55.html#comentarii">Comentarii</a>
    <a href="https://www.stiri.fictiv.test/eveniment/tanara-gasita-moarta-in-apartament-56.html"><img src="x.jpg"></a>
    <a href="https://alt-site.fictiv.test/eveniment/femeie-ucisa-in-alt-oras-57.html">Pe alt site, cu titlu destul de lung</a>
    <a href="mailto:redactie@stiri.fictiv.test">Scrie-ne</a>
  </body></html>`;

  it("keeps same-site article links and skips navigation", () => {
    const links = extractListingLinks(html, "https://stiri.fictiv.test/eveniment/");
    expect(links.map((l) => l.url)).toEqual([
      "https://stiri.fictiv.test/eveniment/femeie-ucisa-de-sot-in-localitatea-fictiva-55.html",
      "https://www.stiri.fictiv.test/eveniment/tanara-gasita-moarta-in-apartament-56.html",
    ]);
    expect(links[0]).toMatchObject({ title: "Femeie ucisă de soț într-o localitate fictivă (FICTIV)", provisionalTitle: false });
    expect(links[1]).toMatchObject({ title: "tanara gasita moarta in apartament", provisionalTitle: true });
  });

  it("uses an administrator's pattern when given", () => {
    const links = extractListingLinks(html, "https://stiri.fictiv.test/eveniment/", /-56\.html$/);
    expect(links.map((l) => l.url)).toEqual(["https://www.stiri.fictiv.test/eveniment/tanara-gasita-moarta-in-apartament-56.html"]);
  });

  it("builds page URLs from a template", () => {
    expect(listingPageUrl("https://stiri.fictiv.test/eveniment/page/{page}", 3)).toBe("https://stiri.fictiv.test/eveniment/page/3");
    expect(listingPageUrl("https://stiri.fictiv.test/eveniment/", 3)).toBe("https://stiri.fictiv.test/eveniment/");
  });
});

describe("discovery: GDELT", () => {
  it("builds request URLs with a time window", () => {
    const source = gdeltSourceUrl("sourcecountry:romania theme:KILL");
    const url = new URL(gdeltRequestUrl(source, new Date("2026-12-01T00:00:00Z"), new Date("2026-12-02T00:00:00Z")));
    expect(url.searchParams.get("query")).toBe("sourcecountry:romania theme:KILL");
    expect(url.searchParams.get("format")).toBe("json");
    expect(url.searchParams.get("startdatetime")).toBe("20261201000000");
    expect(url.searchParams.get("enddatetime")).toBe("20261202000000");
  });

  it("parses articles; the seen date is not a publication date", () => {
    const entries = parseGdelt(
      JSON.stringify({
        articles: [
          { url: "https://stiri.fictiv.test/a/femeie-ucisa-1.html", title: "Femeie ucisă (FICTIV)", seendate: "20261201T101500Z" },
          { url: "ftp://bad.fictiv.test/x", title: "x" },
          { url: "https://stiri.fictiv.test/b/barbat-arestat-pentru-omor-2.html", title: "" },
        ],
      }),
    );
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ title: "Femeie ucisă (FICTIV)", publishedAt: null, lastModified: "2026-12-01T10:15:00.000Z", provisionalTitle: false });
    expect(entries[1]).toMatchObject({ title: "barbat arestat pentru omor", provisionalTitle: true });
    expect(parseGdelt("")).toEqual([]);
    expect(parseGdelt("{}")).toEqual([]);
    expect(() => parseGdelt("Invalid query")).toThrow(DiscoveryParseError);
  });
});

describe("topic filter", () => {
  it("strict mode needs a killing and a woman; broad mode accepts any killing whose victim is not only a man", () => {
    expect(matchesTopic("Femeie ucisă de concubin într-un sat fictiv")).toBe(true);
    expect(matchesTopic("femeie ucisa de concubin")).toBe(true);
    expect(matchesTopic("Bărbat ucis într-o bătaie")).toBe(false);
    expect(matchesTopic("Bărbat ucis într-o bătaie", "broad")).toBe(false);
    expect(matchesTopic("Crimă într-un sat fictiv", "broad")).toBe(true);
    expect(matchesTopic("Crimă într-un sat fictiv")).toBe(false);
    expect(matchesTopic("Prețul energiei crește", "broad")).toBe(false);
  });

  it("strict mode also follows feminine grammar when the title names no woman", () => {
    for (const title of [
      "Mamă și fiică ucise într-un sat fictiv",
      "A ucis-o și a fugit",
      "A lovit-o mortal cu toporul",
      "Ucisă la 19 ani de fostul iubit",
      "Găsită moartă în casă, la 30 de ani",
      "Trupul neînsuflețit al unei femei, găsit pe câmp",
      "Dublă crimă într-un oraș fictiv",
      "Și-a ucis nevasta",
      "Și-a ucis fosta în plină stradă",
      "Uciderea tinerei din satul fictiv",
      "Crima femeii din Orașul Fictiv: suspectul, arestat",
    ]) {
      expect(matchesTopic(title), title).toBe(true);
    }
    for (const title of [
      "Crimă într-un sat fictiv",
      "Omor la Orașul Fictiv: suspectul a fost prins",
      "Tânăr înjunghiat mortal",
      "Tânărul care și-a ucis tatăl, arestat",
      "Mașină incendiată în Orașul Fictiv",
      "Polițist împușcat",
      "O persoană a fost ucisă",
    ]) {
      expect(matchesTopic(title), title).toBe(false);
    }
  });
});

describe("automatic grouping", () => {
  const base: IncidentFacts = { title: "Femeie ucisă de soț în Localitatea Fictivă (FICTIV)", countyCode: "IS", incidentDate: "2026-03-14", locality: "Localitatea Fictivă", ages: [41], relationship: "husband" };

  it("groups only strong matches", () => {
    const other: IncidentFacts = { ...base, title: "Crimă în Localitatea Fictivă: femeie ucisă de soț (FICTIV)", incidentDate: "2026-03-15" };
    const { score } = scorePair(base, other);
    expect(strongMatch(base, other, score)).toBe(true);
    expect(strongMatch(base, other, 0.5)).toBe(false);
    expect(strongMatch(base, { ...other, countyCode: "VS" }, 0.9)).toBe(false);
    expect(strongMatch(base, { ...other, incidentDate: "2026-04-20" }, 0.9)).toBe(false);
    expect(strongMatch(base, { ...other, ages: [67] }, 0.9)).toBe(false);
    expect(strongMatch(base, { ...other, relationship: "son" }, 0.9)).toBe(false);
    expect(strongMatch(base, { ...other, incidentDate: null, locality: null }, 0.9)).toBe(false);
    expect(strongMatch(base, { ...other, incidentDate: "2026-03" }, 0.9)).toBe(true);
  });

  it("never groups on its own reports published months apart, unless both state the same day", () => {
    const march = { ...base, incidentDate: null, reportedOn: "2026-03-15" };
    expect(strongMatch(march, { ...march, reportedOn: "2026-04-20" }, 0.9)).toBe(true);
    expect(strongMatch(march, { ...march, reportedOn: "2026-11-29" }, 0.9)).toBe(false);
    expect(strongMatch({ ...march, incidentDate: "2026" }, { ...march, incidentDate: "2026", reportedOn: "2026-11-29" }, 0.9)).toBe(false);
    // The trial of a killing whose day both articles give.
    expect(strongMatch({ ...march, incidentDate: "2026-03-14" }, { ...march, incidentDate: "2026-03-14", reportedOn: "2026-11-29" }, 0.9)).toBe(true);
    expect(strongMatch(march, { ...march, reportedOn: null }, 0.9)).toBe(true);
  });
});

function extraction(overrides: Partial<Extraction> = {}): Extraction {
  return {
    is_candidate: true,
    classification: "possible_femicide",
    incident_type: "completed_homicide",
    report_type: "new_incident",
    multiple_incidents: false,
    incident_date: null,
    incident_date_precision: null,
    county: null,
    locality: null,
    area_type: null,
    victim_count: null,
    victims: [],
    perpetrator_relationship: null,
    previous_domestic_violence: null,
    previous_protection_order: null,
    previous_threats: null,
    classification_reason: "Test.",
    supporting_evidence: [],
    contradictions: [],
    requires_human_review: true,
    unsupported_fields: [],
    notes: [],
    ...overrides,
  };
}

function member(id: string, publishedOn: string | null, e: Partial<Extraction>, fetchStatus = "fetched"): IncidentMember {
  return { id, title: `Titlu ${id} (FICTIV)`, url: `https://stiri.fictiv.test/${id}`, publicationName: "Știri Fictive", publishedOn, fetchStatus, extraction: extraction(e) };
}

describe("incident merge", () => {
  it("combines facts stated in different articles", () => {
    const merged = mergeIncident([
      member("b", "2026-03-16", { county: "IS", incident_date: "2026-03", incident_date_precision: "month", victim_count: 1, victims: [{ age: 41 }] }),
      member("a", "2026-03-15", { county: "IS", locality: "Localitatea Fictivă", incident_date: "2026-03-14", incident_date_precision: "day", perpetrator_relationship: "husband" }),
      member("c", null, { locality: "localitatea fictiva", previous_protection_order: true }),
    ]);
    expect(merged.conflicts).toEqual([]);
    expect(merged.fields).toMatchObject({
      incidentDate: "2026-03-14",
      incidentDatePrecision: "day",
      countyCode: "IS",
      locality: "Localitatea Fictivă",
      victimCount: 1,
      victimAges: [41],
      perpetratorRelationship: "husband",
      protectionOrderIssued: true,
      previousViolenceReported: null,
    });
    expect(merged.primaryId).toBe("a");
    expect(merged.attachable.sort()).toEqual(["a", "b"]);
    expect(merged.undated).toEqual(["c"]);
    expect(merged.warnings).toEqual([]);
  });

  it("leaves contradictory fields empty and lists the disagreement", () => {
    const merged = mergeIncident([
      member("a", "2026-03-15", { county: "IS", incident_date: "2026-03-14", incident_date_precision: "day", victims: [{ age: 41 }], previous_domestic_violence: true }),
      member("b", "2026-03-16", { county: "IS", incident_date: "2026-03-12", incident_date_precision: "day", victims: [{ age: 43 }], previous_domestic_violence: false }),
    ]);
    expect(merged.fields.incidentDate).toBeNull();
    expect(merged.fields.victimAges).toEqual([null]);
    expect(merged.fields.previousViolenceReported).toBeNull();
    expect(merged.fields.countyCode).toBe("IS");
    expect(merged.conflicts.map((c) => c.field).sort()).toEqual(["incident_date", "previous_domestic_violence", "victim_age"]);
  });

  it("never invents a victim count beyond one when nothing is stated", () => {
    expect(mergeIncident([member("a", "2026-01-02", {})]).fields).toMatchObject({ victimCount: 1, victimAges: [null] });
    const conflict = mergeIncident([member("a", "2026-01-02", { victim_count: 1 }), member("b", "2026-01-02", { victim_count: 2 })]);
    expect(conflict.fields).toMatchObject({ victimCount: null, victimAges: [] });
  });

  it("warns about attempts, several incidents and missing county", () => {
    const merged = mergeIncident([member("a", "2026-01-02", { incident_type: "attempted_homicide", multiple_incidents: true })]);
    expect(merged.warnings.sort()).toEqual(["attempted", "multiple_incidents", "outside_romania_or_unknown_county"]);
  });

  it("prefers a read page as primary source and needs a publication date", () => {
    const merged = mergeIncident([member("a", "2026-01-01", {}, "robots_disallowed"), member("b", "2026-01-03", {})]);
    expect(merged.primaryId).toBe("b");
    expect(mergeIncident([member("a", null, {})]).primaryId).toBeNull();
  });

  it("merges partial dates by precision", () => {
    expect(mergeDates([{ date: "2026", precision: "year" }, { date: "2026-03", precision: "month" }], [])).toEqual({ date: "2026-03", precision: "month" });
    const conflicts: never[] = [];
    expect(mergeDates([{ date: "2026-02", precision: "month" }, { date: "2026-03-01", precision: "day" }], conflicts)).toBeNull();
    expect(conflicts).toHaveLength(1);
  });
});

describe("source catalogue", () => {
  it("has unique keys, https site addresses and valid counties", () => {
    const keys = CATALOGUE.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const e of CATALOGUE) {
      expect(e.key).toMatch(/^[a-z0-9][a-z0-9-]{1,60}$/);
      expect(e.url, e.key).toMatch(/^https:\/\//);
      if (e.scope === "regional") expect(COUNTY_CODES as readonly string[]).toContain(e.county);
    }
  });

  it("lists every county police inspectorate and one GDELT search", () => {
    const police = CATALOGUE.filter((e) => e.scope === "official");
    expect(new Set(police.map((e) => e.county))).toEqual(new Set(COUNTY_CODES));
    expect(CATALOGUE.filter((e) => e.scope === "search")).toHaveLength(1);
  });
});

describe("the AI's final decisions", () => {
  const clear = {
    is_candidate: true,
    classification: "possible_femicide",
    classification_reason: "Motiv fictiv.",
    incident_type: "completed_homicide",
    report_type: "new_incident",
    multiple_incidents: false,
    incident_date: null,
    county: "IS",
  } as unknown as Extraction;
  const start = "2025-01-01";
  const strongCase = { kind: "case" as const, id: "c1", title: "Caz fictiv", score: 0.9, level: "likely" as const, strong: true, reasons: [] };
  const weakCase = { ...strongCase, id: "c2", score: 0.5, level: "possible" as const, strong: false };
  const weakCandidate = { ...weakCase, kind: "candidate" as const, id: "a1" };
  const decide = (e: Partial<Extraction>, d: Parameters<typeof autoDecision>[2] = []) => autoDecision({ ...clear, ...e } as Extraction, "anthropic", d, start);

  it("publishes a femicide, also with an unknown county, and rejects what is not one", () => {
    expect(decide({})).toEqual({ kind: "publish" });
    expect(decide({ county: null })).toEqual({ kind: "publish" });
    expect(decide({ multiple_incidents: true })).toEqual({ kind: "publish" });
    expect(decide({ classification: "not_relevant" })).toEqual({ kind: "reject", reason: "Motiv fictiv." });
    expect(decide({ incident_type: "attempted_homicide" }).kind).toBe("reject");
    // Only the AI decides: rule-based results and older unclear AI results are left alone.
    expect(autoDecision(clear, "heuristic", [], start).kind).toBe("none");
    expect(decide({ classification: "requires_review" }).kind).toBe("none");
  });

  it("adds a report to the one case it clearly matches, and asks the AI about any other resemblance", () => {
    expect(decide({ report_type: "follow_up" }, [strongCase])).toEqual({ kind: "associate", caseId: "c1" });
    expect(decide({}, [strongCase, { ...strongCase, id: "c3" }])).toEqual({ kind: "compare", caseIds: ["c1", "c3"] });
    expect(decide({}, [weakCase])).toEqual({ kind: "compare", caseIds: ["c2"] });
    expect(decide({}, [strongCase, weakCase])).toEqual({ kind: "compare", caseIds: ["c1", "c2"] });
    // Resembling an article that is not a case does not hold anything back.
    expect(decide({}, [weakCandidate])).toEqual({ kind: "publish" });
  });

  it("publishes a case on the list of Stop Femicidelor whatever the verdict was, inside the covered period", () => {
    const listed = (e: Partial<Extraction>, d: Parameters<typeof autoDecision>[2] = []) => autoDecision(asListed({ ...clear, notes: [], ...e } as Extraction), "anthropic", d, start, true);
    expect(listed({ classification: "not_relevant", is_candidate: false })).toEqual({ kind: "publish" });
    expect(listed({ classification: "requires_review" })).toEqual({ kind: "publish" });
    expect(listed({ classification: "not_relevant", report_type: "follow_up" })).toEqual({ kind: "publish" });
    expect(listed({ classification: "not_relevant", incident_date: "2024-11-03" }).kind).toBe("reject");
    // It never becomes a second case, and an article about an attempt is no source for a killing.
    expect(listed({ classification: "not_relevant" }, [strongCase])).toEqual({ kind: "associate", caseId: "c1" });
    expect(listed({ classification: "not_relevant" }, [weakCase])).toEqual({ kind: "compare", caseIds: ["c2"] });
    expect(listed({ incident_type: "attempted_homicide" }).kind).toBe("reject");
    // The record keeps the reason of the AI and says why the case is published.
    const kept = asListed({ ...clear, notes: [], classification: "not_relevant" } as Extraction);
    expect(kept.classification_reason).toBe("Motiv fictiv.");
    expect(kept.notes[0]).toContain("Stop Femicidelor");
    expect(asListed(clear)).toBe(clear);
  });

  it("dates a listed case by its article when only the attack is older than the covered period", () => {
    const attacked = (incident_date: string | null) => ({ ...clear, notes: [], incident_date, incident_date_precision: "day" }) as unknown as Extraction;
    const late = datedByReport(attacked("2024-12-27"), "2025-03-26", start);
    expect(late).toMatchObject({ incident_date: null, incident_date_precision: null });
    expect(late.notes[0]).toContain("2024-12-27");
    expect(autoDecision(late, "anthropic", [], start, true)).toEqual({ kind: "publish" });
    // A month is enough; an attack inside the period keeps its date.
    expect(datedByReport(attacked("2024-12"), "2025-01-08", start).incident_date).toBeNull();
    for (const [date, published] of [["2025-06-22", "2025-08-26"], [null, "2025-03-26"], ["2024-12-27", null]] as const) {
      const e = attacked(date);
      expect(datedByReport(e, published, start)).toBe(e);
    }
    // A sentence long after, or an article from before the period, is about an older case.
    for (const published of ["2026-11-30", "2024-12-29"]) {
      expect(autoDecision(datedByReport(attacked("2024-12-27"), published, start), "anthropic", [], start, true).kind).toBe("reject");
    }
    expect(datedByReport(attacked("2024-12-27"), "2025-03-26", null).incident_date).toBe("2024-12-27");
  });

  it("keeps to the covered period for reports about cases not in the archive", () => {
    expect(decide({ incident_date: "2024-11-03" }).kind).toBe("reject");
    expect(decide({ incident_date: "2024" }).kind).toBe("reject");
    expect(decide({ incident_date: "2025" })).toEqual({ kind: "publish" });
    expect(decide({ incident_date: "2025-01" })).toEqual({ kind: "publish" });
    expect(decide({ report_type: "follow_up", incident_date: "2025-06-02" })).toEqual({ kind: "publish" });
    expect(decide({ report_type: "follow_up" }).kind).toBe("reject");
    expect(decide({ report_type: "historical" }).kind).toBe("reject");
    expect(decide({ report_type: "unclear" })).toEqual({ kind: "publish" });
    expect(noCaseDecision({ ...clear, report_type: "follow_up" } as Extraction, null).kind).toBe("reject");
  });
});
