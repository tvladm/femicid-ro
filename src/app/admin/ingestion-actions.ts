"use server";

import { redirect } from "next/navigation";
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/app/admin/actions";
import { AdminError } from "@/lib/admin/errors";
import { parseArticleFields, parseCaseFields } from "@/lib/admin/validation";
import { requireAdmin } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/config/site";
import { PUBLIC_DATA_TAG } from "@/lib/data/published";
import { todayInBucharest } from "@/lib/formatting/dates";
import { runSync } from "@/lib/ingestion/pipeline";
import {
  approveCandidate,
  associateCandidate,
  importBatch,
  importUrl,
  rejectCandidate,
  requeueCandidate,
  setCandidateStatus,
} from "@/lib/ingestion/review";
import { createSource, deleteSource, parseIngestionSettings, parseSourceFields, updateIngestionSettings, updateSource } from "@/lib/ingestion/sources";

/**
 * Server Actions for discovery and review. Each re-authorizes the caller:
 * editors review and import; only administrators manage sources and limits.
 */

const uuid = z.string().uuid();
const version = z.string().min(10).max(40);

function values(formData: FormData): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$") || typeof value !== "string") continue;
    const existing = out[key];
    out[key] = existing === undefined ? value : Array.isArray(existing) ? [...existing, value] : [existing, value];
  }
  return out;
}

function fail(error: unknown): ActionState {
  if (error instanceof AdminError) {
    return { error: error.message, fieldErrors: error.field ? { [error.field]: error.message } : undefined, conflictCaseId: error.caseId };
  }
  console.error("Ingestion action failed", error);
  return { error: "Operația nu a putut fi efectuată. Nicio modificare nu a fost salvată. Încercați din nou." };
}

function ids(formData: FormData): { id: string; version: string } | null {
  const id = uuid.safeParse(formData.get("candidateId"));
  const v = version.safeParse(formData.get("candidateVersion"));
  return id.success && v.success ? { id: id.data, version: v.data } : null;
}

export async function approveCandidateAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const c = ids(formData);
  if (!c) return { error: "Cerere invalidă." };
  const today = todayInBucharest();
  const fields = parseCaseFields(formData, today);
  const article = parseArticleFields(formData, { today, allowDemo: isDemoMode(), prefix: "article." });
  if (!fields.ok || !article.ok) {
    return {
      error: "Formularul conține erori. Verificați câmpurile marcate.",
      fieldErrors: { ...(fields.ok ? {} : fields.errors), ...(article.ok ? {} : article.errors) },
      values: values(formData),
    };
  }
  let caseId: string;
  try {
    ({ caseId } = await approveCandidate(admin, c.id, c.version, fields.data, article.data));
  } catch (error) {
    const state = fail(error);
    if (error instanceof AdminError && error.field) state.fieldErrors = { [`article.${error.field}`]: error.message };
    return { ...state, values: values(formData) };
  }
  redirect(`/admin/cazuri/${caseId}?mesaj=creat`);
}

export async function associateCandidateAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const c = ids(formData);
  if (!c) return { error: "Cerere invalidă." };
  const caseId = String(formData.get("caseId") ?? "").trim().toLowerCase();
  const article = parseArticleFields(formData, { today: todayInBucharest(), allowDemo: isDemoMode(), prefix: "article." });
  if (!article.ok) return { error: "Formularul conține erori. Verificați câmpurile marcate.", fieldErrors: article.errors, values: values(formData) };
  try {
    const result = await associateCandidate(admin, c.id, c.version, caseId, article.data);
    if (result.publicChanged) updateTag(PUBLIC_DATA_TAG);
  } catch (error) {
    return { ...fail(error), values: values(formData) };
  }
  redirect(`/admin/cazuri/${caseId}?mesaj=sursa-adaugata`);
}

const decision = z.enum(["needs_verification", "saved", "pending_review", "reject", "requeue"]);

