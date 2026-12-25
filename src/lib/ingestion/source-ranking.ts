/**
 * Order of trust between publications (owner's choice, 24 December 2026):
 * a case shows one publication, the best-ranked one among its articles.
 * Matched on the article's web address (the site, with or without "www.").
 * Publications not listed come after every listed one; ties go to the
 * earliest article. The owner named the first two; the rest is a proposal.
 * FEMICID_SOURCE_RANKING (comma-separated sites, most trusted first) replaces
 * the whole list without a code change.
 */
export const SOURCE_RANKING: readonly string[] = [
  "stirileprotv.ro",
  "antena3.ro",
  "digi24.ro",
  "observatornews.ro",
  "agerpres.ro",
  "tvrinfo.ro",
  "mediafax.ro",
  "news.ro",
  "hotnews.ro",
  "g4media.ro",
  "adevarul.ro",
  "libertatea.ro",
  "europafm.ro",
  "spotmedia.ro",
  "newsweek.ro",
  "pressone.ro",
  "context.ro",
  "publicrecord.ro",
  "scena9.ro",
  "gandul.ro",
  "evz.ro",
  "jurnalul.ro",
  "cotidianul.ro",
  "realitatea.net",
  "romaniatv.net",
  "b1tv.ro",
  "stiripesurse.ro",
  "click.ro",
];

/** The order in use: FEMICID_SOURCE_RANKING when set, otherwise the list above. */
export function sourceRanking(env: Record<string, string | undefined> = process.env): readonly string[] {
  const custom = (env.FEMICID_SOURCE_RANKING ?? "")
    .split(",")
    .map((site) => site.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, ""))
    .filter(Boolean);
  return custom.length ? custom : SOURCE_RANKING;
}

/** Position of an article's site in the ranking (lower is better; unlisted = after all). */
export function sourceRank(url: string, ranking: readonly string[] = sourceRanking()): number {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return ranking.length;
  }
  const i = ranking.findIndex((site) => host === site || host.endsWith(`.${site}`));
  return i === -1 ? ranking.length : i;
}

export interface RankableSource {
  id: string;
  url: string;
  publishedOn: string | null;
  /** The headline was only guessed from the web address (the page was never read). */
  provisional?: boolean;
}

/** Whether `a` should replace `b` as a case's source: only for a strictly better one, so public titles stay stable. */
export function isMoreTrusted(a: RankableSource, b: RankableSource): boolean {
  return (Number(a.provisional ?? false) - Number(b.provisional ?? false) || sourceRank(a.url) - sourceRank(b.url)) < 0;
}

/** Real headlines first, then the best-ranked site, then the earliest published, then a stable tie-break. */
export function compareSources(a: RankableSource, b: RankableSource): number {
  return (
    Number(a.provisional ?? false) - Number(b.provisional ?? false) ||
    sourceRank(a.url) - sourceRank(b.url) ||
    (a.publishedOn ?? "9999").localeCompare(b.publishedOn ?? "9999") ||
    a.id.localeCompare(b.id)
  );
}
