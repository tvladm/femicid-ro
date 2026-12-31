import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { budgetDecision, estimateCost, priceFor, worstCaseCost } from "@/lib/ingestion/costs";
import { findDuplicates, scorePair, type IncidentFacts } from "@/lib/ingestion/dedup";
import { readExtraction, resolveCounty, sanitizeExtraction, withStatedDate, type ModelExtraction } from "@/lib/ingestion/extraction";
import { FeedParseError, parseFeed } from "@/lib/ingestion/feeds";
import { FetchError, validateFetchUrl } from "@/lib/ingestion/fetcher";
import { aiSetupState, DEFINITION_CHECK_PROMPT, FEMICIDE_DEFINITION, hasServerSideFallback, SYSTEM_PROMPT } from "@/lib/ingestion/anthropic";
import { heuristicExtraction, lastYearDate, matchesTopic } from "@/lib/ingestion/heuristic";
import { extractArticlePage } from "@/lib/ingestion/html";
import { caseFieldsFromExtraction } from "@/lib/ingestion/labels";
import { isBlockedAddress } from "@/lib/ingestion/net";
import { contentHash, retryDelayMinutes } from "@/lib/ingestion/pipeline";
import { isAllowedByRobots, parseRobots } from "@/lib/ingestion/robots";
import { decodeEntities, foldRomanian, quoteKey, truncate } from "@/lib/ingestion/text";

describe("network safety", () => {
  it("blocks private, loopback, link-local, metadata and mapped addresses", () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "64:ff9b::a00:1", "2002:7f00:1::", "224.0.0.1", "not-an-ip"]) {
      expect(isBlockedAddress(a), a).toBe(true);
    }
    for (const a of ["93.184.216.34", "2606:4700::1111"]) expect(isBlockedAddress(a), a).toBe(false);
  });

  it("only accepts public http(s) URLs on standard ports", () => {
    expect(validateFetchUrl("https://stiri.fictiv.test/a").hostname).toBe("stiri.fictiv.test");
    for (const bad of ["file:///etc/passwd", "ftp://x.ro/a", "http://user:p@x.ro/", "http://127.0.0.1/", "http://x.ro:8080/", "http://localhost/", "http://[::1]/"]) {
      expect(() => validateFetchUrl(bad), bad).toThrow(FetchError);
    }
  });
});

describe("robots.txt", () => {
  const txt = `User-agent: *\nDisallow: /privat/\nAllow: /privat/public\n\nUser-agent: FemicidBot\nDisallow: /arhiva/*.pdf$\nCrawl-delay: 20\n`;
  it("uses the specific group when one names the bot, else the * group", () => {
    const own = parseRobots(txt, "FemicidBot");
    expect(own.crawlDelaySeconds).toBe(20);
    expect(isAllowedByRobots(own, "/privat/x")).toBe(true);
    expect(isAllowedByRobots(own, "/arhiva/doc.pdf")).toBe(false);
    expect(isAllowedByRobots(own, "/arhiva/doc.pdf?x=1")).toBe(true);
    const other = parseRobots(txt, "AltBot");
    expect(isAllowedByRobots(other, "/privat/x")).toBe(false);
    expect(isAllowedByRobots(other, "/privat/public/y")).toBe(true); // longest match wins
    expect(isAllowedByRobots(other, "/stiri/a")).toBe(true);
  });
});

describe("feeds", () => {
  it("parses RSS and Atom", () => {
    const rss = parseFeed(`<?xml version="1.0"?><rss version="2.0"><channel><title>T</title><item><title>A &amp; B</title><link>https://x.fictiv.test/a</link><pubDate>Fri, 04 Dec 2026 07:30:00 GMT</pubDate><description>&lt;p&gt;Rezumat&lt;/p&gt;</description></item></channel></rss>`);
    expect(rss.items[0]).toEqual({ url: "https://x.fictiv.test/a", title: "A & B", publishedAt: "2026-12-04T07:30:00.000Z", summary: "Rezumat" });
    const atom = parseFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>C</title><link rel="alternate" href="https://x.fictiv.test/c"/><updated>2026-12-04T13:00:00Z</updated></entry></feed>`);
    expect(atom.items[0].url).toBe("https://x.fictiv.test/c");
  });
  it("refuses entity declarations (XML bombs)", () => {
    expect(() => parseFeed(`<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaa">]><rss><channel><item><title>&a;</title></item></channel></rss>`)).toThrow(FeedParseError);
  });
});

