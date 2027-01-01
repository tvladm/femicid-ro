import { describe, expect, it } from "vitest";
import { currentYearInBucharest, formatRomanianDate, todayInBucharest } from "@/lib/formatting/dates";
import { headlineOf } from "@/lib/formatting/headline";
import { CASE_NOUN, SOURCE_NOUN, formatQuantity, needsDe } from "@/lib/formatting/plural";
import { countyCountPhrase, nationalSummary, pendingSummary, sentenceToText } from "@/lib/formatting/summary";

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

describe("headlines", () => {
  const shown = (title: string, publicationName: string | null, url = "https://www.exemplu-fictiv.ro/stiri/1") => headlineOf({ title, publicationName, url });

  it("are shown without the publication's own name at the end", () => {
    expect(shown("Un caz fictiv - Știrile ProTV", "Știrile ProTV")).toBe("Un caz fictiv");
    expect(shown("Un caz fictiv - Știrile ProTV", "Stirile ProTV")).toBe("Un caz fictiv");
    expect(shown("Un caz fictiv • Newsweek România", "Newsweek România")).toBe("Un caz fictiv");
    // Known from the address when the publication is recorded under another name.
    expect(shown("Un caz fictiv | Exemplu-Fictiv.ro", null)).toBe("Un caz fictiv");
    expect(shown("Un caz fictiv - HotNews.ro", "HotNews", "https://hotnews.ro/un-caz-1")).toBe("Un caz fictiv");
    expect(shown("Alt caz fictiv – Ziarul Fictiv", "Ziarul Fictiv", "/demonstrativ/articol/1")).toBe("Alt caz fictiv");
  });

  it("keep everything else", () => {
    for (const title of [
      "Un caz fictiv - VIDEO",
      "Un caz fictiv - Alt Ziar",
      "Ce scrie Ziarul Fictiv despre un caz",
      "Un bărbat fictiv s-a predat",
      "Ziarul Fictiv",
      "- Ziarul Fictiv",
    ]) {
      expect(shown(title, "Ziarul Fictiv")).toBe(title);
    }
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
  it("describes a year and emphasises the quantity", () => {
    const sentence = nationalSummary(44, { kind: "year", year: 2026 }, 2026, range);
    expect(sentence.emphasis).toBe("44 de cazuri");
    expect(sentenceToText(sentence)).toBe("În 2026 am documentat 44 de cazuri de femicid în România.");
    expect(sentenceToText(nationalSummary(1, { kind: "year", year: 2024 }, 2026, range))).toBe(
      "În 2024 am documentat un caz de femicid în România.",
    );
  });
  it("says when nothing is documented, and that the current year is not over", () => {
    expect(sentenceToText(nationalSummary(0, { kind: "year", year: 2027 }, 2027, range))).toBe(
      "În 2027 nu am documentat până acum niciun caz de femicid în România.",
    );
    expect(sentenceToText(nationalSummary(0, { kind: "year", year: 2023 }, 2027, range))).toBe(
      "În 2023 nu am documentat niciun caz de femicid în România.",
    );
    expect(sentenceToText(nationalSummary(0, { kind: "all" }, 2027, null))).toBe("Nu am documentat încă niciun caz de femicid în România.");
  });
  it("describes all years together, up to the current one even without a case in it", () => {
    for (const currentYear of [2026, 2027]) {
      expect(sentenceToText(nationalSummary(135, { kind: "all" }, currentYear, range))).toBe(
        `Din 2024 până în ${currentYear} am documentat 135 de cazuri de femicid în România.`,
      );
    }
    expect(sentenceToText(nationalSummary(3, { kind: "all" }, 2026, { first: 2026, last: 2026 }))).toBe(
      "În 2026 am documentat 3 cazuri de femicid în România.",
    );
  });
  it("names another country, without saying that it had no cases before any was added", () => {
    expect(sentenceToText(nationalSummary(12, { kind: "year", year: 2026 }, 2026, range, "Republica Moldova"))).toBe(
      "În 2026 am documentat 12 cazuri de femicid în Republica Moldova.",
    );
    expect(sentenceToText(pendingSummary({ kind: "year", year: 2026 }, "Republica Moldova"))).toBe(
      "Pentru 2026 nu am adăugat încă niciun caz din Republica Moldova.",
    );
    expect(sentenceToText(pendingSummary({ kind: "all" }, "Republica Moldova"))).toBe(
      "Nu am adăugat încă niciun caz din Republica Moldova.",
    );
  });
  it("builds county phrases", () => {
    expect(countyCountPhrase(4, { kind: "year", year: 2026 }, range)).toBe("4 cazuri documentate în 2026");
    expect(countyCountPhrase(1, { kind: "year", year: 2026 }, range)).toBe("1 caz documentat în 2026");
    expect(countyCountPhrase(0, { kind: "year", year: 2026 }, range)).toBe("Niciun caz documentat în 2026");
    expect(countyCountPhrase(21, { kind: "all" }, range)).toBe("21 de cazuri documentate din 2024 până în prezent");
  });
});
