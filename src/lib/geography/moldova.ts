/**
 * Registry of the Republic of Moldova's 37 first-level units: 32 districts
 * (raioane), the municipalities of Chișinău, Bălți and Bender, Găgăuzia and the
 * units on the left bank of the Dniester (Transnistria).
 *
 * Codes are ISO 3166-2:MD and keep their "MD-" prefix, because several are also
 * codes of Romanian counties (CL, CT, SV…). Names are the official ones, which
 * write "î" inside the word (Hîncești), with comma-below ș/ț; Transnistria is
 * officially "unitățile administrativ-teritoriale din stânga Nistrului".
 *
 * The government plans to replace the districts from the local elections of 2027.
 */
export const DISTRICT_CODES = [
  "MD-AN", "MD-BA", "MD-BD", "MD-BR", "MD-BS", "MD-CA", "MD-CL", "MD-CM", "MD-CR", "MD-CS",
  "MD-CT", "MD-CU", "MD-DO", "MD-DR", "MD-DU", "MD-ED", "MD-FA", "MD-FL", "MD-GA", "MD-GL",
  "MD-HI", "MD-IA", "MD-LE", "MD-NI", "MD-OC", "MD-OR", "MD-RE", "MD-RI", "MD-SD", "MD-SI",
  "MD-SN", "MD-SO", "MD-ST", "MD-SV", "MD-TA", "MD-TE", "MD-UN",
] as const;

export type DistrictCode = (typeof DISTRICT_CODES)[number];

const NAMES: Record<DistrictCode, string> = {
  "MD-AN": "Anenii Noi",
  "MD-BA": "Bălți",
  "MD-BD": "Bender",
  "MD-BR": "Briceni",
  "MD-BS": "Basarabeasca",
  "MD-CA": "Cahul",
  "MD-CL": "Călărași",
  "MD-CM": "Cimișlia",
  "MD-CR": "Criuleni",
  "MD-CS": "Căușeni",
  "MD-CT": "Cantemir",
  "MD-CU": "Chișinău",
  "MD-DO": "Dondușeni",
  "MD-DR": "Drochia",
  "MD-DU": "Dubăsari",
  "MD-ED": "Edineț",
  "MD-FA": "Fălești",
  "MD-FL": "Florești",
  "MD-GA": "Găgăuzia",
  "MD-GL": "Glodeni",
  "MD-HI": "Hîncești",
  "MD-IA": "Ialoveni",
  "MD-LE": "Leova",
  "MD-NI": "Nisporeni",
  "MD-OC": "Ocnița",
  "MD-OR": "Orhei",
  "MD-RE": "Rezina",
  "MD-RI": "Rîșcani",
  "MD-SD": "Șoldănești",
  "MD-SI": "Sîngerei",
  "MD-SN": "Transnistria",
  "MD-SO": "Soroca",
  "MD-ST": "Strășeni",
  "MD-SV": "Ștefan Vodă",
  "MD-TA": "Taraclia",
  "MD-TE": "Telenești",
  "MD-UN": "Ungheni",
};

export interface District {
  code: DistrictCode;
  name: string;
}

/** Sorted alphabetically by Romanian name (locale-aware). */
export const DISTRICTS_BY_NAME: readonly District[] = DISTRICT_CODES.map((code) => ({ code, name: NAMES[code] })).sort((a, b) =>
  a.name.localeCompare(b.name, "ro"),
);
