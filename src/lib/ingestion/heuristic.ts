import type { RELATIONSHIPS } from "@/lib/admin/validation";
import { COUNTIES } from "@/lib/geography/counties";
import type { EvidenceField, ModelExtraction, SourceMaterial } from "./extraction";
import { foldRomanian, sentences } from "./text";

/**
 * Rule-based analyser (no external service, no cost). It recognises common
 * Romanian phrasings of femicide reports and extracts only facts that are
 * stated explicitly, each with the sentence it came from. It is deliberately
 * conservative: anything uncertain stays null, and every result goes to an
 * editor. It is the default analyser and the fallback when no LLM is
 * configured or the AI budget is exhausted.
 */

type Relationship = (typeof RELATIONSHIPS)[number];

// Bare "fata" is left out on purpose: folded, it is also "față" ("în fața blocului").
const FEMALE = String.raw`(?:femeie|femeia|femei|femeii|tanara|tinara|tinere|tinerei|batrana|o batrana|batrane|batranei|mama|mamei|sotia|sotiei|fosta sotie|nevasta|nevestei|concubina|concubinei|partenera|partenerei|iubita|iubitei|fosta iubita|prietena|logodnica|vaduva|fiica|fiicei|bunica|bunicii|sora|surorii|soacra|eleva|elevei|studenta|studentei|pensionara|pensionarei|o fata|fetita|fetitei|minora|minorei|adolescenta|adolescentei|nepoata|nepoatei|nora|vecina|vecinei|matusa|cumnata|profesoara|doctorita|politista)`;
const KILLED_F = String.raw`(?:ucisa|omorata|injunghiata|strangulata|sugrumata|impuscata|asasinata|incendiata|batuta (?:pana )?la moarte)`;
// A woman found dead: suspicious, but not yet a killing (accident, suicide and illness are possible).
const FOUND_DEAD_F = String.raw`(?:gasita (?:fara viata|moarta|decedata|in balta de sange))`;
const KILLED_VERB = String.raw`(?:ucis|omorat|injunghiat|strangulat|sugrumat|impuscat|asasinat|batut (?:pana )?la moarte|lovit mortal|ars de viu)`;
const VICTIM_ROLE = String.raw`(?:sotia|fosta sotie|nevasta|partenera|fosta partenera|iubita|fosta iubita|concubina|fosta concubina|logodnica|mama|fiica|sora|bunica|soacra|nora|nepoata|matusa|cumnata|vecina|fosta prietena|prietena|fosta)`;
const PERP_ROLE = String.raw`(?:sot|sotul|fostul sot|partener|partenerul|fostul partener|iubit|iubitul|fostul iubit|concubin|concubinul|fostul concubin|fiul|fiu|nepotul|fratele|tatal|ginerele|vecinul|un barbat|un necunoscut)`;

