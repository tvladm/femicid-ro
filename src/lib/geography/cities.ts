import { COUNTIES, toSlug, type CountyCode } from "./counties";

/**
 * Which county a Romanian city is in, for articles that name only the city
 * ("o tânără din Buzău"). That is geography, not a guess about the incident:
 * the place is stated by the article, the county follows from it.
 *
 * All 103 municipalities, and the towns whose name is not shared, as far as we
 * know, with a commune of another county. The list was written by hand; it was
 * not generated from the official register of localities (SIRUTA). Villages and
 * communes are left out on purpose: many names exist in several counties, so
 * for them the county stays unknown unless the article states it.
 */

const MUNICIPALITIES: Partial<Record<CountyCode, string[]>> = {
  AB: ["Alba Iulia", "Aiud", "Blaj", "Sebeș"],
  AR: ["Arad"],
  AG: ["Pitești", "Câmpulung", "Curtea de Argeș"],
  BC: ["Bacău", "Onești", "Moinești"],
  BH: ["Oradea", "Beiuș", "Marghita", "Salonta"],
  BN: ["Bistrița"],
  BT: ["Botoșani", "Dorohoi"],
  BR: ["Brăila"],
  BV: ["Brașov", "Codlea", "Făgăraș", "Săcele"],
  B: ["București"],
  BZ: ["Buzău", "Râmnicu Sărat"],
  CL: ["Călărași", "Oltenița"],
  CS: ["Reșița", "Caransebeș"],
  CJ: ["Cluj-Napoca", "Câmpia Turzii", "Dej", "Gherla", "Turda"],
  CT: ["Constanța", "Mangalia", "Medgidia"],
  CV: ["Sfântu Gheorghe", "Târgu Secuiesc"],
  DB: ["Târgoviște", "Moreni"],
  DJ: ["Craiova", "Băilești", "Calafat"],
  GL: ["Galați", "Tecuci"],
  GR: ["Giurgiu"],
  GJ: ["Târgu Jiu", "Motru"],
  HR: ["Miercurea Ciuc", "Gheorgheni", "Odorheiu Secuiesc", "Toplița"],
  HD: ["Deva", "Brad", "Hunedoara", "Lupeni", "Orăștie", "Petroșani", "Vulcan"],
  IL: ["Slobozia", "Fetești", "Urziceni"],
  IS: ["Iași", "Pașcani"],
  MM: ["Baia Mare", "Sighetu Marmației"],
  MH: ["Drobeta-Turnu Severin", "Orșova"],
  MS: ["Târgu Mureș", "Reghin", "Sighișoara", "Târnăveni"],
  NT: ["Piatra Neamț", "Roman"],
  OT: ["Slatina", "Caracal"],
  PH: ["Ploiești", "Câmpina"],
  SM: ["Satu Mare", "Carei"],
  SJ: ["Zalău"],
  SB: ["Sibiu", "Mediaș"],
  SV: ["Suceava", "Câmpulung Moldovenesc", "Fălticeni", "Rădăuți", "Vatra Dornei"],
  TR: ["Alexandria", "Roșiorii de Vede", "Turnu Măgurele"],
  TM: ["Timișoara", "Lugoj"],
  TL: ["Tulcea"],
  VS: ["Vaslui", "Bârlad", "Huși"],
  VL: ["Râmnicu Vâlcea", "Drăgășani"],
  VN: ["Focșani", "Adjud"],
};

/** Municipalities that share their name with a commune or town of another county: used only when the article calls the place a city. */
const SHARED_NAMES = new Set(["campulung", "lupeni", "sacele", "sfantu-gheorghe", "toplita", "vulcan"]);

