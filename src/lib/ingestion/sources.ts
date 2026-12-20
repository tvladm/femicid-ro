import "server-only";
import { z } from "zod";
import { writeAudit } from "@/lib/admin/audit";
import { AdminError } from "@/lib/admin/errors";
import { normalizeArticleUrl } from "@/lib/admin/urls";
import type { FieldErrors, ParseResult } from "@/lib/admin/validation";
import { actorLabel, type AdminUser } from "@/lib/auth/types";
import { withTransaction, type Queryable } from "@/lib/db/pool";
import { isCountyCode } from "@/lib/geography/counties";
import { gdeltSourceUrl } from "./discovery";
import { readIngestionSettings, type IngestionSettings } from "./settings";

/** News sources and processing limits. Administrator role only. */

export const SOURCE_KINDS = ["rss", "sitemap", "listing", "gdelt"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export const SOURCE_SCOPES = ["national", "regional", "official", "search"] as const;
export type SourceScope = (typeof SOURCE_SCOPES)[number];

export interface SourceFields {
  name: string;
  kind: SourceKind;
  feedUrl: string;
  homepageUrl: string | null;
  searchQuery: string | null;
  linkPattern: string | null;
  scope: SourceScope | null;
  countyCode: string | null;
  enabled: boolean;
  monitor: boolean;
  /** The administrator confirms that the publisher's terms allow this use. */
  termsChecked: boolean;
  pollIntervalHours: number;
  maxItemsPerRun: number;
  notes: string | null;
}

function str(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

const intIn = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => /^\d+$/.test(v) && Number(v) >= min && Number(v) <= max, message)
    .transform(Number);

const sourceSchema = z.object({
  name: z.string().trim().min(1, "Introduceți numele publicației.").max(200, "Cel mult 200 de caractere."),
  kind: z.enum(SOURCE_KINDS, { message: "Alegeți metoda de descoperire." }),
  pollIntervalHours: intIn(1, 168, "Între 1 și 168 de ore."),
  maxItemsPerRun: intIn(1, 500, "Între 1 și 500."),
  notes: z
    .string()
    .trim()
    .max(2000, "Cel mult 2000 de caractere.")
    .transform((v) => v || null),
  scope: z
    .string()
    .trim()
    .transform((v) => v || null)
    .refine((v) => v === null || (SOURCE_SCOPES as readonly string[]).includes(v), "Alegeți tipul sursei.")
    .transform((v) => v as SourceScope | null),
  countyCode: z
    .string()
    .trim()
    .transform((v) => v || null)
    .refine((v) => v === null || isCountyCode(v), "Alegeți un județ din listă."),
  linkPattern: z
    .string()
    .trim()
    .max(300, "Cel mult 300 de caractere.")
    .transform((v) => v || null)
    .refine((v) => {
      if (v === null) return true;
      try {
        new RegExp(v, "i");
        return true;
      } catch {
        return false;
      }
    }, "Expresia regulată nu este validă."),
  searchQuery: z
    .string()
    .trim()
    .max(500, "Cel mult 500 de caractere.")
    .transform((v) => v || null),
});

function firstErrors(issues: z.core.$ZodIssue[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) errors[String(issue.path[0] ?? "_form")] ??= issue.message;
  return errors;
}

const PAGE_TOKEN = "femicidpage0000";

/** Validates a source address; "{page}" is kept for listing pages. */
function normalizeSourceUrl(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const withToken = raw.trim().replaceAll("{page}", PAGE_TOKEN);
  const result = normalizeArticleUrl(withToken);
  if (!result.ok) return { ok: false, error: result.error.replace("adresa articolului", "adresa sursei") };
  return { ok: true, url: result.url.replaceAll(PAGE_TOKEN, "{page}") };
}

export function parseSourceFields(formData: FormData): ParseResult<SourceFields> {
  const parsed = sourceSchema.safeParse({
    name: str(formData, "name"),
    kind: str(formData, "kind") || "rss",
    pollIntervalHours: str(formData, "pollIntervalHours"),
    maxItemsPerRun: str(formData, "maxItemsPerRun"),
    notes: str(formData, "notes"),
    scope: str(formData, "scope"),
    countyCode: str(formData, "countyCode"),
    linkPattern: str(formData, "linkPattern"),
    searchQuery: str(formData, "searchQuery"),
  });
  const errors: FieldErrors = parsed.success ? {} : firstErrors(parsed.error.issues);
  const kind = parsed.success ? parsed.data.kind : null;

  let feedUrl: string | null = null;
  if (kind === "gdelt") {
    const query = parsed.success ? parsed.data.searchQuery : null;
    if (!query) errors.searchQuery = "Introduceți interogarea GDELT.";
    else feedUrl = gdeltSourceUrl(query);
  } else {
    const feed = normalizeSourceUrl(str(formData, "feedUrl"));
    if (!feed.ok) errors.feedUrl = feed.error;
    else feedUrl = feed.url;
  }
  const homepageRaw = str(formData, "homepageUrl").trim();
  const homepage = homepageRaw ? normalizeArticleUrl(homepageRaw) : null;
  if (homepage && !homepage.ok) errors.homepageUrl = homepage.error;

  const enabled = str(formData, "enabled") === "on";
  const termsChecked = str(formData, "termsChecked") === "on";
  if (enabled && !termsChecked && str(formData, "termsAlreadyChecked") !== "true") {
    errors.termsChecked = "Confirmați că ați verificat condițiile de utilizare ale publicației înainte de a activa sursa.";
  }
  if (!parsed.success || !feedUrl || Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      ...parsed.data,
      searchQuery: kind === "gdelt" ? parsed.data.searchQuery : null,
      feedUrl,
      homepageUrl: homepage?.ok ? homepage.url : null,
      enabled,
      monitor: str(formData, "monitor") === "on",
      termsChecked,
    },
  };
}