const STRONG: RegExp[] = [
  /\bfemicid\w*/,
  new RegExp(String.raw`\b${FEMALE}\b[^.!?]{0,80}?\b${KILLED_F}\b`),
  new RegExp(String.raw`\b(?:si-a|si a|isi)\s+(?:mai\s+)?${KILLED_VERB}\w*\s+(?:fosta\s+)?${VICTIM_ROLE}\b`),
  new RegExp(String.raw`\b${KILLED_F}\s+de\s+(?:catre\s+)?${PERP_ROLE}\b`),
  /\b(?:a\s+)?(?:ucis|omorat|injunghiat|strangulat)\w*\s+o\s+femeie\b/,
];
const WEAK: RegExp[] = [/\bcrima in familie\b/, /\bviolenta domestica\b/, /\bomor calificat\b/, /\bordin de protectie\b/];
const DEATH = /\b(?:ucis\w*|omor\w*|crim\w*|decedat\w*|moart\w*|fara viata|a murit|injunghiat\w*|strangulat\w*|sugrumat\w*)\b/;
const FEMALE_RE = new RegExp(String.raw`\b${FEMALE}\b`);
// Violence that, with a death in the same sentence, describes a violent death ("a murit după ce a fost bătută").
const VIOLENCE = /\b(?:batut\w*|lovit\w*|agresat\w*|atacat\w*|injunghiat\w*|cutit\w*|incendiat\w*|strangulat\w*|sugrumat\w*|impuscat\w*|sufocat\w*|aruncat\w* de la)\b/;
const FOUND_DEAD_RE = new RegExp(String.raw`\b${FEMALE}\b[^.!?]{0,80}?\b${FOUND_DEAD_F}\b`);
const ATTEMPT = /\b(?:tentativa de (?:omor|crima|ucidere)|a supravietuit|in stare grava|in coma|transportata de urgenta|a fost salvata|incercat sa o (?:ucida|omoare))\b/;
const FOLLOW_UP = /\b(?:a fost condamnat\w*|condamnat la|sentint\w*|trimis in judecata|ani de inchisoare|procesul|rechizitoriu\w*|instanta a decis)\b/;
const EVENT = /\b(?:tragedia|incidentul|fapta|crima|s-a petrecut|s-a intamplat|a avut loc|s-a produs)\b/;
// Words that state a death outright ("înjunghiată", "împușcată" alone may describe a survivor).
const DEATH_STATED = /\b(?:femicid\w*|ucis\w*|omor(?:at|ata|ita)\w*|asasinat\w*|a murit|decedat\w*|fara viata|moarta|a decedat|batut\w* (?:pana )?la moarte|si-a pierdut viata)\b/;
const HISTORICAL = /\b(?:in urma cu \d+ (?:de )?ani|acum \d+ (?:de )?ani|in anul (?:19|20)\d\d|la \d+ (?:de )?ani de la|comemor\w*|aniversar\w*|revolutia din 1989|in 1989)\b/;

// Any killing, whoever the victim ("broad" discovery: the analysis decides).
const KILLING = /\b(?:ucis\w*|omor\w*|crima|crimei|injunghiat\w*|strangulat\w*|sugrumat\w*|impuscat\w*|asasinat\w*|batut\w* (?:pana )?la moarte|femicid\w*)\b/;
// A man or boy named as the one killed ("bărbat ucis în bătaie"), with a
// masculine participle. "Broad" discovery skips such titles when they name no
// woman; "a ucis-o" and "și-a ucis soția" still pass (a woman is named).
const MALE_VICTIM = /\b(?:barbat|barbatul|tanar|un tanar|tanarul|batran|un batran|batranul|baiat|baiatul|un adolescent|adolescentul|politist|politistul|sofer|soferul|fiul|tatal|fratele|bunicul|un om)\b[^.!?]{0,40}?\b(?:ucis|omorat|injunghiat|impuscat|strangulat|sugrumat|asasinat|batut)\b(?!-o)/;

// A killing whose grammar points to a female victim: feminine participles
// ("ucisă"), a feminine object pronoun ("a ucis-o") or nouns ("crimă", "femicid").
// Masculine forms ("fiul nostru a fost ucis") do not count, even next to "mama".
const KILLING_FEM = /\b(?:ucisa|omorata|injunghiata|strangulata|sugrumata|impuscata|asasinata|incendiata|batuta (?:pana )?la moarte|(?:ucis|omorat|injunghiat|strangulat|sugrumat|impuscat|asasinat|batut)-o|crima|crimei|uciderea|omorarea|asasinarea|femicid\w*)\b/;

/**
 * Strict discovery only (24 December 2026, owner's choice: strict, but missing
 * fewer cases): titles whose grammar alone points to a woman or girl killed,
 * even without a noun for her. Feminine participles ("ucisă", "mamă și fiică
 * ucise"; not "incendiată", said of cars), a feminine object pronoun ("a
 * ucis-o"), a body "al unei" (feminine), a feminine "găsită moartă", and a
 * double or triple killing. The AI then reads the article and decides.
 */