describe("article pages", () => {
  it("extracts metadata and paragraph text, not navigation", () => {
    const page = extractArticlePage(
      `<html><head><title>X | Site</title><meta property="og:title" content="Titlu fictiv"><meta property="og:site_name" content="Gazeta Fictivă">
       <script type="application/ld+json">{"@graph":[{"@type":"NewsArticle","datePublished":"2026-12-04T09:30:00+02:00","isAccessibleForFree":"False"}]}</script></head>
       <body><nav><p>Meniu cu foarte multe legături care nu fac parte din articol deloc.</p></nav>
       <article><p>Primul paragraf al articolului fictiv, suficient de lung pentru a fi păstrat.</p></article></body></html>`,
      "https://x.fictiv.test/a",
    );
    expect(page).toMatchObject({ title: "Titlu fictiv", siteName: "Gazeta Fictivă", accessibleForFree: false });
    expect(page.publishedAt).toContain("2026-12-04");
    expect(page.text).toContain("Primul paragraf");
    expect(page.text).not.toContain("Meniu");
  });
});

describe("text helpers", () => {
  it("decodes the entities Romanian sites write in their metadata", () => {
    expect(decodeEntities("&Icirc;n seara zilei, b&acirc;rbatul &bdquo;a st&#259;ruit&rdquo; &ndash; a&nbsp;spus &amp; ea &necunoscut;")).toBe(
      "În seara zilei, bârbatul „a stăruit” – a spus & ea &necunoscut;",
    );
  });

  it("folds Romanian diacritics (both comma and cedilla forms)", () => {
    expect(foldRomanian("Ștefan ŞI Țara ţării Înaltă")).toBe("stefan si tara tarii inalta");
    expect(quoteKey("„Femeia a fost ucisă!”")).toBe(quoteKey("femeia a fost ucisa"));
    expect(truncate("unu doi trei patru", 10)).toBe("unu doi…");
  });
});

const ARTICLE = {
  title: "Știre fictivă: O femeie de 34 de ani a fost ucisă de fostul soț în comuna Valea Fictivă",
  summary: null,
  text: "O femeie de 34 de ani a fost ucisă de fostul soț în comuna Valea Fictivă, județul Suceava. Tragedia s-a petrecut pe 3 decembrie 2026. Femeia avea un ordin de protecție.",
};

