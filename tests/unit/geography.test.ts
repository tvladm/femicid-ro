import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { COUNTRIES, countryOf, getRegion } from "@/lib/geography/countries";
import { COUNTIES, COUNTY_CODES, getCountyBySlug, isCountyCode, stripDiacritics } from "@/lib/geography/counties";
import { DISTRICT_CODES, DISTRICTS_BY_NAME } from "@/lib/geography/moldova";
import { MOLDOVA_MAP } from "@/lib/geography/moldova-map";
import { parsePlace, writePlace, type Place } from "@/lib/geography/place";
import { ROMANIA_MAP } from "@/lib/geography/romania-map";

describe("county registry", () => {
  it("contains exactly 42 first-level units (41 counties + Bucharest)", () => {
    expect(COUNTY_CODES).toHaveLength(42);
    expect(new Set(COUNTY_CODES).size).toBe(42);
    expect(COUNTIES.filter((c) => c.kind === "county")).toHaveLength(41);
    expect(COUNTIES.filter((c) => c.kind === "municipality").map((c) => c.code)).toEqual(["B"]);
  });

  it("uses ISO 3166-2:RO codes and correct comma-below diacritics", () => {
    const byCode = Object.fromEntries(COUNTIES.map((c) => [c.code, c.name]));
    expect(byCode).toMatchObject({
      AG: "Argeș", BC: "Bacău", BN: "Bistrița-Năsăud", BT: "Botoșani", BV: "Brașov", BR: "Brăila",
      B: "București", BZ: "Buzău", CS: "Caraș-Severin", CL: "Călărași", CT: "Constanța",
      DB: "Dâmbovița", GL: "Galați", IL: "Ialomița", IS: "Iași", MM: "Maramureș",
      MH: "Mehedinți", MS: "Mureș", NT: "Neamț", SJ: "Sălaj", TM: "Timiș", VL: "Vâlcea",
    });
    for (const c of COUNTIES) {
      expect(c.iso).toBe(`RO-${c.code}`);
      // No legacy cedilla characters (ş ţ Ş Ţ).
      expect(c.name).not.toMatch(/[şţŞŢ]/);
    }
  });

  it("resolves ASCII slugs", () => {
    expect(getCountyBySlug("bistrita-nasaud")?.code).toBe("BN");
    expect(getCountyBySlug("iasi")?.code).toBe("IS");
    expect(getCountyBySlug("bucuresti")?.code).toBe("B");
    expect(stripDiacritics("Ștefănești Țânțăreni")).toBe("Stefanesti Tantareni");
  });
});

describe("generated map geometry", () => {
  it("has one path per unit, matching the registry exactly", () => {
    const codes = ROMANIA_MAP.counties.map((c) => c.code).sort();
    expect(codes).toEqual([...COUNTY_CODES].sort());
    for (const c of ROMANIA_MAP.counties) expect(c.d.startsWith("M")).toBe(true);
  });

  it("uses a tight viewBox that contains every county", () => {
    const { width, height, counties } = ROMANIA_MAP;
    const minX = Math.min(...counties.map((c) => c.bounds[0]));
    const minY = Math.min(...counties.map((c) => c.bounds[1]));
    const maxX = Math.max(...counties.map((c) => c.bounds[2]));
    const maxY = Math.max(...counties.map((c) => c.bounds[3]));
    expect(minX).toBeGreaterThanOrEqual(0);
    expect(minY).toBeGreaterThanOrEqual(0);
    expect(maxX).toBeLessThanOrEqual(width);
    expect(maxY).toBeLessThanOrEqual(height);
    // Less than 1% dead space on each side.
    expect(minX).toBeLessThan(width * 0.01);
    expect(width - maxX).toBeLessThan(width * 0.01);
    expect(minY).toBeLessThan(height * 0.01);
    expect(height - maxY).toBeLessThan(height * 0.01);
    // Romania is wider than tall (~1.4:1) — guards against a distorted projection.
    expect(width / height).toBeGreaterThan(1.3);
    expect(width / height).toBeLessThan(1.55);
  });

  it("places every label inside its county's bounding box", () => {
    for (const c of ROMANIA_MAP.counties) {
      const [x, y] = c.label;
      expect(x).toBeGreaterThan(c.bounds[0]);
      expect(x).toBeLessThan(c.bounds[2]);
      expect(y).toBeGreaterThan(c.bounds[1]);
      expect(y).toBeLessThan(c.bounds[3]);
    }
  });

  it("keeps Bucharest inside Ilfov and geographically small", () => {
    const b = ROMANIA_MAP.counties.find((c) => c.code === "B")!;
    const ilfov = ROMANIA_MAP.counties.find((c) => c.code === "IF")!;
    expect(b.bounds[0]).toBeGreaterThan(ilfov.bounds[0]);
    expect(b.bounds[1]).toBeGreaterThan(ilfov.bounds[1]);
    expect(b.bounds[2]).toBeLessThan(ilfov.bounds[2]);
    expect(b.bounds[3]).toBeLessThan(ilfov.bounds[3]);
    expect(b.area).toBeLessThan(ilfov.area);
  });

  it("source dataset has 42 features with ISO codes", () => {
    const source = JSON.parse(readFileSync("data/geography/source/ne_10m_admin_1_romania.geojson", "utf8"));
    const isos = source.features.map((f: { properties: { iso_3166_2: string } }) => f.properties.iso_3166_2).sort();
    expect(isos).toEqual(COUNTY_CODES.map((c) => `RO-${c}`).sort());
  });
});