const STRICT_GRAMMAR: RegExp[] = [
  /\b(?:ucisa|ucise|omorata|omorate|injunghiata|injunghiate|strangulata|strangulate|sugrumata|sugrumate|impuscata|impuscate|asasinata|asasinate|(?:batuta|batute) (?:pana )?la moarte|arsa de vie)\b/,
  /\b(?:ucis|omorat|injunghiat|strangulat|sugrumat|impuscat|asasinat|ars)[-\u2010\u2011]o\b/,
  /\b(?:lovit[-\u2010\u2011]o mortal|batut[-\u2010\u2011]o (?:pana )?la moarte)\b/,
  /\b(?:trupul|cadavrul|corpul)\b[^.!?]{0,40}?\bunei\b/,
  /\b(?:gasita|gasite) (?:fara viata|moarta|moarte|decedata|decedate|in balta de sange)\b/,
  /\b(?:dubla|tripla) crima\b|\bcrima (?:dubla|tripla)\b/,
];
// "Victima" and "persoana" are feminine nouns for any person: their participle says nothing about her.
const GENERIC_PERSON_KILLED = /\b(?:victima|victimei|persoana|persoanei)\b[^.!?]{0,30}?\b(?:ucisa|omorata|injunghiata|strangulata|sugrumata|impuscata|asasinata|batuta)\b/g;

const INTIMATE_MALE = /\b(?:concubinul|sotul|fostul sot|iubitul|fostul iubit|partenerul|fostul partener|fostul concubin)\b/;

/**
 * A sentence about a woman's violent death: a woman or girl and a killing of
 * a female victim in the same sentence, or a death and violence. A death and a
 * woman merely mentioned somewhere in the same text ("his wife survives him",
 * "the mother of the murdered man") are not enough.
 */
function womanKilledInSentence(sentence: string): boolean {
  if (!FEMALE_RE.test(sentence)) return false;
  return KILLING_FEM.test(sentence) || (DEATH.test(sentence) && VIOLENCE.test(sentence));
}

function splitSentences(folded: string): string[] {
  return folded.split(/[.!?\n]+/).filter((s) => s.trim());
}

export type TopicFilter = "strict" | "broad";

/**
 * Fast topical filter for discovered links (title + summary, or a title
 * derived from the URL). "strict" needs a killing of a woman or girl (named,
 * or pointed to by feminine grammar);
 * "broad" accepts any killing, except one whose only named victim is a man.
 */
export function matchesTopic(text: string, mode: TopicFilter = "strict"): boolean {
  const folded = foldRomanian(text);
  if (mode === "broad" && KILLING.test(folded) && !(MALE_VICTIM.test(folded) && !FEMALE_RE.test(folded))) return true;
  if (STRONG.some((r) => r.test(folded)) || FOUND_DEAD_RE.test(folded)) return true;
  const grammar = folded.replace(GENERIC_PERSON_KILLED, " ");
  if (STRICT_GRAMMAR.some((r) => r.test(grammar))) return true;
  if (splitSentences(folded).some(womanKilledInSentence)) return true;
  // "Crima din satul X: concubinul, arestat" names the partner, not the woman.
  if (INTIMATE_MALE.test(folded) && KILLING_FEM.test(folded)) return true;
  return WEAK.some((r) => r.test(folded)) && KILLING.test(folded);
}

const RELATIONSHIP_RULES: { rel: Relationship; patterns: RegExp[] }[] = [
  {
    rel: "former_husband",
    patterns: [/\bfostul (?:ei )?sot\b/, new RegExp(String.raw`\b(?:si-a|isi)\s+(?:mai\s+)?${KILLED_VERB}\w*\s+fosta sotie\b`)],
  },
  {
    rel: "husband",
    patterns: [
      /\b(?:ucisa|omorata|injunghiata|strangulata|sugrumata|impuscata) de (?:catre )?(?:propriul )?sot(?:ul)?\b/,
      new RegExp(String.raw`\b(?:si-a|isi)\s+(?:mai\s+)?${KILLED_VERB}\w*\s+sotia\b`),
      /\bsotul (?:ei|femeii|victimei)\b/,
    ],
  },
  {
    rel: "former_partner",
    patterns: [
      /\bfostul (?:ei )?(?:partener|iubit|concubin)\b/,
      new RegExp(String.raw`\b(?:si-a|isi)\s+(?:mai\s+)?${KILLED_VERB}\w*\s+fosta (?:partenera|iubita|concubina|prietena)\b`),
    ],
  },
  {
    rel: "partner",
    patterns: [
      /\b(?:ucisa|omorata|injunghiata|strangulata|sugrumata|impuscata) de (?:catre )?(?:partenerul|iubitul|concubinul|partener|iubit|concubin)\b/,
      new RegExp(String.raw`\b(?:si-a|isi)\s+(?:mai\s+)?${KILLED_VERB}\w*\s+(?:partenera|iubita|concubina)\b`),
      /\b(?:concubinul|iubitul|partenerul) (?:ei|femeii|victimei)\b/,
    ],
  },
  {
    rel: "family_member",
    patterns: [
      new RegExp(String.raw`\b(?:si-a|isi)\s+(?:mai\s+)?${KILLED_VERB}\w*\s+(?:mama|fiica|sora|bunica|soacra|matusa)\b`),
      /\b(?:ucisa|omorata|injunghiata|strangulata|sugrumata) de (?:catre )?(?:propriul )?(?:fiu|fiul|nepot|nepotul|fratele|tatal|ginerele)\b/,
    ],
  },
];

