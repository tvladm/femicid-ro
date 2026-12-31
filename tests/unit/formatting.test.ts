import { describe, expect, it } from "vitest";
import { currentYearInBucharest, formatRomanianDate, todayInBucharest } from "@/lib/formatting/dates";
import { CASE_NOUN, SOURCE_NOUN, formatQuantity, needsDe } from "@/lib/formatting/plural";
import { countyCountPhrase, nationalSummary, sentenceToText, statisticsLead } from "@/lib/formatting/summary";

describe("Romanian dates", () => {
  it("formats day, month and year precision", () => {
    expect(formatRomanianDate("2026-12-14")).toBe("14 decembrie 2026");
    expect(formatRomanianDate("2025-02-03")).toBe("3 februarie 2025");
    expect(formatRomanianDate("2024-01-01")).toBe("1 ianuarie 2024");
    expect(formatRomanianDate("2026-05")).toBe("mai 2026");
    expect(formatRomanianDate("2026")).toBe("2026");
    expect(() => formatRomanianDate("14.12.2026")).toThrow();
  });

  it("uses the Europe/Bucharest calendar day", () => {
    // 22:30 UTC on 31 Dec is already 1 January in Bucharest (UTC+2).
    const instant = new Date("2025-12-31T22:30:00Z");
    expect(todayInBucharest(instant)).toBe("2026-01-01");
    expect(currentYearInBucharest(instant)).toBe(2026);
  });
});

describe("Romanian quantities", () => {
  it.each([
    [0, "0 cazuri"],
    [1, "1 caz"],
    [2, "2 cazuri"],
    [19, "19 cazuri"],
    [20, "20 de cazuri"],
    [52, "52 de cazuri"],
    [100, "100 de cazuri"],
    [101, "101 cazuri"],
    [119, "119 cazuri"],
    [120, "120 de cazuri"],
  ])("%i → %s", (n, expected) => {
    expect(formatQuantity(n, CASE_NOUN)).toBe(expected);
  });

  it("handles feminine nouns and the 'de' rule", () => {
    expect(formatQuantity(3, SOURCE_NOUN)).toBe("3 surse");
    expect(needsDe(1000)).toBe(true);
    expect(needsDe(1005)).toBe(false);
  });
});

describe("summary sentences", () => {
  const range = { first: 2024, last: 2026 };
  it("describes the ongoing year", () => {
    expect(sentenceToText(nationalSummary(52, { kind: "year", year: 2026 }, 2026, range))).toBe(
      "În 2026, până în prezent, au fost documentate 52 de cazuri de femicid în România.",
    );
  });
  it("uses the singular and past years correctly", () => {
    expect(sentenceToText(nationalSummary(1, { kind: "year", year: 2024 }, 2026, range))).toBe(
      "În 2024 a fost documentat 1 caz de femicid în România.",
    );
    expect(sentenceToText(nationalSummary(0, { kind: "year", year: 2027 }, 2027, range))).toBe(
      "În 2027 nu a fost documentat până în prezent niciun caz de femicid în România.",
    );
  });
  it("describes all periods", () => {
    expect(sentenceToText(nationalSummary(135, { kind: "all" }, 2026, range))).toBe(
      "Din 2024 până în prezent au fost documentate 135 de cazuri de femicid în România.",
    );
  });
  it("builds county phrases", () => {
    expect(countyCountPhrase(4, { kind: "year", year: 2026 }, range)).toBe("4 cazuri documentate în 2026");
    expect(countyCountPhrase(1, { kind: "year", year: 2026 }, range)).toBe("1 caz documentat în 2026");
    expect(countyCountPhrase(0, { kind: "year", year: 2026 }, range)).toBe("Niciun caz documentat în 2026");
    expect(countyCountPhrase(21, { kind: "all" }, range)).toBe("21 de cazuri documentate din 2024 până în prezent");
  });
});

describe("statistics opening sentence", () => {
  const base = { range: { first: 2025, last: 2026 }, cutoff: "2026-12-15", county: null, comparison: null };
  const comparison = { year: 2026, previousYear: 2025, current: 46, previous: 45, throughMonthDay: "12-15", fullYear: false };
  const text = (over: Partial<Parameters<typeof statisticsLead>[0]>) =>
    sentenceToText(statisticsLead({ ...base, total: 46, period: { kind: "year", year: 2026 }, ...over }));

  it("compares an unfinished year with the same span of the year before", () => {
    expect(text({ comparison })).toBe(
      "Din 1 ianuarie până la 15 decembrie 2026 au fost documentate 46 de cazuri, față de 45 în aceeași perioadă din 2025.",
    );
  });

  it("compares full years with full years", () => {
    expect(
      text({
        total: 1,
        cutoff: "2026-12-31",
        county: "CJ",
        comparison: { ...comparison, previous: 3, throughMonthDay: "12-31", fullYear: true },
      }),
    ).toBe("În județul Cluj, în 2026 a fost documentat 1 caz, față de 3 în 2025.");
  });

  it("covers all periods and empty selections", () => {
    expect(text({ total: 135, period: { kind: "all" } })).toBe("Din 2025 până la 15 decembrie 2026 au fost documentate 135 de cazuri.");
    expect(text({ total: 0, period: { kind: "year", year: 2025 } })).toBe("În 2025 nu a fost documentat niciun caz.");
  });
});
