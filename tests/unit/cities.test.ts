import { describe, expect, it } from "vitest";
import { countyInHeadline, countyOfPlace, isVillageIn, MUNICIPALITY_COUNTY, TOWN_COUNTY } from "@/lib/geography/cities";
import { COUNTIES } from "@/lib/geography/counties";
import { countyOfReport, withCounty, type Extraction } from "@/lib/ingestion/extraction";

describe("county of a city", () => {
  it("knows every municipality once, and at least one in every county but Ilfov", () => {
    expect(MUNICIPALITY_COUNTY.size).toBe(103);
    const covered = new Set(MUNICIPALITY_COUNTY.values());
    expect(COUNTIES.filter((c) => !covered.has(c.code)).map((c) => c.code)).toEqual(["IF"]);
    expect([...TOWN_COUNTY.keys()].filter((k) => MUNICIPALITY_COUNTY.has(k))).toEqual([]);
  });

  it("finds the county from a city, however it is written", () => {
    const cases: Record<string, string> = {
      Buzău: "BZ", "municipiul Buzău": "BZ", Iasi: "IS", "Cluj-Napoca": "CJ", "Cluj Napoca": "CJ", "Tg. Jiu": "GJ", "Tîrgu Mureș": "MS",
      "Rm. Vâlcea": "VL", "Drobeta Turnu Severin": "MH", "orașul Năvodari": "CT", "Sectorul 3": "B", "București, sector 6": "B",
      "Popești-Leordeni, Ilfov": "IF", "comuna Valea Fictivă, județul Suceava": "SV", "satul Fictiv din Iași": "IS", Prahova: "PH",
    };
    for (const [place, county] of Object.entries(cases)) expect([place, countyOfPlace(place)]).toEqual([place, county]);
  });

  it("does not guess", () => {
    for (const place of [null, "", "Valea Fictivă", "comuna Buzău", "satul Roman", "Săcele", "lângă Buzău", "între Iași și Vaslui", "Iași, Vaslui", "Odobești"]) {
      expect([place, countyOfPlace(place)]).toEqual([place, null]);
    }
    expect(countyOfPlace("Slatina", "rural")).toBeNull();
    expect(countyOfPlace("Slatina, Suceava", "rural")).toBe("SV");
    expect(countyOfPlace("Săcele", "urban")).toBe("BV");
    expect(isVillageIn("Călărași", "Crima din comuna Călărași (fictiv)")).toBe(true);
    expect(isVillageIn("Călărași", "Crima din municipiul Călărași (fictiv)")).toBe(false);
  });

  it("reads the place of the killing from the headline, not where someone is from", () => {
    expect(countyInHeadline("Crimă înfiorătoare în Buzău (fictiv)")).toBe("BZ");
    expect(countyInHeadline("Femicid de Crăciun la Bârlad (fictiv)")).toBe("VS");
    expect(countyInHeadline("Femeie ucisă de soț într-un sat din Iași (fictiv)")).toBeNull();
    expect(countyInHeadline("Un bărbat din Buzău și-a ucis partenera (fictiv)")).toBeNull();
    expect(countyInHeadline("Femeie ucisă de soț. Bărbatul, prins la Iași (fictiv)")).toBeNull();
    expect(countyInHeadline("Bărbatul care și-a ucis soția, judecat la Cluj (fictiv)")).toBeNull();
    expect(countyInHeadline("Crimă la Iași și crimă la Vaslui (fictiv)")).toBeNull();
    expect(countyInHeadline("Dubla crimă de la Iași, reconstituită (fictiv)")).toBe("IS");
    expect(countyInHeadline("Femeie ucisă de fiul venit cu cuțitul de la București (fictiv)")).toBeNull();
    expect(countyInHeadline("Femeie ucisă în Capitală, de soț (fictiv)")).toBe("B");
    expect(countyInHeadline("Femeie ucisă în Capitală")).toBe("B");
    expect(countyInHeadline("Pedeapsă pentru orice crimă comisă în capitala Washington (fictiv)")).toBeNull();
  });
});

describe("county of a report", () => {
  const report = (over: Partial<Extraction>): Extraction => ({
    is_candidate: true, classification: "possible_femicide", incident_type: "completed_homicide", report_type: "new_incident", multiple_incidents: false,
    incident_date: null, incident_date_precision: null, county: null, locality: null, area_type: null, victim_count: 1, victims: [],
    perpetrator_relationship: null, previous_domestic_violence: null, previous_protection_order: null, previous_threats: null,
    classification_reason: "Text de test.", supporting_evidence: [], contradictions: [], requires_human_review: true, unsupported_fields: [], notes: [], ...over,
  });
  const title = "Femeie ucisă de partener (fictiv)";

  it("fills in the county with the quote that names the city", () => {
    const e = withCounty(report({ locality: "Buzău", supporting_evidence: [{ field: "locality", quote: "o locuință din Buzău" }] }), title);
    expect(e.county).toBe("BZ");
    expect(e.supporting_evidence).toContainEqual({ field: "county", quote: "o locuință din Buzău" });
    expect(e.unsupported_fields).toEqual([]);
    expect(e.notes).toEqual(["Județul a fost completat din localitatea numită în articol."]);
    expect(withCounty(report({ locality: "Buzău" }), title).unsupported_fields).toEqual(["county"]);
  });

  it("keeps the county the article states, and stays unknown for villages, places abroad and rejected articles", () => {
    expect(withCounty(report({ county: "SV", locality: "Iași" }), title).county).toBe("SV");
    expect(countyOfReport(report({ locality: "Călărași", supporting_evidence: [{ field: "locality", quote: "în comuna Călărași" }] }), title)).toBeNull();
    expect(countyOfReport(report({ locality: "Buzău" }), "Femeie din Buzău, ucisă în Spania (fictiv)")).toBeNull();
    expect(withCounty(report({ classification: "not_relevant", locality: "Buzău" }), title).county).toBeNull();
  });
});