const MONTHS = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];
const DATE_RE = new RegExp(String.raw`\b(\d{1,2})\s+(${MONTHS.join("|")})\s+((?:19|20)\d\d)\b`);
// "22 iunie anul trecut", "în iunie, anul trecut". A month without a day needs "în", "din" or "luna" ("mai" is also "more").
const LAST_YEAR_RE = new RegExp(String.raw`\b(?:(\d{1,2})\s+|(?:in|din|luna|lunii)\s+)(${MONTHS.join("|")})(?:\s+a)?,?\s+anul(?:ui)?\s+trecut\b`, "g");
/** What followed the killing. */
const AFTERMATH = /\b(?:condamn\w*|sentint\w*|judec\w*|instant\w*|tribunal\w*|retinut\w*|arestat\w*|prins|extrad\w*|rechizitoriu\w*)\b/;

/**
 * Whether a date at `index` in a (folded) sentence is that of the violence, not
 * of the arrest or the trial: what stands before the date decides, otherwise
 * what comes first after it. In "judecătorii au stabilit că, pe 22 iunie, a
 * lovit-o" only the part after "că" counts.
 */
function datesTheViolence(sentence: string, index: number): boolean {
  const first = (text: string, patterns: RegExp[]) => Math.min(...patterns.map((r) => text.search(r)).map((i) => (i < 0 ? Infinity : i)));
  const violence = [DEATH, VIOLENCE, EVENT];
  const before = sentence.slice(0, index).replace(/^.*\bca\b/, "");
  if (AFTERMATH.test(before)) return false;
  if (first(before, violence) < Infinity) return true;
  const after = sentence.slice(index);
  return first(after, violence) < first(after, [AFTERMATH]);
}

/**
 * When the article says the violence took place on a day or in a month of
 * "last year": that date, with the sentence that gives it. Several different
 * dates give only the year. Null when the article says nothing of the kind.
 */
export function lastYearDate(text: string, publishedOn: string | null): { date: string; precision: "day" | "month" | "year"; quote: string } | null {
  if (!publishedOn) return null;
  const year = String(Number(publishedOn.slice(0, 4)) - 1);
  const found = sentences(text).flatMap((quote) => {
    const s = foldRomanian(quote);
    const dates = [...s.matchAll(LAST_YEAR_RE)].filter((m) => datesTheViolence(s, m.index));
    return dates.map((m) => {
      const month = `${year}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, "0")}`;
      return m[1] ? { date: `${month}-${m[1].padStart(2, "0")}`, precision: "day" as const, quote } : { date: month, precision: "month" as const, quote };
    });
  });
  if (!found.length) return null;
  return new Set(found.map((f) => f.date)).size === 1 ? found[0] : { date: year, precision: "year", quote: found[0].quote };
}