const TOWNS: Partial<Record<CountyCode, string[]>> = {
  AB: ["Abrud", "Baia de Arieș", "Câmpeni", "Cugir", "Ocna Mureș", "Teiuș", "Zlatna"],
  AR: ["Chișineu-Criș", "Curtici", "Nădlac", "Pâncota", "Pecica", "Sântana", "Sebiș"],
  AG: ["Mioveni", "Topoloveni"],
  BC: ["Buhuși", "Slănic-Moldova", "Târgu Ocna"],
  BH: ["Aleșd", "Săcueni", "Valea lui Mihai", "Vașcău"],
  BN: ["Năsăud", "Sângeorz-Băi"],
  BT: ["Bucecea", "Darabani", "Flămânzi"],
  BV: ["Ghimbav", "Predeal", "Râșnov", "Rupea"],
  BR: ["Făurei", "Însurăței"],
  BZ: ["Nehoiu", "Pătârlagele", "Pogoanele"],
  CS: ["Anina", "Băile Herculane", "Moldova Nouă", "Oravița", "Oțelu Roșu"],
  CL: ["Fundulea", "Lehliu Gară"],
  CJ: ["Huedin"],
  CT: ["Cernavodă", "Eforie", "Hârșova", "Murfatlar", "Năvodari", "Negru Vodă", "Techirghiol"],
  CV: ["Baraolt", "Întorsura Buzăului"],
  DB: ["Fieni", "Găești", "Pucioasa", "Răcari", "Titu"],
  DJ: ["Bechet", "Dăbuleni", "Filiași", "Segarcea"],
  GL: ["Târgu Bujor"],
  GR: ["Bolintin-Vale"],
  GJ: ["Bumbești-Jiu", "Rovinari", "Târgu Cărbunești", "Tismana", "Turceni", "Țicleni"],
  HR: ["Băile Tușnad", "Borsec", "Cristuru Secuiesc", "Vlăhița"],
  HD: ["Călan", "Geoagiu", "Hațeg", "Petrila", "Simeria", "Uricani"],
  IL: ["Fierbinți-Târg", "Țăndărei"],
  IS: ["Hârlău", "Podu Iloaiei", "Târgu Frumos"],
  IF: ["Buftea", "Chitila", "Otopeni", "Popești-Leordeni", "Voluntari"],
  MM: ["Baia Sprie", "Cavnic", "Săliștea de Sus", "Seini", "Șomcuta Mare", "Târgu Lăpuș", "Tăuții-Măgherăuș", "Vișeu de Sus"],
  MH: ["Baia de Aramă", "Strehaia", "Vânju Mare"],
  MS: ["Iernut", "Luduș", "Miercurea Nirajului", "Sărmașu", "Sângeorgiu de Pădure", "Sovata"],
  NT: ["Roznov", "Târgu Neamț"],
  OT: ["Corabia", "Drăgănești-Olt", "Piatra-Olt", "Potcoava", "Scornicești"],
  PH: ["Azuga", "Băicoi", "Boldești-Scăeni", "Bușteni", "Comarnic", "Mizil", "Plopeni", "Sinaia", "Vălenii de Munte"],
  SM: ["Ardud", "Negrești-Oaș", "Tășnad"],
  SJ: ["Cehu Silvaniei", "Jibou", "Șimleu Silvaniei"],
  SB: ["Agnita", "Avrig", "Cisnădie", "Copșa Mică", "Miercurea Sibiului", "Ocna Sibiului", "Tălmaciu"],
  SV: ["Cajvana", "Dolhasca", "Gura Humorului", "Milișăuți", "Solca", "Vicovu de Sus"],
  TR: ["Videle", "Zimnicea"],
  TM: ["Buziaș", "Ciacova", "Deta", "Gătaia", "Jimbolia", "Recaș", "Sânnicolau Mare"],
  TL: ["Babadag", "Isaccea", "Măcin", "Sulina"],
  VS: ["Murgeni"],
  VL: ["Băile Govora", "Băile Olănești", "Berbești", "Brezoi", "Călimănești", "Horezu", "Ocnele Mari"],
  VN: ["Mărășești", "Panciu"],
};

/** Other names the press uses for the same cities. */
const ALIASES: Record<string, CountyCode> = {
  capitala: "B",
  "campulung-muscel": "AG",
  drobeta: "MH",
  "turnu-severin": "MH",
  odorhei: "HR",
  sighet: "MM",
  "sighetul-marmatiei": "MM",
};

/** One spelling per place: no diacritics, "Tg. Jiu" and "Tîrgu Jiu" like "Târgu Jiu", "Rm. Vâlcea" like "Râmnicu Vâlcea". */
export function placeKey(name: string): string {
  return toSlug(name)
    .replace(/^(?:tg|tirgu|tirgul|targul)-/, "targu-")
    .replace(/^(?:rm|rimnicu|rimnicul|ramnicul)-/, "ramnicu-")
    .replace(/^(?:sf|sfantul|sfintu)-/, "sfantu-");
}

function index(table: Partial<Record<CountyCode, string[]>>): Map<string, CountyCode> {
  return new Map(Object.entries(table).flatMap(([code, names]) => names.map((n) => [placeKey(n), code as CountyCode] as const)));
}

export const MUNICIPALITY_COUNTY: ReadonlyMap<string, CountyCode> = index(MUNICIPALITIES);
export const TOWN_COUNTY: ReadonlyMap<string, CountyCode> = index(TOWNS);
const COUNTY_BY_SLUG = new Map(COUNTIES.map((c) => [c.slug as string, c.code]));

