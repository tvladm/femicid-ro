import { describe, expect, it } from "vitest";
import { normalizeArticleUrl } from "@/lib/admin/urls";
import { parseArticleFields, parseCaseFields, partialDateError } from "@/lib/admin/validation";

const TODAY = "2026-12-20";

function form(entries: Record<string, string | string[]>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) for (const value of Array.isArray(v) ? v : [v]) fd.append(k, value);
  return fd;
}

const BASE_CASE = {
  displayTitle: "",
  incidentDatePrecision: "",
  incidentDate: "",
  countyCode: "",
  locality: "",
  areaType: "",
  victimCount: "",
  perpetratorRelationship: "",
  previousViolenceReported: "",
  protectionOrderIssued: "",
  previousThreatsDocumented: "",
  classificationStatus: "needs_verification",
  internalNotes: "",
};

describe("normalizeArticleUrl", () => {
  it("accepts public http(s) URLs and strips fragments and tracking parameters", () => {
    expect(normalizeArticleUrl(" https://WWW.Exemplu.ro/stiri/a?id=3&utm_source=fb&fbclid=x#comentarii ")).toEqual({
      ok: true,
      url: "https://www.exemplu.ro/stiri/a?id=3",
    });
    expect(normalizeArticleUrl("http://exemplu.ro/a").ok).toBe(true);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<script>",
    "ftp://exemplu.ro/a",
    "https://user:pass@exemplu.ro/a",
    "http://localhost:3000/a",
    "http://127.0.0.1/a",
    "http://[::1]/a",
    "http://10.0.0.5/a",
    "https://intranet/a",
    "https://server.internal/a",
    "exemplu.ro/fara-protocol",
    "",
  ])("rejects %s", (url) => {
    expect(normalizeArticleUrl(url).ok).toBe(false);
  });

  it("accepts fictional demonstration paths only when allowed", () => {
    expect(normalizeArticleUrl("/demonstrativ/articol/demo-art-0001").ok).toBe(false);
    expect(normalizeArticleUrl("/demonstrativ/articol/demo-art-0001", { allowDemo: true })).toEqual({
      ok: true,
      url: "/demonstrativ/articol/demo-art-0001",
    });
    expect(normalizeArticleUrl("/demonstrativ/../admin", { allowDemo: true }).ok).toBe(false);
  });
});

describe("partialDateError", () => {
  it("validates each precision", () => {
    expect(partialDateError("2026-02-28", "day", TODAY)).toBeNull();
    expect(partialDateError("2026-02-30", "day", TODAY)).not.toBeNull();
    expect(partialDateError("2026-13", "month", TODAY)).not.toBeNull();
    expect(partialDateError("2026-03", "month", TODAY)).toBeNull();
    expect(partialDateError("26", "year", TODAY)).not.toBeNull();
    expect(partialDateError("1999", "year", TODAY)).not.toBeNull();
  });

  it("rejects future dates at every precision", () => {
    expect(partialDateError("2026-12-21", "day", TODAY)).toMatch(/viitor/);
    expect(partialDateError("2027-01", "month", TODAY)).toMatch(/viitor/);
    expect(partialDateError("2027", "year", TODAY)).toMatch(/viitor/);
    expect(partialDateError("2026-12", "month", TODAY)).toBeNull();
  });
});

describe("parseCaseFields", () => {
  it("stores every empty field as null (unknown), never as false or 0", () => {
    const result = parseCaseFields(form(BASE_CASE), TODAY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toEqual({
      displayTitle: null,
      incidentDate: null,
      incidentDatePrecision: null,
      countyCode: null,
      locality: null,
      areaType: null,
      victimCount: null,
      victimAges: [],
      perpetratorRelationship: null,
      previousViolenceReported: null,
      protectionOrderIssued: null,
      previousThreatsDocumented: null,
      classificationStatus: "needs_verification",
      internalNotes: null,
    });
  });

  it("parses known values and one age slot per victim", () => {
    const result = parseCaseFields(
      form({
        ...BASE_CASE,
        incidentDatePrecision: "month",
        incidentDate: "2026-03",
        countyCode: "CJ",
        locality: "  Localitate  ",
        areaType: "rural",
        victimCount: "2",
        victimAge: ["34", ""],
        perpetratorRelationship: "former_partner",
        previousViolenceReported: "true",
        protectionOrderIssued: "false",
        classificationStatus: "meets_criteria",
      }),
      TODAY,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({
      incidentDate: "2026-03",
      incidentDatePrecision: "month",
      countyCode: "CJ",
      locality: "Localitate",
      victimCount: 2,
      victimAges: [34, null],
      previousViolenceReported: true,
      protectionOrderIssued: false,
      previousThreatsDocumented: null,
    });
  });

  it("ignores a date value when the precision is unknown", () => {
    const result = parseCaseFields(form({ ...BASE_CASE, incidentDate: "2026-03-01" }), TODAY);
    expect(result.ok && result.data.incidentDate).toBeNull();
  });

  it("reports field errors", () => {
    const result = parseCaseFields(
      form({ ...BASE_CASE, countyCode: "XX", victimCount: "0", classificationStatus: "published" }),
      TODAY,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(["classificationStatus", "countyCode", "victimCount"]);

    const future = parseCaseFields(form({ ...BASE_CASE, incidentDatePrecision: "day", incidentDate: "2027-01-01" }), TODAY);
    expect(!future.ok && future.errors.incidentDate).toMatch(/viitor/);

    const age = parseCaseFields(form({ ...BASE_CASE, victimCount: "1", victimAge: "130" }), TODAY);
    expect(!age.ok && age.errors.victimAges).toBeTruthy();
  });
});

describe("parseArticleFields", () => {
  it("normalizes the URL and requires every field", () => {
    const ok = parseArticleFields(
      form({ url: "https://exemplu.ro/a?utm_medium=x", title: " Titlu ", publicationName: "Publicație", publishedOn: "2026-12-01" }),
      { today: TODAY, allowDemo: false },
    );
    expect(ok).toEqual({
      ok: true,
      data: { url: "https://exemplu.ro/a", title: "Titlu", publicationName: "Publicație", publishedOn: "2026-12-01" },
    });

    const bad = parseArticleFields(form({ "article.url": "javascript:x", "article.title": "", "article.publicationName": "", "article.publishedOn": "2030-01-01" }), {
      today: TODAY,
      allowDemo: false,
      prefix: "article.",
    });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(Object.keys(bad.errors).sort()).toEqual(["article.publicationName", "article.publishedOn", "article.title", "article.url"]);
    expect(bad.errors["article.publishedOn"]).toMatch(/publicării/);
  });
});