const COUNTY_PATTERNS = COUNTIES.filter((c) => c.kind === "county").map((c) => ({
  code: c.code,
  re: new RegExp(String.raw`\b(?:judetul|judetului|jud\.?)\s+${foldRomanian(c.name).replace(/-/g, "[- ]")}\b`),
}));
const BUCHAREST = /\b(?:bucuresti|capitala romaniei|sectorul [1-6])\b/;
/** "din Iași", "în Teleorman", "Crimă în Vâlcea" — only in the headline. */
const HEADLINE_COUNTY_PATTERNS = COUNTIES.filter((c) => c.kind === "county").map((c) => ({
  code: c.code,
  re: new RegExp(String.raw`\b(?:din|in|la)\s+(?:judetul\s+)?${foldRomanian(c.name).replace(/-/g, "[- ]")}\b`),
}));
/** A place outside Romania named in the headline ("ucisă în Spania"). */
export const FOREIGN_PLACE =
  /\b(?:in|din)\s+(spania|italia|germania|franta|anglia|marea britanie|regatul unit|irlanda|austria|belgia|olanda|elvetia|portugalia|grecia|cipru|ungaria|bulgaria|serbia|croatia|ucraina|republica moldova|rusia|turcia|polonia|cehia|suedia|norvegia|danemarca|finlanda|israel|gaza|siria|liban|iran|irak|pakistan|india|china|japonia|sua|statele unite|america|canada|mexic|brazilia|australia|florida|texas|california|new york|londra|paris|milano|madrid|viena|berlin|kiev|chisinau|vietnam|thailanda|egipt|maroc|tunisia|dubai|emiratele arabe|qatar|afganistan|coreea|minneapolis|chicago|los angeles)\b/;

const LOCALITY_RE =
  /(?<![\p{L}])(?:în|in|din)\s+(localitatea|comuna|satul|orașul|orasul|municipiul)\s+((?:[A-ZĂÂÎȘŞȚŢ][\p{L}]+)(?:[- ](?:[A-ZĂÂÎȘŞȚŢ][\p{L}]+|de|lui)){0,3})/u;
const AGE_RE =
  /(?<![\p{L}])(?:o femeie|femeia|victima|tânăra|tanara|bătrâna|batrana|soția|sotia|partenera|concubina|mama|fiica|o tânără|o tanara)(?![\p{L}])[^.!?]{0,60}?(?<![\p{L}])(?:în vârstă de|in varsta de|de)\s+(\d{1,3})\s+(?:de\s+)?ani(?![\p{L}])/iu;
const SINGLE_VICTIM = /\b(?:o femeie|femeia|o tanara|tanara|o batrana|sotia|fosta sotie|partenera|concubina|iubita|mama|fiica)\b/;
const PROTECTION_ORDER = /\b(?:avea|emis|emisese|obtinuse|obtinut|beneficia de|existase|exista)\b[^.!?]{0,40}\bordin(?:ul)? de protectie\b/;
const PRIOR_VIOLENCE = /\b(?:o batea|o agresa|mai fusese agresata|agresiuni repetate|istoric de violenta|violenta domestica in trecut|mai fusese batuta|scandaluri repetate|plangeri pentru violenta)\b/;
const THREATS = /\b(?:o amenintase|o amenintat|amenintari(?:le)? repetate|o amenintase cu moartea|amenintata cu moartea)\b/;

interface Hit {
  field: EvidenceField;
  quote: string;
}