describe("rule-based analyser", () => {
  it("filters feed entries by topic", () => {
    expect(matchesTopic("Femeie ucisă de concubin")).toBe(true);
    expect(matchesTopic("Echipa a câștigat meciul")).toBe(false);
  });

  it("extracts only explicit facts, each with a quote", () => {
    const e = sanitizeExtraction(heuristicExtraction(ARTICLE, "2026-12-04"), ARTICLE, "2026-12-20");
    expect(e).toMatchObject({
      classification: "possible_femicide",
      county: "SV",
      incident_date: "2026-12-03",
      incident_date_precision: "day",
      locality: "Valea Fictivă",
      area_type: "rural",
      perpetrator_relationship: "former_husband",
      previous_protection_order: true,
      previous_domestic_violence: null,
      requires_human_review: true,
      unsupported_fields: [],
    });
    expect(e.victims).toEqual([{ age: 34 }]);
  });

  it("never uses the publication date as the incident date", () => {
    const source = { title: "Femeie ucisă de soț", summary: null, text: "Crima a avut loc pe 4 decembrie 2026, iar femeia a murit." };
    expect(heuristicExtraction(source, "2026-12-04").incident_date).toBeNull();
  });

  it("keeps attempts and unrelated articles out of 'possible femicide'", () => {
    const attempt = { title: "Femeie înjunghiată de partener", summary: null, text: "Victima a fost transportată de urgență la spital, în stare gravă. Dosar pentru tentativă de omor." };
    expect(heuristicExtraction(attempt, null)).toMatchObject({ incident_type: "attempted_homicide" });
    expect(heuristicExtraction(attempt, null).classification).not.toBe("possible_femicide");
    const sport = { title: "Meci fictiv", summary: null, text: "Echipa a câștigat." };
    expect(heuristicExtraction(sport, null)).toMatchObject({ classification: "not_relevant", is_candidate: false });
  });

  it("takes the county from the headline only when exactly one is named", () => {
    const text = "Femeia a fost ucisă de soț în locuința lor. Bărbatul a fost reținut.";
    const one = heuristicExtraction({ title: "Crimă în Vâlcea: o femeie a fost ucisă de soț (fictiv)", summary: null, text }, null);
    expect(one.county).toBe("VL");
    expect(one.supporting_evidence.some((e) => e.field === "county" && e.quote.includes("Vâlcea"))).toBe(true);
    expect(heuristicExtraction({ title: "O femeie din Iași, ucisă de soț (fictiv)", summary: null, text }, null).county).toBe("IS");
    expect(heuristicExtraction({ title: "Femei ucise în Iași și în Galați (fictiv)", summary: null, text }, null).county).toBeNull();
    // "județul X" in the text, with no county in the headline.
    expect(heuristicExtraction({ title: "Crimă într-un sat fictiv", summary: null, text: `${text} Fapta s-a petrecut în județul Vaslui.` }, null).county).toBe("VS");
    // Headline and text disagree (the text may name where someone comes from): unknown.
    const conflict = heuristicExtraction({ title: "Crimă din Iași (fictiv)", summary: null, text: `${text} Bărbatul este originar din județul Vaslui.` }, null);
    expect(conflict.county).toBeNull();
    expect(conflict.contradictions).toContain("Titlul și textul indică județe diferite.");
    expect(heuristicExtraction({ title: "Femeie ucisă de soț (fictiv)", summary: null, text }, null).county).toBeNull();
  });

  it("treats incidents outside Romania as not relevant (Romania only)", () => {
    const text = "Femeia a fost ucisă de soț în locuința lor.";
    const abroad = heuristicExtraction({ title: "O româncă a fost ucisă de soț în Spania (fictiv)", summary: null, text }, null);
    expect(abroad).toMatchObject({ classification: "not_relevant", is_candidate: false });
    expect(abroad.classification_reason).toContain("din afara României (spania)");
    // A Romanian county in the headline wins: the incident is in Romania.
    const home = heuristicExtraction({ title: "Un bărbat din Galați și-a ucis soția înainte să plece în Germania (fictiv)", summary: null, text }, null);
    expect(home.classification).not.toBe("not_relevant");
    expect(home.county).toBe("GL");
    expect(heuristicExtraction({ title: "O femeie a fost ucisă de soț (fictiv)", summary: null, text }, null).classification).toBe("possible_femicide");
  });
});

