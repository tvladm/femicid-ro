/**
 * Authoritative registry of Romania's 42 first-level administrative units:
 * 41 counties (județe) and the Municipality of Bucharest.
 *
 * Codes follow ISO 3166-2:RO (the same two-letter codes used on Romanian
 * vehicle registration plates); "B" is Bucharest. Names use correct Romanian
 * diacritics (comma-below ș/ț).
 *
 * This is the single source of truth for county names, codes and slugs.
 * Never hardcode county names elsewhere.
 */

export const COUNTY_CODES = [
  "AB", "AR", "AG", "BC", "BH", "BN", "BT", "BV", "BR", "B",
  "BZ", "CS", "CL", "CJ", "CT", "CV", "DB", "DJ", "GL", "GR",
  "GJ", "HR", "HD", "IL", "IS", "IF", "MM", "MH", "MS", "NT",
  "OT", "PH", "SM", "SJ", "SB", "SV", "TR", "TM", "TL", "VS",
  "VL", "VN",
] as const;

export type CountyCode = (typeof COUNTY_CODES)[number];

export type CountyKind = "county" | "municipality";

export interface County {
  code: CountyCode;
  /** ISO 3166-2 subdivision code, e.g. "RO-CJ". */
  iso: `RO-${CountyCode}`;
  /** Official Romanian name with diacritics, e.g. "Bistrița-Năsăud". */
  name: string;
  /** URL-safe ASCII slug used in query strings, e.g. "bistrita-nasaud". */
  slug: string;
  kind: CountyKind;
  /**
   * Phrase used in running text: "județul Cluj", "municipiul București".
   * Kept here so grammar stays consistent across the interface.
   */
  locative: string;
}

function county(code: CountyCode, name: string, kind: CountyKind = "county"): County {
  return {
    code,
    iso: `RO-${code}`,
    name,
    slug: toSlug(name),
    kind,
    locative: kind === "municipality" ? `municipiul ${name}` : `județul ${name}`,
  };
}

/** Removes Romanian diacritics (both comma-below and legacy cedilla forms). */
export function stripDiacritics(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function toSlug(value: string): string {
  return stripDiacritics(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export const COUNTIES: readonly County[] = [
  county("AB", "Alba"),
  county("AR", "Arad"),
  county("AG", "Argeș"),
  county("BC", "Bacău"),
  county("BH", "Bihor"),
  county("BN", "Bistrița-Năsăud"),
  county("BT", "Botoșani"),
  county("BV", "Brașov"),
  county("BR", "Brăila"),
  county("B", "București", "municipality"),
  county("BZ", "Buzău"),
  county("CS", "Caraș-Severin"),
  county("CL", "Călărași"),
  county("CJ", "Cluj"),
  county("CT", "Constanța"),
  county("CV", "Covasna"),
  county("DB", "Dâmbovița"),
  county("DJ", "Dolj"),
  county("GL", "Galați"),
  county("GR", "Giurgiu"),
  county("GJ", "Gorj"),
  county("HR", "Harghita"),
  county("HD", "Hunedoara"),
  county("IL", "Ialomița"),
  county("IS", "Iași"),
  county("IF", "Ilfov"),
  county("MM", "Maramureș"),
  county("MH", "Mehedinți"),
  county("MS", "Mureș"),
  county("NT", "Neamț"),
  county("OT", "Olt"),
  county("PH", "Prahova"),
  county("SM", "Satu Mare"),
  county("SJ", "Sălaj"),
  county("SB", "Sibiu"),
  county("SV", "Suceava"),
  county("TR", "Teleorman"),
  county("TM", "Timiș"),
  county("TL", "Tulcea"),
  county("VS", "Vaslui"),
  county("VL", "Vâlcea"),
  county("VN", "Vrancea"),
];

const BY_CODE = new Map<CountyCode, County>(COUNTIES.map((c) => [c.code, c]));
const BY_SLUG = new Map<string, County>(COUNTIES.map((c) => [c.slug, c]));

export function isCountyCode(value: string): value is CountyCode {
  return BY_CODE.has(value as CountyCode);
}

export function getCounty(code: CountyCode): County {
  const found = BY_CODE.get(code);
  if (!found) throw new Error(`Unknown county code: ${code}`);
  return found;
}

export function getCountyBySlug(slug: string): County | undefined {
  return BY_SLUG.get(slug.toLowerCase());
}

/** Counties sorted alphabetically by Romanian name (locale-aware). */
export const COUNTIES_BY_NAME: readonly County[] = [...COUNTIES].sort((a, b) =>
  a.name.localeCompare(b.name, "ro"),
);