describe("the Republic of Moldova", () => {
  const { width, height, districts } = MOLDOVA_MAP;

  /** Even-odd rule over all the rings of a path. */
  function contains(d: string, [x, y]: [number, number]): boolean {
    let inside = false;
    for (const ring of d.split("Z").filter(Boolean)) {
      const points = ring.slice(1).split("L").map((p) => p.split(",").map(Number));
      points.forEach(([x1, y1], i) => {
        const [x0, y0] = points[(i || points.length) - 1];
        if (y0 > y !== y1 > y && x < x0 + ((y - y0) / (y1 - y0)) * (x1 - x0)) inside = !inside;
      });
    }
    return inside;
  }

  it("has 37 units, whose codes cannot be taken for Romanian counties", () => {
    expect(new Set(DISTRICT_CODES).size).toBe(37);
    expect(DISTRICT_CODES.filter(isCountyCode)).toEqual([]);
    expect(new Set(DISTRICTS_BY_NAME.map((d) => d.name)).size).toBe(37);
  });

  it("writes the names with comma-below diacritics, in alphabetical order", () => {
    const names = DISTRICTS_BY_NAME.map((d) => d.name);
    for (const name of names) expect(name).not.toMatch(/[şţŞŢ]/);
    expect(names).toEqual(expect.arrayContaining(["Bălți", "Căușeni", "Chișinău", "Fălești", "Hîncești", "Șoldănești", "Ștefan Vodă"]));
    expect(names.slice(0, 2)).toEqual(["Anenii Noi", "Basarabeasca"]);
    expect(names.at(-1)).toBe("Ungheni");
  });

  it("draws every unit once, inside a tight viewBox with the country's proportions", () => {
    expect(districts.map((d) => d.code)).toEqual([...DISTRICT_CODES].sort());
    const [minX, minY, maxX, maxY] = [0, 1, 2, 3].map((i) => Math[i < 2 ? "min" : "max"](...districts.map((d) => d.bounds[i])));
    for (const gap of [minX, minY, width - maxX, height - maxY]) {
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(width * 0.01);
    }
    // 265 km from west to east, 338 km from north to south.
    expect(width / height).toBeCloseTo(265 / 338, 2);
  });

  it("writes every name on its own district", () => {
    const outside = districts.filter((d) => d.label.outside);
    for (const { code, label } of districts) {
      expect(label.lines.join(" ")).toBe(getRegion(code).name);
      const under = districts.filter((d) => contains(d.d, label.at)).map((d) => d.code);
      expect(under).toEqual(label.outside ? [] : [code]);
    }
    // Two are too narrow: their names stand next to them, over no other district.
    expect(outside.map((d) => d.label.lines[0]).sort()).toEqual(["Basarabeasca", "Transnistria"]);
    for (const { label } of outside) {
      const [x, y] = label.at;
      for (let dx = 0; dx <= label.lines[0].length * 14; dx += 5) {
        for (const dy of [-9, 0, 9]) expect(districts.some((d) => contains(d.d, [x + dx, y + dy]))).toBe(false);
      }
    }
  });
});

describe("places in addresses", () => {
  const read = (query: string) => parsePlace(new URLSearchParams(query));
  const write = (place: Place) => {
    const params = new URLSearchParams();
    writePlace(params, place);
    return params.toString();
  };

  it("have one address for every country and region, and back", () => {
    const places = Object.values(COUNTRIES).flatMap(({ key, regions }): Place[] => [
      { country: key, county: null },
      ...regions.map((r) => ({ country: key, county: r.code })),
    ]);
    expect(places).toHaveLength(2 + 42 + 37);
    expect(new Set(places.map(write)).size).toBe(places.length);
    for (const place of places) {
      expect(read(write(place))).toEqual(place);
      if (place.county) expect(countryOf(place.county)).toBe(place.country);
    }
    expect(["", "judet=cluj", "tara=moldova", "raion=chisinau"].map((query) => write(read(query)))).toEqual([
      "",
      "judet=cluj",
      "tara=moldova",
      "raion=chisinau",
    ]);
  });

  it("tell apart the two regions called Călărași", () => {
    expect(read("judet=calarasi")).toEqual({ country: "ro", county: "CL" });
    expect(read("raion=calarasi")).toEqual({ country: "md", county: "MD-CL" });
  });

  it("open the whole country when the region does not exist", () => {
    expect(read("judet=narnia")).toEqual({ country: "ro", county: null });
    expect(read("raion=narnia")).toEqual({ country: "md", county: null });
    expect(read("tara=narnia")).toEqual({ country: "ro", county: null });
  });
});