export function heuristicExtraction(source: SourceMaterial, publishedOn: string | null): ModelExtraction {
  const list = sentences([source.title, source.summary ?? "", source.text].filter(Boolean).join("\n"));
  const folded = list.map(foldRomanian);
  const hits: Hit[] = [];
  const signals: string[] = [];

  const find = (re: RegExp): number => folded.findIndex((s) => re.test(s));
  const record = (field: EvidenceField, index: number) => {
    if (index >= 0 && !hits.some((h) => h.field === field && h.quote === list[index])) hits.push({ field, quote: list[index] });
  };

  const strongIdx = STRONG.map(find).filter((i) => i >= 0);
  const strong = strongIdx.length > 0;
  strongIdx.slice(0, 2).forEach((i) => record("classification", i));
  if (strong) signals.push("formulări care descriu uciderea unei femei");
  if (strong) record("incident_type", strongIdx[0]);

  const all = folded.join(" ");
  const foundDeadIdx = find(FOUND_DEAD_RE);
  const womanKilledIdx = folded.findIndex(womanKilledInSentence);
  const weak = womanKilledIdx >= 0 || foundDeadIdx >= 0 || (WEAK.some((r) => r.test(all)) && KILLING.test(all));
  if (!strong && foundDeadIdx >= 0) {
    record("classification", foundDeadIdx);
    signals.push("o femeie găsită fără viață, fără o descriere clară a unei ucideri");
  } else if (!strong && womanKilledIdx >= 0) {
    record("classification", womanKilledIdx);
  }
  const attemptIdx = find(ATTEMPT);
  const followIdx = find(FOLLOW_UP);
  const historicalIdx = find(HISTORICAL);

  let incident_type: ModelExtraction["incident_type"] = strong ? "completed_homicide" : "unclear";
  if (attemptIdx >= 0) {
    // Both a death and an attempt are mentioned: unclear; otherwise an attempt.
    incident_type = strong && DEATH_STATED.test(all) ? "unclear" : "attempted_homicide";
    record("incident_type", attemptIdx);
    signals.push("indicii de tentativă sau de supraviețuire a victimei");
  }
  let report_type: ModelExtraction["report_type"] = "unclear";
  if (historicalIdx >= 0) {
    report_type = "historical";
    record("report_type", historicalIdx);
  } else if (followIdx >= 0) {
    report_type = "follow_up";
    record("report_type", followIdx);
    signals.push("pare o relatare ulterioară (proces, condamnare)");
  } else if (strong) {
    report_type = "new_incident";
  }

  // Relationship: only when exactly one kind is stated.
  const rels = RELATIONSHIP_RULES.map((rule) => ({ rule, idx: rule.patterns.map(find).find((i) => i >= 0) ?? -1 })).filter((r) => r.idx >= 0);
  let perpetrator_relationship: Relationship | null = null;
  if (rels.length === 1 || (rels.length === 2 && rels[0].rule.rel.startsWith("former") && rels[1].rule.rel === rels[0].rule.rel.replace("former_", ""))) {
    perpetrator_relationship = rels[0].rule.rel;
    record("perpetrator_relationship", rels[0].idx);
  }

  // County: explicit "județul X" or Bucharest, or a single county named in
  // the headline ("din Iași", "în Teleorman"). When the headline and the text
  // point to different counties (the text may name where someone comes
  // from), the county stays unknown for the editor to decide.
  const countyHits = COUNTY_PATTERNS.map((c) => ({ code: c.code, idx: find(c.re) })).filter((c) => c.idx >= 0);
  const bIdx = find(BUCHAREST);
  if (bIdx >= 0) countyHits.push({ code: "B", idx: bIdx });
  const titleFolded = foldRomanian(source.title);
  const headline = HEADLINE_COUNTY_PATTERNS.filter((c) => c.re.test(titleFolded));
  const titleIdx = headline.length === 1 ? folded.findIndex((s) => headline[0].re.test(s) && titleFolded.includes(s.slice(0, 40))) : -1;
  const headlineCounty = titleIdx >= 0 ? headline[0].code : null;
  let county: string | null = null;
  let countyConflict = false;
  if (countyHits.length === 1 && headlineCounty && headlineCounty !== countyHits[0].code) {
    countyConflict = true;
  } else if (countyHits.length === 1) {
    county = countyHits[0].code;
    record("county", countyHits[0].idx);
  } else if (countyHits.length === 0 && headlineCounty) {
    county = headlineCounty;
    record("county", titleIdx);
  }
  const foreign = county ? null : foldRomanian(source.title).match(FOREIGN_PLACE);

  let locality: string | null = null;
  let area_type: ModelExtraction["area_type"] = null;
  const locIdx = list.findIndex((s) => LOCALITY_RE.test(s));
  if (locIdx >= 0) {
    const m = list[locIdx].match(LOCALITY_RE)!;
    locality = m[2];
    record("locality", locIdx);
    const kind = foldRomanian(m[1]);
    area_type = kind === "comuna" || kind === "satul" ? "rural" : kind === "orasul" || kind === "municipiul" ? "urban" : null;
    if (area_type) record("area_type", locIdx);
  }

  let incident_date: string | null = null;
  let incident_date_precision: ModelExtraction["incident_date_precision"] = null;
  const dateIdx = folded.findIndex((s) => DATE_RE.test(s) && (DEATH.test(s) || EVENT.test(s)));
  if (dateIdx >= 0) {
    const m = folded[dateIdx].match(DATE_RE)!;
    const value = `${m[3]}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    if (value !== publishedOn) {
      incident_date = value;
      incident_date_precision = "day";
      record("incident_date", dateIdx);
    }
  }

  const victims: { age: number | null }[] = [];
  let victim_count: number | null = null;
  const singleIdx = strong ? folded.findIndex((s) => SINGLE_VICTIM.test(s) && DEATH.test(s)) : -1;
  if (singleIdx >= 0 && !/\b(?:doua|trei|patru) femei\b/.test(all)) {
    victim_count = 1;
    record("victim_count", singleIdx);
    const ageIdx = list.findIndex((s) => AGE_RE.test(s));
    const age = ageIdx >= 0 ? Number(list[ageIdx].match(AGE_RE)![1]) : null;
    victims.push({ age: age !== null && age <= 120 ? age : null });
    if (age !== null) record("victim_age", ageIdx);
  }

  const tri = (re: RegExp, field: EvidenceField): boolean | null => {
    const idx = find(re);
    if (idx < 0) return null;
    record(field, idx);
    return true;
  };
  const previous_protection_order = tri(PROTECTION_ORDER, "previous_protection_order");
  const previous_domestic_violence = tri(PRIOR_VIOLENCE, "previous_domestic_violence");
  const previous_threats = tri(THREATS, "previous_threats");

  const multiple_incidents = /\b(?:al (?:doilea|treilea) caz|alte (?:doua|trei) cazuri|un alt caz)\b/.test(all);
  const contradictions: string[] = [];
  if (strong && attemptIdx >= 0 && DEATH_STATED.test(all)) contradictions.push("Articolul conține atât formulări despre deces, cât și despre tentativă sau supraviețuire.");
  if (rels.length > 1 && !perpetrator_relationship) contradictions.push("Articolul menționează mai multe relații posibile între autor și victimă.");
  if (countyHits.length > 1) contradictions.push("Articolul menționează mai multe județe.");
  if (countyConflict) contradictions.push("Titlul și textul indică județe diferite.");

  let classification: ModelExtraction["classification"];
  let is_candidate: boolean;
  if (foreign && (strong || weak || attemptIdx >= 0)) {
    // The archive covers incidents in Romania only.
    classification = "not_relevant";
    is_candidate = false;
  } else if (strong && attemptIdx < 0 && report_type !== "historical") {
    classification = "possible_femicide";
    is_candidate = true;
  } else if (report_type === "historical" && !strong) {
    // An anniversary or retrospective article without a described killing of a woman.
    classification = "not_relevant";
    is_candidate = false;
  } else if (strong || weak || attemptIdx >= 0) {
    classification = "requires_review";
    is_candidate = strong;
    if (!strong) signals.push("termeni înrudiți (deces, violență domestică), fără o descriere clară a uciderii unei femei");
  } else {
    classification = "not_relevant";
    is_candidate = false;
  }

  const reason = foreign && classification === "not_relevant" && (strong || weak || attemptIdx >= 0)
    ? `Analiză automată pe bază de reguli: titlul indică un incident din afara României (${foreign[1]}), iar arhiva include doar incidente petrecute în România. Verificați dacă articolul a fost încadrat corect.`
    : classification === "not_relevant"
      ? "Analiză automată pe bază de reguli: nu au fost găsite formulări care să descrie uciderea unei femei."
      : `Analiză automată pe bază de reguli: ${signals.join("; ") || "termeni relevanți"}. Verificați articolul complet.`;

  return {
    is_candidate,
    classification,
    incident_type,
    report_type,
    multiple_incidents,
    incident_date,
    incident_date_precision,
    county,
    locality,
    area_type,
    victim_count,
    victims,
    perpetrator_relationship,
    previous_domestic_violence,
    previous_protection_order,
    previous_threats,
    classification_reason: reason,
    supporting_evidence: hits,
    contradictions,
  };
}