describe("validation of analyser output", () => {
  const raw = (o: Partial<ModelExtraction>): ModelExtraction => ({
    ...heuristicExtraction(ARTICLE, null),
    ...o,
  });

  it("drops invented quotes, unknown counties, future dates and implausible values", () => {
    const e = sanitizeExtraction(
      raw({
        county: "Atlantida",
        incident_date: "2027-01-01",
        incident_date_precision: "day",
        victim_count: 500,
        victims: [{ age: 300 }],
        supporting_evidence: [
          { field: "county", quote: "în județul Atlantida, potrivit surselor" },
          { field: "victim_age", quote: "O femeie de 34 de ani a fost ucisă" },
        ],
      }),
      ARTICLE,
      "2026-12-20",
    );
    expect(e.county).toBeNull();
    expect(e.incident_date).toBeNull();
    expect(e.victim_count).toBeNull();
    expect(e.victims[0].age).toBeNull();
    expect(e.supporting_evidence.map((q) => q.field)).toEqual(["victim_age"]);
    expect(e.notes.length).toBeGreaterThanOrEqual(4);
  });

  it("marks fields without verified evidence and never claims 'possible femicide' for non-candidates", () => {
    const e = sanitizeExtraction(raw({ is_candidate: false, classification: "possible_femicide", supporting_evidence: [] }), ARTICLE, "2026-12-20");
    expect(e.classification).toBe("requires_review");
    expect(e.unsupported_fields).toContain("county");
    expect(readExtraction(JSON.parse(JSON.stringify(e)))?.county).toBe("SV");
    expect(readExtraction({ nonsense: true })).toBeNull();
  });

  it("works out \"22 iunie anul trecut\" in a later report the analysis left without a date", () => {
    const report = (text: string) => ({ title: "Știre fictivă: Condamnat pentru uciderea soției", summary: null, text });
    const dateIn = (text: string, o: Partial<ModelExtraction> = {}, publishedOn: string | null = "2026-11-30") => {
      const source = report(text);
      const found = raw({ report_type: "follow_up", incident_date: null, incident_date_precision: null, supporting_evidence: [], ...o });
      const e = withStatedDate(sanitizeExtraction(found, source, "2026-12-20"), source, publishedOn, "2026-12-20");
      return [e.incident_date, e.incident_date_precision];
    };
    const attack = "În seara zilei de 22 iunie anul trecut, bărbatul a lovit-o cu pumnii și a plecat de acolo.";
    expect(dateIn(attack)).toEqual(["2025-06-22", "day"]);
    expect(dateIn("Femeia a fost ucisă în iunie, anul trecut.")).toEqual(["2025-06", "month"]);
    expect(dateIn("Crima a avut loc în luna mai a anului trecut.")).toEqual(["2025-05", "month"]);
    // "mai" alone is not the month of May, and an impossible day is not a date.
    expect(dateIn("Femeia a fost ucisă mai anul trecut.")).toEqual([null, null]);
    expect(dateIn("Femeia a fost ucisă pe 31 iunie anul trecut.")).toEqual([null, null]);
    // Two dates: only the year is certain. What followed the killing gives no date for it.
    expect(dateIn(`${attack} Femeia a murit pe 20 august anul trecut.`)).toEqual(["2025", "year"]);
    expect(dateIn(`Bărbatul a fost arestat pentru omor pe 3 septembrie anul trecut. ${attack}`)).toEqual(["2025-06-22", "day"]);
    expect(dateIn("Bărbatul a fost condamnat pentru crimă pe 3 septembrie anul trecut.")).toEqual([null, null]);
    expect(dateIn("Pe 3 septembrie anul trecut, bărbatul a fost reținut pentru omor.")).toEqual([null, null]);
    expect(dateIn("Judecătorii au stabilit că, pe 22 iunie anul trecut, bărbatul și-a ucis soția.")).toEqual(["2025-06-22", "day"]);
    expect(dateIn("Bărbatul care și-a ucis soția pe 22 iunie anul trecut a fost condamnat.")).toEqual(["2025-06-22", "day"]);
    // Only for a later report about a femicide, never over a date the analysis gave, and never without a publication date.
    expect(dateIn(attack, { report_type: "new_incident" })).toEqual([null, null]);
    expect(dateIn(attack, { classification: "not_relevant", is_candidate: false })).toEqual([null, null]);
    expect(dateIn(attack, { incident_date: "2025-06", incident_date_precision: "month" })).toEqual(["2025-06", "month"]);
    expect(dateIn(attack, {}, null)).toEqual([null, null]);
    expect(lastYearDate(attack, "2026-11-30")!.quote).toBe(attack);
  });

  it("does not accept a femicide verdict that names no part of the definition", () => {
    const e = sanitizeExtraction({ ...raw({ is_candidate: true, classification: "possible_femicide" }), femicide_basis: "none" }, ARTICLE, "2026-12-20");
    expect(e).toMatchObject({ classification: "not_relevant", is_candidate: false, femicide_basis: "none" });
    const partner = sanitizeExtraction({ ...raw({ is_candidate: true, classification: "possible_femicide" }), femicide_basis: "partner" }, ARTICLE, "2026-12-20");
    expect(readExtraction(JSON.parse(JSON.stringify(partner)))).toMatchObject({ classification: "possible_femicide", femicide_basis: "partner" });
    // Analyses made before the field existed are still readable.
    expect(sanitizeExtraction(raw({}), ARTICLE, "2026-12-20")).not.toHaveProperty("femicide_basis");
  });

  it("gives every AI decision the definition published on /metodologie", () => {
    for (const prompt of [SYSTEM_PROMPT, DEFINITION_CHECK_PROMPT]) expect(prompt).toContain(FEMICIDE_DEFINITION);
  });

  it("resolves county names and codes", () => {
    expect(resolveCounty("județul Suceava")).toBe("SV");
    expect(resolveCounty("cj")).toBe("CJ");
    expect(resolveCounty("Municipiul București")).toBe("B");
    expect(resolveCounty("Bistrița-Năsăud")).toBe("BN");
    expect(resolveCounty("Narnia")).toBeNull();
  });

  it("prefills the case form without inventing values", () => {
    const fields = caseFieldsFromExtraction(sanitizeExtraction(heuristicExtraction(ARTICLE, null), ARTICLE, "2026-12-20"));
    expect(fields).toMatchObject({ countyCode: "SV", victimCount: 1, victimAges: [34], previousViolenceReported: null, classificationStatus: "needs_verification", internalNotes: null });
    expect(caseFieldsFromExtraction(null)).toMatchObject({ countyCode: null, incidentDate: null, victimAges: [null] });
  });
});