const CITY = /^(?:municipiul|orasul|oras|or)-/;
const COUNTY = /^(?:judetul|judet|jud)-/;
const VILLAGE = /^(?:comuna|com|satul|sat|localitatea|loc|catunul)-/;
/** Near a city is not in it. */
const NEAR = /(?:^|-)(?:langa|aproape|apropiere|apropierea|intre)(?:-|$)/;

function countyOfPart(part: string, urban: boolean): CountyCode | null {
  const raw = toSlug(part);
  if (/^sector(?:ul)?-[1-6]$/.test(raw)) return "B";
  if (COUNTY.test(raw)) return COUNTY_BY_SLUG.get(raw.replace(COUNTY, "")) ?? null;
  if (VILLAGE.test(raw)) return null;
  const isCity = urban || CITY.test(raw);
  const key = placeKey(raw.replace(CITY, ""));
  if (SHARED_NAMES.has(key) && !isCity) return null;
  return MUNICIPALITY_COUNTY.get(key) ?? TOWN_COUNTY.get(key) ?? ALIASES[key] ?? COUNTY_BY_SLUG.get(key) ?? null;
}

/**
 * County of a locality as an article gives it ("Buzău", "municipiul Roman",
 * "satul X, Iași"). Null when no known city is named, when the names point to
 * different counties, or when a place described as rural only shares its name
 * with a city.
 */
export function countyOfPlace(place: string | null, areaType: "urban" | "rural" | null = null): CountyCode | null {
  if (!place || NEAR.test(toSlug(place))) return null;
  const parts = place.split(/[,;/()]|\s[–-]\s|\bdin\b/).filter((p) => p.trim());
  // Of a rural place, only what follows its own name can be a city or a county ("Slatina, Suceava").
  const usable = areaType === "rural" ? parts.slice(1) : parts;
  const codes = new Set(usable.map((p) => countyOfPart(p, areaType === "urban")).filter((c): c is CountyCode => c !== null));
  return codes.size === 1 ? [...codes][0] : null;
}

/** Whether the text calls the place a village or commune ("comuna Călărași"), though a city elsewhere has the same name. */
export function isVillageIn(place: string, text: string): boolean {
  const name = toSlug(place.split(",")[0]).replace(VILLAGE, "");
  return Boolean(name) && new RegExp(`(?:^|-)(?:comuna|comunei|com|satul|satului|sat|satele)-${name}(?:-|$)`).test(toSlug(text));
}

const spaced = (slug: string) => slug.replace(/-/g, "[- ]");
const HEADLINE_PLACES: { re: RegExp; code: CountyCode }[] = [
  ...[...MUNICIPALITY_COUNTY].filter(([key]) => !SHARED_NAMES.has(key)),
  ...COUNTIES.map((c) => [c.slug as string, c.code] as const).filter(([slug]) => !MUNICIPALITY_COUNTY.has(slug)),
  // "Capitala Washington" is another one: only at the end of a sentence or clause.
  ["capitala(?=\\s*(?:[^a-z\\s]|$))", "B"] as const,
].map(([slug, code]) => ({
  code,
  re: new RegExp(
    String.raw`\b(?:femicid\w*|crim[ae]|ucis[ae]?|omorat[ae]?|injunghiat[ae]?|strangulat[ae]?|sugrumat[ae]?|impuscat[ae]?|asasinat[ae]?)\b([^.!?:;,|/]{0,60}?)\b(?:in|la) (?:judetul |municipiul |orasul )?${slug.startsWith("capitala") ? slug : `${spaced(slug)}\\b(?!-)`}`,
  ),
}));
/** Between the killing and the place: the place is then where someone was caught, tried or treated, or a river. */
const ELSEWHERE = /\b(?:prins\w*|arestat\w*|retinut\w*|gasit\w*|judecat\w*|condamnat\w*|trimis\w*|extradat\w*|spital\w*|internat\w*|operat\w*|dus[ae]?|transportat\w*|aruncat\w*|inecat\w*|rau|raul|langa|fugit\w*|plecat\w*)\b/;

/**
 * County of a killing whose place the headline states ("Crimă în Buzău",
 * "Femicid de Crăciun la Buzău"). "Un bărbat din Buzău" is where someone is
 * from, so it does not count. Null when several counties are named.
 */
export function countyInHeadline(title: string): CountyCode | null {
  const folded = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const codes = new Set<CountyCode>();
  for (const { re, code } of HEADLINE_PLACES) {
    const m = re.exec(folded);
    // "Crima de la Iași" is a place; "a venit cu cuțitul de la București" is an origin.
    if (m && !ELSEWHERE.test(m[1]) && !/\S.* de $/.test(m[1])) codes.add(code);
  }
  return codes.size === 1 ? [...codes][0] : null;
}
