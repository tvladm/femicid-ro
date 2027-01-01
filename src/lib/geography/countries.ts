import { COUNTIES_BY_NAME, toSlug, type CountyCode } from "./counties";
import { DISTRICTS_BY_NAME, type DistrictCode } from "./moldova";

/** The countries the site knows. Every page with cases shows one of them at a time. */
export type CountryKey = "ro" | "md";

/** A county of Romania or a district of the Republic of Moldova. */
export type RegionCode = CountyCode | DistrictCode;

export interface Region {
  code: RegionCode;
  name: string;
  /** Used in addresses; unique only within its country ("calarasi" is in both). */
  slug: string;
}

export interface Country {
  key: CountryKey;
  /** After "în" and "din". */
  name: string;
  /**
   * Whether the site leads visitors to it. A country without cases waits:
   * its pages open only for somebody who knows their address.
   */
  listed: boolean;
  /** Sorted by name. */
  regions: readonly Region[];
  /** What its regions are called in a sentence. */
  noun: { one: string; theOne: string; many: string; theMany: string };
  /** The regions that are not called so: "cu București". */
  including: string;
}

export const COUNTRIES: Readonly<Record<CountryKey, Country>> = {
  ro: {
    key: "ro",
    name: "România",
    listed: true,
    regions: COUNTIES_BY_NAME,
    noun: { one: "județ", theOne: "județul", many: "județe", theMany: "județele" },
    including: "cu București",
  },
  md: {
    key: "md",
    name: "Republica Moldova",
    listed: false,
    regions: DISTRICTS_BY_NAME.map((d) => ({ ...d, slug: toSlug(d.name) })),
    noun: { one: "raion", theOne: "raionul", many: "raioane", theMany: "raioanele" },
    including: "cu municipiile, Găgăuzia și Transnistria",
  },
};

const BY_CODE = new Map<RegionCode, Region>(Object.values(COUNTRIES).flatMap((c) => c.regions.map((r) => [r.code, r] as const)));

export function getRegion(code: RegionCode): Region {
  const found = BY_CODE.get(code);
  if (!found) throw new Error(`Unknown region code: ${code}`);
  return found;
}

export function countryOf(code: RegionCode): CountryKey {
  return code.startsWith("MD-") ? "md" : "ro";
}
