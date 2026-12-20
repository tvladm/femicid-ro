import "server-only";
import { AdminError } from "@/lib/admin/errors";
import type { AdminUser } from "@/lib/auth/types";
import { getPool, withTransaction } from "@/lib/db/pool";
import { formatRomanianDate } from "@/lib/formatting/dates";
import { todayInBucharest } from "@/lib/formatting/dates";
import { CATALOGUE, catalogueEntry, type CatalogueEntry } from "./catalogue";
import { detectSource, sourcesFromReport, type DetectionReport } from "./detect";
import { gdeltSourceUrl } from "./discovery";
import { insertSource, type SourceFields } from "./sources";
import { truncate } from "./text";

/**
 * Creates sources from a site address (or catalogue entries) using
 * automatic detection. Sources are created disabled: an administrator
 * enables them after checking the publishers' terms of use.
 */

export interface SetupResult {
  key: string | null;
  name: string;
  created: number;
  report: DetectionReport | null;
  error: string | null;
}

function detectionNotes(report: DetectionReport): string {
  const parts = [`Detectat automat pe ${formatRomanianDate(todayInBucharest())}.`];
  parts.push(`robots.txt: ${report.robots === "ok" ? "citit" : report.robots === "missing" ? "lipsește (totul permis)" : "inaccesibil"}.`);
  for (const f of report.feeds) parts.push(`Flux: ${f.url} (${f.items} articole, ${f.relevant} relevante acum).`);
  for (const s of report.sitemaps) {
    parts.push(`Sitemap: ${s.url} (${s.kind === "index" ? `${s.children} fișiere${s.dated ? ", organizate pe date" : ""}` : `${s.entries} adrese`}).`);
  }
  for (const p of report.problems) parts.push(p);
  return truncate(parts.join(" "), 2000);
}

async function existingUrls(urls: string[]): Promise<Set<string>> {
  const { rows } = await getPool().query<{ feed_url: string }>("select feed_url from femicid.news_sources where feed_url = any($1::text[])", [urls]);
  return new Set(rows.map((r) => r.feed_url));
}

async function createAll(admin: AdminUser, fields: SourceFields[], key: string | null): Promise<number> {
  if (!fields.length) return 0;
  const known = await existingUrls(fields.map((f) => f.feedUrl));
  const fresh = fields.filter((f) => !known.has(f.feedUrl));
  if (!fresh.length) return 0;
  await withTransaction(async (db) => {
    for (const f of fresh) await insertSource(db, admin, f, key);
  });
  return fresh.length;
}

/** Detects a site's feeds and sitemaps and creates the corresponding (disabled) sources. */
export async function setupFromSite(
  admin: AdminUser,
  url: string,
  meta: { name: string | null; scope: SourceFields["scope"]; countyCode: string | null; key?: string },
): Promise<SetupResult> {
  const report = await detectSource(getPool(), url).catch((error: unknown) => {
    if (error instanceof Error && error.name === "FetchError") throw new AdminError(error.message, "siteUrl");
    throw error;
  });
  const name = meta.name ?? report.name ?? new URL(report.siteUrl).host;
  const fields = sourcesFromReport(report, { name, scope: meta.scope, countyCode: meta.countyCode }).map((f) => ({ ...f, notes: detectionNotes(report) }));
  const created = await createAll(admin, fields, meta.key ?? null);
  return {
    key: meta.key ?? null,
    name,
    created,
    report,
    error: fields.length ? null : report.problems.join(" ") || "Nu a fost găsită nicio metodă de descoperire permisă.",
  };
}

function gdeltFields(entry: CatalogueEntry): SourceFields {
  const query = entry.query ?? "";
  return {
    name: entry.name,
    kind: "gdelt",
    feedUrl: gdeltSourceUrl(query),
    homepageUrl: "https://www.gdeltproject.org/",
    searchQuery: query,
    linkPattern: null,
    scope: "search",
    countyCode: null,
    enabled: false,
    monitor: true,
    termsChecked: false,
    pollIntervalHours: 2,
    maxItemsPerRun: 250,
    notes: "Căutare GDELT DOC 2.0 (gratuită, fără cheie). Acoperă aproximativ ultimele trei luni; titlurile sunt filtrate înainte de analiză.",
  };
}

export async function importedCatalogueKeys(): Promise<Map<string, number>> {
  const { rows } = await getPool().query<{ catalogue_key: string; n: string }>(
    "select catalogue_key, count(*) as n from femicid.news_sources where catalogue_key is not null group by catalogue_key",
  );
  return new Map(rows.map((r) => [r.catalogue_key, Number(r.n)]));
}

/**
 * Imports catalogue entries that have no source yet, a few sites at a time,
 * until `budgetMs` is used up (the rest can be imported with another click).
 */
export async function importCatalogue(admin: AdminUser, keys: string[] | "all", budgetMs: number): Promise<{ results: SetupResult[]; remaining: number }> {
  const imported = await importedCatalogueKeys();
  const wanted = (keys === "all" ? [...CATALOGUE] : keys.map(catalogueEntry).filter((e): e is CatalogueEntry => Boolean(e))).filter((e) => !imported.has(e.key));
  const deadline = Date.now() + budgetMs;
  const results: SetupResult[] = [];
  const queue = [...wanted];
  const worker = async () => {
    while (queue.length && Date.now() < deadline) {
      const entry = queue.shift()!;
      try {
        if (entry.scope === "search") {
          const created = await createAll(admin, [gdeltFields(entry)], entry.key);
          results.push({ key: entry.key, name: entry.name, created, report: null, error: null });
        } else {
          results.push(await setupFromSite(admin, entry.url, { name: entry.name, scope: entry.scope, countyCode: entry.county ?? null, key: entry.key }));
        }
      } catch (error) {
        if (!(error instanceof AdminError)) console.error("Catalogue import failed", entry.key, error);
        results.push({ key: entry.key, name: entry.name, created: 0, report: null, error: error instanceof AdminError ? error.message : "Eroare neașteptată." });
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return { results, remaining: queue.length };
}