const actor = (admin: AdminUser) => ({ userId: admin.userId, label: actorLabel(admin) });

function uniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "23505";
}

const SOURCE_COLUMNS = `name, kind, feed_url, homepage_url, search_query, link_pattern, scope, county_code, enabled, monitor,
  poll_interval_hours, max_items_per_run, notes`;

const sourceValues = (f: SourceFields) => [
  f.name,
  f.kind,
  f.feedUrl,
  f.homepageUrl,
  f.searchQuery,
  f.linkPattern,
  f.scope,
  f.countyCode,
  f.enabled,
  f.monitor,
  f.pollIntervalHours,
  f.maxItemsPerRun,
  f.notes,
];

/** Inserts a source inside a transaction (also used by the catalogue import). */
export async function insertSource(db: Queryable, admin: AdminUser, fields: SourceFields, catalogueKey: string | null = null): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into femicid.news_sources (${SOURCE_COLUMNS}, catalogue_key, terms_checked_at, terms_checked_by, created_by, updated_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
             case when $15 then now() end, case when $15 then $16::uuid end, $16, $16)
     returning id`,
    [...sourceValues(fields), catalogueKey, fields.termsChecked, admin.userId],
  );
  await writeAudit(db, actor(admin), {
    action: "source.created",
    entityType: "source",
    entityId: rows[0].id,
    details: { name: fields.name, kind: fields.kind, feedUrl: fields.feedUrl, enabled: fields.enabled, monitor: fields.monitor, termsChecked: fields.termsChecked },
  });
  return rows[0].id;
}

export async function createSource(admin: AdminUser, fields: SourceFields): Promise<string> {
  try {
    return await withTransaction((db) => insertSource(db, admin, fields));
  } catch (error) {
    if (uniqueViolation(error)) throw new AdminError("Această sursă este deja configurată.", fields.kind === "gdelt" ? "searchQuery" : "feedUrl");
    throw error;
  }
}

export async function updateSource(admin: AdminUser, id: string, fields: SourceFields): Promise<void> {
  try {
    await withTransaction(async (db) => {
      const { rows } = await db.query<Record<string, unknown>>(
        "select name, kind, feed_url, enabled, monitor, poll_interval_hours, max_items_per_run, terms_checked_at from femicid.news_sources where id = $1 for update",
        [id],
      );
      const before = rows[0];
      if (!before) throw new AdminError("Sursa nu există.");
      await db.query(
        `update femicid.news_sources set name = $2, kind = $3, feed_url = $4, homepage_url = $5, search_query = $6, link_pattern = $7,
           scope = $8, county_code = $9, enabled = $10, monitor = $11, poll_interval_hours = $12, max_items_per_run = $13, notes = $14,
           updated_by = $15,
           terms_checked_at = case when $16 and terms_checked_at is null then now() else terms_checked_at end,
           terms_checked_by = case when $16 and terms_checked_at is null then $15::uuid else terms_checked_by end,
           etag = case when feed_url = $4 then etag end, last_modified = case when feed_url = $4 then last_modified end
         where id = $1`,
        [id, ...sourceValues(fields), admin.userId, fields.termsChecked],
      );
      if (fields.enabled && !before.terms_checked_at && !fields.termsChecked) {
        throw new AdminError("Confirmați că ați verificat condițiile de utilizare ale publicației înainte de a activa sursa.", "termsChecked");
      }
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      const after: Record<string, unknown> = {
        name: fields.name,
        kind: fields.kind,
        feed_url: fields.feedUrl,
        enabled: fields.enabled,
        monitor: fields.monitor,
        poll_interval_hours: fields.pollIntervalHours,
        max_items_per_run: fields.maxItemsPerRun,
      };
      for (const [k, v] of Object.entries(after)) if (before[k] !== v) changes[k] = { from: before[k], to: v };
      if (fields.termsChecked && !before.terms_checked_at) changes.terms_checked = { from: false, to: true };
      await writeAudit(db, actor(admin), { action: "source.updated", entityType: "source", entityId: id, details: { changes } });
    });
  } catch (error) {
    if (uniqueViolation(error)) throw new AdminError("Această sursă este deja configurată.", fields.kind === "gdelt" ? "searchQuery" : "feedUrl");
    throw error;
  }
}

/** Deletes a source. Its candidates are kept (their source becomes unknown). */
export async function deleteSource(admin: AdminUser, id: string): Promise<void> {
  await withTransaction(async (db) => {
    const { rows } = await db.query<{ name: string; feed_url: string }>("delete from femicid.news_sources where id = $1 returning name, feed_url", [id]);
    if (!rows[0]) throw new AdminError("Sursa nu există.");
    await writeAudit(db, actor(admin), { action: "source.deleted", entityType: "source", entityId: id, details: { name: rows[0].name, feedUrl: rows[0].feed_url } });
  });
}

/**
 * Enables the given (or all) disabled sources after the administrator has
 * confirmed that their terms of use were checked.
 */
/** Enables the given sources, every inactive source ("all"), or only the inactive national publications ("national"). */
export async function enableSources(admin: AdminUser, ids: string[] | "all" | "national"): Promise<number> {
  return withTransaction(async (db) => {
    const { rows } = await db.query<{ id: string; name: string }>(
      `update femicid.news_sources set enabled = true, updated_by = $2,
         terms_checked_at = coalesce(terms_checked_at, now()), terms_checked_by = coalesce(terms_checked_by, $2::uuid)
       where not enabled and ($1::uuid[] is null or id = any($1::uuid[])) and ($3::text is null or scope = $3)
       returning id, name`,
      [Array.isArray(ids) ? ids : null, admin.userId, ids === "national" ? "national" : null],
    );
    for (const r of rows) {
      await writeAudit(db, actor(admin), { action: "source.enabled", entityType: "source", entityId: r.id, details: { name: r.name, termsChecked: true } });
    }
    return rows.length;
  });
}

// ---------------------------------------------------------------------------
// Processing limits
// ---------------------------------------------------------------------------

export type IngestionSettingsInput = Omit<IngestionSettings, "updatedAt">;

const settingsSchema = z.object({
  aiMonthlyBudgetUsd: z
    .string()
    .trim()
    .transform((v) => v.replace(",", "."))
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) <= 10000, "O sumă între 0 și 10000 (cel mult două zecimale).")
    .transform(Number),
  aiMaxCallsPerRun: intIn(0, 500, "Între 0 și 500."),
  maxFetchesPerRun: intIn(1, 500, "Între 1 și 500."),
  minHostIntervalSeconds: intIn(1, 3600, "Între 1 și 3600 de secunde."),
  maxBackfillStepsPerRun: intIn(0, 200, "Între 0 și 200."),
  discoveryFilter: z.enum(["strict", "broad"], { message: "Alegeți filtrul." }),
});

export function parseIngestionSettings(formData: FormData): ParseResult<IngestionSettingsInput> {
  const parsed = settingsSchema.safeParse({
    aiMonthlyBudgetUsd: str(formData, "aiMonthlyBudgetUsd"),
    aiMaxCallsPerRun: str(formData, "aiMaxCallsPerRun"),
    maxFetchesPerRun: str(formData, "maxFetchesPerRun"),
    minHostIntervalSeconds: str(formData, "minHostIntervalSeconds"),
    maxBackfillStepsPerRun: str(formData, "maxBackfillStepsPerRun"),
    discoveryFilter: str(formData, "discoveryFilter"),
  });
  if (!parsed.success) return { ok: false, errors: firstErrors(parsed.error.issues) };
  return { ok: true, data: { ...parsed.data, scheduleEnabled: str(formData, "scheduleEnabled") === "on" } };
}

export async function updateIngestionSettings(admin: AdminUser, input: IngestionSettingsInput): Promise<void> {
  await withTransaction(async (db) => {
    await db.query("select 1 from femicid.ingestion_settings for update");
    const before = await readIngestionSettings(db);
    await db.query(
      `update femicid.ingestion_settings set schedule_enabled = $1, ai_monthly_budget_usd = $2, ai_max_calls_per_run = $3,
         max_fetches_per_run = $4, min_host_interval_seconds = $5, updated_by = $6, discovery_filter = $7, max_backfill_steps_per_run = $8`,
      [
        input.scheduleEnabled,
        input.aiMonthlyBudgetUsd,
        input.aiMaxCallsPerRun,
        input.maxFetchesPerRun,
        input.minHostIntervalSeconds,
        admin.userId,
        input.discoveryFilter,
        input.maxBackfillStepsPerRun,
      ],
    );
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [k, v] of Object.entries(input)) {
      const old = before[k as keyof IngestionSettingsInput];
      if (old !== v) changes[k] = { from: old, to: v };
    }
    await writeAudit(db, actor(admin), { action: "ingestion.settings_updated", entityType: "ingestion", details: { changes } });
  });
}
