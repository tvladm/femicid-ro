import { foldRomanian } from "./text";

/**
 * Duplicate detection (pure). A candidate article is compared with existing
 * cases and other candidates; each comparison gives a score between 0 and 1
 * and the reasons behind it. Nothing is merged automatically: matches are
 * suggestions shown to the editor, who decides.
 *
 * Exact URL duplicates never reach this point: the database enforces unique
 * URLs for candidates and articles, and imports check both tables first.
 */

export interface IncidentFacts {
  title: string;
  countyCode: string | null;
  incidentDate: string | null;
  locality: string | null;
  ages: (number | null)[];
  relationship: string | null;
  /** When the article was published; for a case, its first report. */
  reportedOn?: string | null;
}

export interface DuplicateTarget extends IncidentFacts {
  kind: "case" | "candidate";
  id: string;
}

export interface DuplicateMatch {
  kind: "case" | "candidate";
  id: string;
  title: string;
  score: number;
  level: "likely" | "possible";
  /** Strong enough to group automatically (see strongMatch). */
  strong?: boolean;
  reasons: string[];
}

export const LIKELY_THRESHOLD = 0.75;
export const POSSIBLE_THRESHOLD = 0.45;

/** Reports further apart than this may be about two killings: only the AI or an editor may join them. */
export const DISTANT_DAYS = 45;

const STOPWORDS = new Set(
  "care este sunt fost dupa pentru despre intr dintr intre unei unui acest aceasta aceste acum foarte mult doar inca catre langa spre fara prin astfel cele cel cea cei".split(" "),
);

export function titleTokens(title: string): Set<string> {
  return new Set(
    foldRomanian(title)
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !STOPWORDS.has(t) && !/^(stire|fictiv|fictiva)$/.test(t))
      // Crude stemming: Romanian inflection mostly changes word endings.
      .map((t) => t.slice(0, 6)),
  );
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared++;
  return shared / (a.size + b.size - shared);
}

function dayNumber(value: string): number {
  const [y, m, d] = value.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

function sameLocality(a: string, b: string): boolean {
  const fold = (s: string) => foldRomanian(s).replace(/^(comuna|satul|orasul|municipiul|localitatea)\s+/, "").trim();
  return fold(a) === fold(b);
}

/** Scores how likely `b` describes the same incident as `a`. */
export function scorePair(a: IncidentFacts, b: IncidentFacts): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;

  const similarity = jaccard(titleTokens(a.title), titleTokens(b.title));
  if (similarity >= 0.2) {
    score += 0.5 * Math.min(1, similarity / 0.6);
    reasons.push(similarity >= 0.5 ? "Titluri foarte asemănătoare." : "Titluri parțial asemănătoare.");
  }

  if (a.countyCode && b.countyCode) {
    if (a.countyCode === b.countyCode) {
      score += 0.2;
      reasons.push("Același județ.");
    } else {
      score -= 0.5;
    }
  }

  if (a.incidentDate && b.incidentDate) {
    if (a.incidentDate.length === 10 && b.incidentDate.length === 10) {
      const diff = Math.abs(dayNumber(a.incidentDate) - dayNumber(b.incidentDate));
      if (diff <= 2) {
        score += 0.2;
        reasons.push(diff === 0 ? "Aceeași dată a incidentului." : "Date ale incidentului apropiate.");
      } else if (diff <= 10) {
        score += 0.05;
      } else if (diff > DISTANT_DAYS) {
        score -= 0.4;
      }
    } else if (a.incidentDate.slice(0, 7) === b.incidentDate.slice(0, 7) && a.incidentDate.length >= 7 && b.incidentDate.length >= 7) {
      score += 0.1;
      reasons.push("Aceeași lună a incidentului.");
    } else if (a.incidentDate.slice(0, 4) !== b.incidentDate.slice(0, 4)) {
      score -= 0.4;
    }
  }

  if (a.locality && b.locality) {
    if (sameLocality(a.locality, b.locality)) {
      score += 0.15;
      reasons.push("Aceeași localitate.");
    } else {
      score -= 0.1;
    }
  }

  const agesA = a.ages.filter((x): x is number => x !== null);
  const agesB = b.ages.filter((x): x is number => x !== null);
  if (agesA.length && agesB.length) {
    if (agesA.some((x) => agesB.some((y) => Math.abs(x - y) <= 1))) {
      score += 0.15;
      reasons.push("Vârsta victimei coincide.");
    } else {
      score -= 0.3;
    }
  }

  if (a.relationship && b.relationship) {
    if (a.relationship === b.relationship) {
      score += 0.05;
      reasons.push("Aceeași relație victimă–agresor.");
    } else {
      score -= 0.1;
    }
  }

  return { score: Math.max(0, Math.min(1, Math.round(score * 100) / 100)), reasons };
}

