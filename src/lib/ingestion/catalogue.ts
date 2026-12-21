import { COUNTY_CODES, type CountyCode } from "@/lib/geography/counties";
import { GDELT_DEFAULT_QUERY } from "./discovery";

/**
 * Starting list of Romanian news sources for automatic discovery.
 *
 * Only site addresses are listed here: feeds, sitemaps and robots.txt rules
 * are detected from each site when an administrator imports it (nothing is
 * assumed). Sources are created disabled; an administrator enables them
 * after confirming that the publisher's terms of use allow this use.
 * The list was written without access to the sites from the development
 * environment, so an address may have changed: detection reports that.
 */

export interface CatalogueEntry {
  key: string;
  name: string;
  /** Site address (detection starts here). */
  url: string;
  scope: "national" | "regional" | "official" | "search";
  county?: CountyCode;
  /** For the GDELT search entry. */
  query?: string;
}

const national: CatalogueEntry[] = [
  ["digi24", "Digi24", "https://www.digi24.ro/"],
  ["hotnews", "HotNews.ro", "https://hotnews.ro/"],
  ["stirileprotv", "Știrile ProTV", "https://stirileprotv.ro/"],
  ["adevarul", "Adevărul", "https://adevarul.ro/"],
  ["libertatea", "Libertatea", "https://www.libertatea.ro/"],
  ["mediafax", "Mediafax", "https://www.mediafax.ro/"],
  ["news-ro", "News.ro", "https://www.news.ro/"],
  ["agerpres", "Agerpres", "https://www.agerpres.ro/"],
  ["g4media", "G4Media", "https://www.g4media.ro/"],
  ["observator", "Observator", "https://observatornews.ro/"],
  ["antena3", "Antena 3 CNN", "https://www.antena3.ro/"],
  ["gandul", "Gândul", "https://www.gandul.ro/"],
  ["evz", "Evenimentul Zilei", "https://evz.ro/"],
  ["realitatea", "Realitatea", "https://www.realitatea.net/"],
  ["romaniatv", "România TV", "https://www.romaniatv.net/"],
  ["b1tv", "B1 TV", "https://www.b1tv.ro/"],
  ["tvrinfo", "TVR Info", "https://tvrinfo.ro/"],
  ["spotmedia", "Spotmedia", "https://spotmedia.ro/"],
  ["stiripesurse", "Știri pe surse", "https://www.stiripesurse.ro/"],
  ["europafm", "Europa FM", "https://www.europafm.ro/"],
  ["jurnalul", "Jurnalul", "https://jurnalul.ro/"],
  ["cotidianul", "Cotidianul", "https://www.cotidianul.ro/"],
  ["newsweek-ro", "Newsweek România", "https://newsweek.ro/"],
  ["click", "Click!", "https://www.click.ro/"],
  // Added at the owner's request (21 December 2026): investigative and long-form outlets.
  ["pressone", "PressOne", "https://pressone.ro/"],
  ["context", "Context.ro", "https://context.ro/"],
  ["publicrecord", "Public Record", "https://publicrecord.ro/"],
  ["scena9", "Scena9", "https://www.scena9.ro/"],
].map(([key, name, url]) => ({ key, name, url, scope: "national" as const }));