describe("duplicates", () => {
  const base: IncidentFacts = { title: "Femeie ucisă de fostul soț la Valea Fictivă", countyCode: "SV", incidentDate: "2026-12-03", locality: "comuna Valea Fictivă", ages: [34], relationship: "former_husband" };
  it("scores the same incident high and different incidents low", () => {
    expect(scorePair(base, { ...base, title: "O femeie de 34 de ani, ucisă de fostul soț" }).score).toBeGreaterThanOrEqual(0.75);
    expect(scorePair(base, { ...base, countyCode: "CJ", incidentDate: "2025-03-01", locality: "Cluj-Napoca", ages: [70] }).score).toBeLessThan(0.45);
  });
  it("only suggests, best first, above the threshold", () => {
    const matches = findDuplicates(base, [
      { ...base, kind: "case", id: "a" },
      { kind: "case", id: "b", title: "Accident rutier fictiv", countyCode: "TM", incidentDate: "2024-01-01", locality: null, ages: [], relationship: null },
    ]);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ id: "a", level: "likely" });
    expect(matches[0].reasons.length).toBeGreaterThan(0);
  });
});

describe("costs and limits", () => {
  it("estimates from list prices and refuses unknown models", () => {
    const p = priceFor("claude-opus-5-5", {})!;
    expect(estimateCost({ inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 0, cacheWriteTokens: 0 }, p)).toBe(6);
    expect(priceFor("unknown-model", {})).toBeNull();
    expect(priceFor("unknown-model", { FEMICID_AI_PRICE_INPUT_PER_MTOK: "1", FEMICID_AI_PRICE_OUTPUT_PER_MTOK: "2" })).toMatchObject({ input: 1, output: 2 });
  });
  it("blocks AI calls when the budget is 0, exhausted or the per-run cap is hit", () => {
    const worst = worstCaseCost(40_000, 12_000, priceFor("claude-opus-5-5", {})!);
    const base = { monthlyBudgetUsd: 10, spentThisMonthUsd: 0, callsThisRun: 0, maxCallsPerRun: 20, worstCaseUsd: worst };
    expect(budgetDecision(base).allowed).toBe(true);
    expect(budgetDecision({ ...base, monthlyBudgetUsd: 0 }).allowed).toBe(false);
    expect(budgetDecision({ ...base, spentThisMonthUsd: 9.9 }).allowed).toBe(false);
    expect(budgetDecision({ ...base, callsThisRun: 20 }).allowed).toBe(false);
  });
  it("backs off exponentially and hashes content deterministically", () => {
    expect([1, 2, 3, 10].map(retryDelayMinutes)).toEqual([15, 30, 60, 1440]);
    expect(contentHash(ARTICLE)).toBe(contentHash({ ...ARTICLE }));
    expect(contentHash(ARTICLE)).not.toBe(contentHash({ ...ARTICLE, text: "alt text" }));
  });
});