function datesCompatible(a: string, b: string): boolean {
  if (a.length === 10 && b.length === 10) return Math.abs(dayNumber(a) - dayNumber(b)) <= 2;
  const n = Math.min(a.length, b.length);
  return a.slice(0, n) === b.slice(0, n);
}

/**
 * Whether two reports almost certainly describe the same incident, so their
 * articles may be grouped automatically (still reviewed by an editor, who can
 * separate them). Requires a likely score, the same county, the same date or
 * locality, and no contradiction on dates, localities, ages or relationship.
 * Without the day of both incidents, reports that are months apart never match
 * strongly: the later one may be about another killing in the same town.
 */
export function strongMatch(a: IncidentFacts, b: IncidentFacts, score: number): boolean {
  if (score < LIKELY_THRESHOLD) return false;
  if (!a.countyCode || a.countyCode !== b.countyCode) return false;
  const datesKnown = Boolean(a.incidentDate && b.incidentDate);
  const localitiesKnown = Boolean(a.locality && b.locality);
  if (datesKnown && !datesCompatible(a.incidentDate!, b.incidentDate!)) return false;
  if (localitiesKnown && !sameLocality(a.locality!, b.locality!)) return false;
  if (!datesKnown && !localitiesKnown) return false;
  const daysKnown = daysApart(a.incidentDate, b.incidentDate) !== null;
  if (!daysKnown && (daysApart(a.reportedOn ?? null, b.reportedOn ?? null) ?? 0) > DISTANT_DAYS) return false;
  const agesA = a.ages.filter((x): x is number => x !== null);
  const agesB = b.ages.filter((x): x is number => x !== null);
  if (agesA.length && agesB.length && !agesA.some((x) => agesB.some((y) => Math.abs(x - y) <= 1))) return false;
  if (a.relationship && b.relationship && a.relationship !== b.relationship) return false;
  return true;
}

/** Matches above the "possible" threshold, best first (at most `limit`). */
export function findDuplicates(candidate: IncidentFacts, targets: DuplicateTarget[], limit = 5): DuplicateMatch[] {
  const matches: DuplicateMatch[] = [];
  for (const target of targets) {
    const { score, reasons } = scorePair(candidate, target);
    if (score < POSSIBLE_THRESHOLD) continue;
    matches.push({
      kind: target.kind,
      id: target.id,
      title: target.title.slice(0, 300),
      score,
      level: score >= LIKELY_THRESHOLD ? "likely" : "possible",
      strong: strongMatch(candidate, target, score),
      reasons,
    });
  }
  return matches.sort((x, y) => y.score - x.score).slice(0, limit);
}

/** Days between two full dates; null when either is missing or less precise. */
export function daysApart(a: string | null, b: string | null): number | null {
  if (a?.length !== 10 || b?.length !== 10) return null;
  return Math.abs(dayNumber(a) - dayNumber(b));
}

/** Whether the stated incident dates rule out one incident (too far apart, or different years). */
function datesFarApart(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const days = daysApart(a, b);
  return days !== null ? days > DISTANT_DAYS : a.slice(0, 4) !== b.slice(0, 4);
}

/**
 * Recorded cases a new femicide report may be about, best match first: those
 * of the same county (or, when a county is unknown, those with any
 * resemblance) whose date does not rule it out. Used only to choose what the
 * AI compares: newspapers differ on ages, localities and relationships, so a
 * low score must not hide a case from it.
 */
export function casesToCompare(report: IncidentFacts, targets: DuplicateTarget[], limit = 8): string[] {
  return targets
    .filter((t) => t.kind === "case" && !datesFarApart(report.incidentDate, t.incidentDate))
    .filter((t) => !report.countyCode || !t.countyCode || report.countyCode === t.countyCode)
    .map((t) => ({ id: t.id, sameCounty: Boolean(report.countyCode && t.countyCode), score: scorePair(report, t).score }))
    .filter((t) => t.sameCounty || t.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map((t) => t.id);
}