const regional: CatalogueEntry[] = (
  [
    ["monitorulcj", "Monitorul de Cluj", "https://www.monitorulcj.ro/", "CJ"],
    ["actualdecluj", "Actual de Cluj", "https://www.actualdecluj.ro/", "CJ"],
    ["ziaruldeiasi", "Ziarul de Iași", "https://www.ziaruldeiasi.ro/", "IS"],
    ["bzi", "BZI", "https://www.bzi.ro/", "IS"],
    ["tion", "Tion", "https://www.tion.ro/", "TM"],
    ["opiniatimisoarei", "Opinia Timișoarei", "https://www.opiniatimisoarei.ro/", "TM"],
    ["pressalert", "Pressalert", "https://www.pressalert.ro/", "TM"],
    ["ziuaconstanta", "Ziua de Constanța", "https://www.ziuaconstanta.ro/", "CT"],
    ["replicaonline", "Replica", "https://www.replicaonline.ro/", "CT"],
    ["cugetliber", "Cuget Liber", "https://www.cugetliber.ro/", "CT"],
    ["ebihoreanul", "Bihoreanul", "https://www.ebihoreanul.ro/", "BH"],
    ["crisana", "Crișana", "https://www.crisana.ro/", "BH"],
    ["gds", "Gazeta de Sud", "https://www.gds.ro/", "DJ"],
    ["cvlpress", "Cuvântul Libertății", "https://www.cvlpress.ro/", "DJ"],
    ["bzb", "Bună Ziua Brașov", "https://www.bzb.ro/", "BV"],
    ["newsbv", "News Brașov", "https://www.newsbv.ro/", "BV"],
    ["monitorulsv", "Monitorul de Suceava", "https://www.monitorulsv.ro/", "SV"],
    ["svnews", "Suceava News", "https://www.svnews.ro/", "SV"],
    ["monitorulbt", "Monitorul de Botoșani", "https://www.monitorulbt.ro/", "BT"],
    ["viata-libera", "Viața Liberă", "https://www.viata-libera.ro/", "GL"],
    ["obiectivvaslui", "Obiectiv Vaslui", "https://www.obiectivvaslui.ro/", "VS"],
    ["desteptarea", "Deșteptarea", "https://www.desteptarea.ro/", "BC"],
    ["ziarulunirea", "Ziarul Unirea", "https://ziarulunirea.ro/", "AB"],
    ["alba24", "Alba24", "https://alba24.ro/", "AB"],
    ["turnulsfatului", "Turnul Sfatului", "https://www.turnulsfatului.ro/", "SB"],
    ["oradesibiu", "Ora de Sibiu", "https://www.oradesibiu.ro/", "SB"],
    ["zi-de-zi", "Zi de Zi", "https://www.zi-de-zi.ro/", "MS"],
    ["observatorulph", "Observatorul Prahovean", "https://www.observatorulph.ro/", "PH"],
    ["ph-online", "Ph-online", "https://www.ph-online.ro/", "PH"],
    ["jurnaluldearges", "Jurnalul de Argeș", "https://www.jurnaluldearges.ro/", "AG"],
    ["emaramures", "eMaramureș", "https://www.emaramures.ro/", "MM"],
    ["graiul", "Graiul Maramureșului", "https://www.graiul.ro/", "MM"],
    ["informatia-zilei", "Informația Zilei", "https://www.informatia-zilei.ro/", "SM"],
    ["aradon", "Aradon", "https://www.aradon.ro/", "AR"],
    ["specialarad", "Special Arad", "https://www.specialarad.ro/", "AR"],
    ["opiniabuzau", "Opinia Buzău", "https://www.opiniabuzau.ro/", "BZ"],
    ["ziaruldevalcea", "Ziarul de Vâlcea", "https://www.ziaruldevalcea.ro/", "VL"],
    ["gorjeanul", "Gorjeanul", "https://www.gorjeanul.ro/", "GJ"],
    ["expressdebanat", "Express de Banat", "https://www.expressdebanat.ro/", "CS"],
    ["gazetadambovitei", "Gazeta Dâmboviței", "https://www.gazetadambovitei.ro/", "DB"],
    ["rasunetul", "Răsunetul", "https://www.rasunetul.ro/", "BN"],
    ["magazinsalajean", "Magazin Sălăjean", "https://www.magazinsalajean.ro/", "SJ"],
    ["ziaruldevrancea", "Ziarul de Vrancea", "https://www.ziaruldevrancea.ro/", "VN"],
  ] as [string, string, string, CountyCode][]
).map(([key, name, url, county]) => ({ key, name, url, scope: "regional" as const, county }));

/** County police inspectorates publish press releases on <code>.politiaromana.ro. */
const police: CatalogueEntry[] = COUNTY_CODES.map((code) => ({
  key: `politia-${code.toLowerCase()}`,
  name: code === "B" ? "Poliția Capitalei (comunicate)" : `IPJ ${code} (comunicate)`,
  url: `https://${code.toLowerCase()}.politiaromana.ro/`,
  scope: "official" as const,
  county: code,
}));

const search: CatalogueEntry[] = [
  {
    key: "gdelt-romania",
    name: "GDELT: presa din România",
    url: "https://api.gdeltproject.org/",
    scope: "search",
    query: GDELT_DEFAULT_QUERY,
  },
];

export const CATALOGUE: readonly CatalogueEntry[] = [...search, ...national, ...regional, ...police];

export function catalogueEntry(key: string): CatalogueEntry | undefined {
  return CATALOGUE.find((e) => e.key === key);
}

export const SCOPE_LABELS: Record<CatalogueEntry["scope"], string> = {
  national: "Presă națională",
  regional: "Presă regională",
  official: "Surse oficiale",
  search: "Căutare în presa online",
};