describe("secrets stay on the server", () => {
  it("AI and fetching modules are server-only and no client component imports them", () => {
    for (const f of ["anthropic", "fetcher", "pipeline", "analyze", "review", "sources", "queries", "host-policy", "settings"]) {
      expect(readFileSync(`src/lib/ingestion/${f}.ts`, "utf8"), f).toMatch(/^import "server-only";/);
    }
    const forms = readFileSync("src/components/admin/ingestion/forms.tsx", "utf8");
    expect(forms).not.toMatch(/ANTHROPIC|@\/lib\/ingestion\/(anthropic|pipeline|fetcher)/);
  });

  it("needs a woman's violent death in one sentence, not a death and a woman anywhere", () => {
    // Natural death of a man; his wife and daughter are mentioned elsewhere.
    const obituary = {
      title: "Un fost sportiv fictiv a murit la 43 de ani",
      summary: "Fostul portar a murit după o boală lungă. Soția și fiica lui au transmis un mesaj.",
      text: "Fostul portar a murit după o boală lungă. Soția și fiica lui au transmis un mesaj de mulțumire.",
    };
    expect(matchesTopic(`${obituary.title}\n${obituary.summary}`)).toBe(false);
    expect(heuristicExtraction(obituary, null)).toMatchObject({ classification: "not_relevant", is_candidate: false });
    // A grave, a death long ago, a mother mentioned.
    const grave = { title: "Ce scrie pe mormântul unui clovn fictiv", summary: "Mama lui a murit când el era copil.", text: "Mama lui a murit când el era copil. Clovnul a jucat zeci de ani." };
    expect(matchesTopic(`${grave.title}\n${grave.summary}`)).toBe(false);
    expect(heuristicExtraction(grave, null).classification).toBe("not_relevant");
    // "victima" is feminine for every victim: a man's killing is not a woman's.
    expect(matchesTopic("Victima a fost ucisă cu un cuțit; bărbatul de 40 de ani a murit pe loc")).toBe(false);
    // A violent death of a woman described in one sentence is kept.
    expect(matchesTopic("O femeie a murit după ce a fost bătută de concubin (fictiv)")).toBe(true);
    expect(heuristicExtraction({ title: "O femeie a murit după ce a fost bătută de concubin (fictiv)", summary: null, text: "O femeie a murit după ce a fost bătută de concubin." }, null).classification).toBe("requires_review");
  });

  it("needs grammar that points to a female victim ('ucisă', 'a ucis-o'), not 'ucis' next to 'mama'", () => {
    const son = {
      title: "„Știam că fiul nostru a fost ucis”: reacția mamei unui opozant fictiv după un raport",
      summary: null,
      text: "„Știam că fiul nostru a fost ucis”, a declarat mama lui. Raportul fictiv arată că a fost otrăvit.",
    };
    expect(matchesTopic(son.title)).toBe(false);
    expect(heuristicExtraction(son, null).classification).toBe("not_relevant");
    expect(matchesTopic("Un bărbat fictiv a ucis-o pe fosta lui iubită, o tânără de 25 de ani")).toBe(true);
    expect(matchesTopic("Crimă într-un sat fictiv: o femeie de 60 de ani, găsită de vecini")).toBe(true);
    // A slug that names the partner but not the woman is kept.
    expect(matchesTopic("crima din satul luna fictiva concubinul arestat")).toBe(true);
    expect(matchesTopic("barbat ucis in bataie intr-un sat fictiv")).toBe(false);
  });

  it("says which AI variable is missing, and forgives case and quotes in the provider name", () => {
    expect(aiSetupState({})).toBe("off");
    expect(aiSetupState({ FEMICID_AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "test-key" })).toBe("ready");
    expect(aiSetupState({ FEMICID_AI_PROVIDER: ' "Anthropic" ', ANTHROPIC_API_KEY: "test-key" })).toBe("ready");
    expect(aiSetupState({ FEMICID_AI_PROVIDER: "anthropic" })).toBe("missing_key");
    expect(aiSetupState({ ANTHROPIC_API_KEY: "test-key" })).toBe("provider_value");
    expect(aiSetupState({ FEMICID_AI_PROVIDER: "openai", ANTHROPIC_API_KEY: "test-key" })).toBe("provider_value");
  });

  it("asks for the server-side refusal fallback only on models that have one", () => {
    expect(hasServerSideFallback("claude-opus-5-5")).toBe(true);
    expect(hasServerSideFallback("claude-sonnet-5-5")).toBe(true);
    expect(hasServerSideFallback("claude-haiku-5-5")).toBe(false);
  });

  it("recognises more words for a woman or girl, but not 'față'", () => {
    expect(matchesTopic("Fetiță ucisă de tatăl ei într-un sat fictiv")).toBe(true);
    expect(matchesTopic("minora ucisa de un vecin intr-un oras fictiv")).toBe(true);
    expect(matchesTopic("Bărbat ucis în fața blocului într-un oraș fictiv")).toBe(false);
    expect(matchesTopic("Crima din fața unui bar fictiv")).toBe(false);
  });

  it("broad discovery keeps any killing except one whose only named victim is a man", () => {
    expect(matchesTopic("Crimă într-un sat fictiv din Vaslui", "broad")).toBe(true);
    expect(matchesTopic("Un tânăr a fost ucis, iubita lui a fost reținută", "broad")).toBe(true);
    expect(matchesTopic("Un bărbat și-a ucis soția într-un sat fictiv", "broad")).toBe(true);
    expect(matchesTopic("barbatul a ucis-o dupa o cearta", "broad")).toBe(true);
    expect(matchesTopic("barbat ucis in bataie intr-un sat fictiv", "broad")).toBe(false);
    expect(matchesTopic("Tânăr înjunghiat mortal într-un bar fictiv", "broad")).toBe(false);
    expect(matchesTopic("Echipa a câștigat meciul", "broad")).toBe(false);
  });

  it("treats anniversaries and retrospectives without a described femicide as not relevant", () => {
    const anniversary = {
      title: "La 37 de ani de la masacrul dintr-un oraș fictiv",
      summary: null,
      text: "La 37 de ani de la masacrul dintr-un oraș fictiv, procurorul vorbește despre cei uciși, între care și o femeie.",
    };
    expect(heuristicExtraction(anniversary, null)).toMatchObject({ classification: "not_relevant", report_type: "historical" });
  });

  it("sends a woman found dead to review, not to 'possible femicide'", () => {
    const found = {
      title: "Tragedie în Cluj-Napoca! O tânără găsită fără viață lângă o clădire (fictiv)",
      summary: null,
      text: "O tânără de 21 de ani a fost găsită fără viață lângă o clădire. Ea era originară din județul Bistrița-Năsăud. Polițiștii cercetează cazul.",
    };
    expect(matchesTopic(found.title)).toBe(true);
    const e = heuristicExtraction(found, null);
    expect(e.classification).toBe("requires_review");
    expect(e.county).toBeNull();
  });
});
