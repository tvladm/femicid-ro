import { COUNTRIES, countryOf, getRegion, type CountryKey, type RegionCode } from "./countries";

/**
 * The place an address speaks about, on /cazuri and /statistici. Keep the
 * names stable: links are shared. At most one of them is written.
 *
 *   judet  slug of a county of Romania ("cluj")
 *   raion  slug of a district of the Republic of Moldova ("chisinau")
 *   tara   "moldova": the whole Republic of Moldova
 *
 * None of them means the whole of Romania.
 */
export interface Place {
  country: CountryKey;
  /** One region of the country, or all of it. */
  county: RegionCode | null;
}

const REGION_PARAM: Record<CountryKey, string> = { ro: "judet", md: "raion" };
const MOLDOVA = "moldova";

export function parsePlace(params: { get(name: string): string | null }): Place {
  const get = (name: string) => params.get(name)?.trim().toLowerCase() ?? "";
  for (const { key, regions } of Object.values(COUNTRIES)) {
    const region = regions.find((r) => r.slug === get(REGION_PARAM[key]));
    if (region) return { country: key, county: region.code };
  }
  // A mistyped district still opens the Republic of Moldova.
  return { country: get("tara") === MOLDOVA || get(REGION_PARAM.md) ? "md" : "ro", county: null };
}

export function writePlace(params: URLSearchParams, { country, county }: Place): void {
  if (county) params.set(REGION_PARAM[countryOf(county)], getRegion(county).slug);
  else if (country === "md") params.set("tara", MOLDOVA);
}