export async function candidateDecisionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const c = ids(formData);
  const d = decision.safeParse(formData.get("decision"));
  if (!c || !d.success) return { error: "Cerere invalidă." };
  const note = typeof formData.get("note") === "string" ? String(formData.get("note")) : null;
  try {
    if (d.data === "reject") {
      const preset = String(formData.get("reasonPreset") ?? "");
      const text = String(formData.get("reason") ?? "").trim();
      await rejectCandidate(admin, c.id, c.version, [preset, text].filter(Boolean).join(" ").trim());
    } else if (d.data === "requeue") {
      await requeueCandidate(admin, c.id, c.version);
      // Analyse it right away (skipped if another synchronization is running).
      await runSync({ trigger: "manual", triggeredBy: admin.userId, candidateIds: [c.id] });
    } else {
      await setCandidateStatus(admin, c.id, c.version, d.data, note);
    }
  } catch (error) {
    return { ...fail(error), values: values(formData) };
  }
  refresh();
  return {
    message: {
      needs_verification: "Articolul a fost marcat pentru verificare suplimentară.",
      saved: "Articolul a fost salvat pentru mai târziu.",
      pending_review: "Articolul a fost readus în lista de analizat.",
      reject: "Articolul a fost respins. Detaliile extrase au fost șterse.",
      requeue: "Articolul a fost reanalizat.",
    }[d.data],
  };
}

export async function importUrlAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  let target: string;
  try {
    const outcome = await importUrl(admin, String(formData.get("url") ?? ""));
    if (outcome.kind === "existing_article") {
      return {
        error: "Acest articol este deja înregistrat ca sursă a unui caz.",
        conflictCaseId: outcome.caseId ?? undefined,
        values: values(formData),
      };
    }
    target =
      outcome.kind === "existing_candidate"
        ? `/admin/candidati/${outcome.candidateId}?mesaj=existent`
        : `/admin/candidati/${outcome.candidateId}?mesaj=${outcome.run ? "importat" : "in-coada"}`;
  } catch (error) {
    return { ...fail(error), values: values(formData) };
  }
  redirect(target);
}

export async function importBatchAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  try {
    const result = await importBatch(admin, String(formData.get("urls") ?? ""));
    refresh();
    const parts = [`${result.queued} ${result.queued === 1 ? "articol a fost adăugat" : "articole au fost adăugate"} în coadă.`];
    if (result.duplicates) parts.push(`${result.duplicates} ${result.duplicates === 1 ? "adresă era deja cunoscută" : "adrese erau deja cunoscute"}.`);
    if (result.invalid.length) parts.push(`${result.invalid.length} ${result.invalid.length === 1 ? "linie nu este validă" : "linii nu sunt valide"}: ${result.invalid.slice(0, 5).map((i) => `„${i.line}”`).join(", ")}.`);
    return { message: parts.join(" ") };
  } catch (error) {
    return { ...fail(error), values: values(formData) };
  }
}

export async function runSyncAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const sourceId = uuid.safeParse(formData.get("sourceId"));
  try {
    const run = await runSync({ trigger: "manual", triggeredBy: admin.userId, sourceId: sourceId.success ? sourceId.data : undefined });
    refresh();
    if (run.status === "skipped") return { error: run.message };
    return {
      message: `${run.message} Surse verificate: ${run.sourcesChecked}; articole noi în coadă: ${run.candidatesCreated}; articole analizate: ${run.candidatesAnalyzed}; erori: ${run.failures}.`,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function saveSourceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  const parsed = parseSourceFields(formData);
  if (!parsed.ok) return { error: "Formularul conține erori. Verificați câmpurile marcate.", fieldErrors: parsed.errors, values: values(formData) };
  const id = uuid.safeParse(formData.get("id"));
  try {
    if (id.success) await updateSource(admin, id.data, parsed.data);
    else await createSource(admin, parsed.data);
  } catch (error) {
    return { ...fail(error), values: values(formData) };
  }
  redirect(`/admin/surse?mesaj=${id.success ? "salvata" : "adaugata"}`);
}

export async function deleteSourceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Cerere invalidă." };
  try {
    await deleteSource(admin, id.data);
  } catch (error) {
    return fail(error);
  }
  redirect("/admin/surse?mesaj=stearsa");
}

export async function saveIngestionSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  const parsed = parseIngestionSettings(formData);
  if (!parsed.ok) return { error: "Formularul conține erori. Verificați câmpurile marcate.", fieldErrors: parsed.errors, values: values(formData) };
  try {
    await updateIngestionSettings(admin, parsed.data);
  } catch (error) {
    return { ...fail(error), values: values(formData) };
  }
  refresh();
  return { message: "Setările au fost salvate." };
}
