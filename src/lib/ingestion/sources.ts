import "server-only";
import { z } from "zod";
import { writeAudit } from "@/lib/admin/audit";
import { AdminError } from "@/lib/admin/errors";
import { normalizeArticleUrl } from "@/lib/admin/urls";
import type { FieldErrors, ParseResult } from "@/lib/admin/validation";
import { actorLabel, type AdminUser } from "@/lib/auth/types";
import { withTransaction } from "@/lib/db/pool";
import { readIngestionSettings, type IngestionSettings } from "./settings";

/** News sources (feeds) and processing limits. Administrator role only. */

export interface SourceFields {
  name: string;
  feedUrl: string;
  homepageUrl: string | null;
  enabled: boolean;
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
  pollIntervalHours: intIn(1, 168, "Între 1 și 168 de ore."),
  maxItemsPerRun: intIn(1, 500, "Între 1 și 500."),
  notes: z
    .string()
    .trim()
    .max(2000, "Cel mult 2000 de caractere.")
    .transform((v) => v || null),
});

function firstErrors(issues: z.core.$ZodIssue[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) errors[String(issue.path[0] ?? "_form")] ??= issue.message;
  return errors;
}

export function parseSourceFields(formData: FormData): ParseResult<SourceFields> {
  const parsed = sourceSchema.safeParse({
    name: str(formData, "name"),
    pollIntervalHours: str(formData, "pollIntervalHours"),
    maxItemsPerRun: str(formData, "maxItemsPerRun"),
    notes: str(formData, "notes"),
  });
  const errors: FieldErrors = parsed.success ? {} : firstErrors(parsed.error.issues);
  const feed = normalizeArticleUrl(str(formData, "feedUrl"));
  if (!feed.ok) errors.feedUrl = feed.error.replace("adresa articolului", "adresa fluxului");
  const homepageRaw = str(formData, "homepageUrl").trim();
  const homepage = homepageRaw ? normalizeArticleUrl(homepageRaw) : null;
  if (homepage && !homepage.ok) errors.homepageUrl = homepage.error;
  if (!parsed.success || !feed.ok || (homepage && !homepage.ok)) return { ok: false, errors };
  return {
    ok: true,
    data: {
      ...parsed.data,
      feedUrl: feed.url,
      homepageUrl: homepage?.ok ? homepage.url : null,
      enabled: str(formData, "enabled") === "on",
    },
  };
}

const actor = (admin: AdminUser) => ({ userId: admin.userId, label: actorLabel(admin) });

function uniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "23505";
}

export async function createSource(admin: AdminUser, fields: SourceFields): Promise<string> {
  try {
    return await withTransaction(async (db) => {
      const { rows } = await db.query<{ id: string }>(
        `insert into femicid.news_sources (name, feed_url, homepage_url, enabled, poll_interval_hours, max_items_per_run, notes, created_by, updated_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $8) returning id`,
        [fields.name, fields.feedUrl, fields.homepageUrl, fields.enabled, fields.pollIntervalHours, fields.maxItemsPerRun, fields.notes, admin.userId],
      );
      await writeAudit(db, actor(admin), {
        action: "source.created",
        entityType: "source",
        entityId: rows[0].id,
        details: { name: fields.name, feedUrl: fields.feedUrl, enabled: fields.enabled },
      });
      return rows[0].id;
    });
  } catch (error) {
    if (uniqueViolation(error)) throw new AdminError("Acest flux este deja configurat.", "feedUrl");
    throw error;
  }
}

export async function updateSource(admin: AdminUser, id: string, fields: SourceFields): Promise<void> {
  try {
    await withTransaction(async (db) => {
      const { rows } = await db.query<{ name: string; feed_url: string; enabled: boolean; poll_interval_hours: number; max_items_per_run: number }>(
        "select name, feed_url, enabled, poll_interval_hours, max_items_per_run from femicid.news_sources where id = $1 for update",
        [id],
      );
      const before = rows[0];
      if (!before) throw new AdminError("Sursa nu există.");
      await db.query(
        `update femicid.news_sources set name = $2, feed_url = $3, homepage_url = $4, enabled = $5, poll_interval_hours = $6,
           max_items_per_run = $7, notes = $8, updated_by = $9,
           etag = case when feed_url = $3 then etag end, last_modified = case when feed_url = $3 then last_modified end
         where id = $1`,
        [id, fields.name, fields.feedUrl, fields.homepageUrl, fields.enabled, fields.pollIntervalHours, fields.maxItemsPerRun, fields.notes, admin.userId],
      );
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      const after = { name: fields.name, feed_url: fields.feedUrl, enabled: fields.enabled, poll_interval_hours: fields.pollIntervalHours, max_items_per_run: fields.maxItemsPerRun };
      for (const [k, v] of Object.entries(after)) {
        if (before[k as keyof typeof before] !== v) changes[k] = { from: before[k as keyof typeof before], to: v };
      }
      await writeAudit(db, actor(admin), { action: "source.updated", entityType: "source", entityId: id, details: { changes } });
    });
  } catch (error) {
    if (uniqueViolation(error)) throw new AdminError("Acest flux este deja configurat.", "feedUrl");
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
});

export function parseIngestionSettings(formData: FormData): ParseResult<IngestionSettingsInput> {
  const parsed = settingsSchema.safeParse({
    aiMonthlyBudgetUsd: str(formData, "aiMonthlyBudgetUsd"),
    aiMaxCallsPerRun: str(formData, "aiMaxCallsPerRun"),
    maxFetchesPerRun: str(formData, "maxFetchesPerRun"),
    minHostIntervalSeconds: str(formData, "minHostIntervalSeconds"),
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
         max_fetches_per_run = $4, min_host_interval_seconds = $5, updated_by = $6`,
      [input.scheduleEnabled, input.aiMonthlyBudgetUsd, input.aiMaxCallsPerRun, input.maxFetchesPerRun, input.minHostIntervalSeconds, admin.userId],
    );
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [k, v] of Object.entries(input)) {
      const old = before[k as keyof IngestionSettingsInput];
      if (old !== v) changes[k] = { from: old, to: v };
    }
    await writeAudit(db, actor(admin), { action: "ingestion.settings_updated", entityType: "ingestion", details: { changes } });
  });
}
