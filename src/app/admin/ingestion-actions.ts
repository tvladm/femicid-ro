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
import { checkPublishedDuplicates } from "@/lib/ingestion/case-duplicates";
import { runSync } from "@/lib/ingestion/pipeline";
import {
  approveCandidate,
  associateCandidate,
  importBatch,
  importListed,
  importUrl,
  requeueAllForAi,
  rejectCandidate,
  requeueCandidate,
  setCandidateStatus,
  type ListedResult,
} from "@/lib/ingestion/review";
import { cancelBackfillJob, createBackfillJobs } from "@/lib/ingestion/backfill";
import { approveIncident, associateIncident, detachCandidate, rejectIncident } from "@/lib/ingestion/incident-review";
import { nextOpenCandidate } from "@/lib/ingestion/queries";
import { importCatalogue, setupFromSite } from "@/lib/ingestion/source-setup";
import {
  createSource,
  deleteSource,
  enableSources,
  parseIngestionSettings,
  parseSourceFields,
  SOURCE_SCOPES,
  updateIngestionSettings,
  updateSource,
  type SourceScope,
} from "@/lib/ingestion/sources";
import { CASE_NOUN, formatQuantity, SOURCE_NOUN } from "@/lib/formatting/plural";

const ARTICLE_NOUN = { one: "articol", many: "articole" };
import { isCountyCode } from "@/lib/geography/counties";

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

const incidentDecision = z.enum(["publish", "draft", "associate", "reject", "detach"]);

/**
 * Decisions on a whole incident (an article and the articles grouped with it).
 * After approving or rejecting, the editor goes straight to the next article to review.
 */
export async function incidentDecisionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("candidateId"));
  const token = z.string().min(1).max(20000).safeParse(formData.get("incidentToken"));
  const d = incidentDecision.safeParse(formData.get("decision"));
  if (!id.success || !token.success || !d.success) return { error: "Cerere invalidă." };
  let target: string;
  try {
    if (d.data === "publish" || d.data === "draft") {
      const r = await approveIncident(admin, id.data, token.data, d.data);
      if (r.published) updateTag(PUBLIC_DATA_TAG);
      if (d.data === "draft") {
        target = `/admin/cazuri/${r.caseId}?mesaj=creat`;
      } else {
        const next = await nextOpenCandidate();
        const flag = r.published ? "publicat" : "in-verificare";
        target = next ? `/admin/candidati/${next}?mesaj=${flag}&caz=${r.caseId}` : `/admin/candidati?mesaj=${flag}&caz=${r.caseId}`;
      }
    } else if (d.data === "associate") {
      const caseId = String(formData.get("caseId") ?? "").trim().toLowerCase();
      const r = await associateIncident(admin, id.data, token.data, caseId);
      if (r.publicChanged) updateTag(PUBLIC_DATA_TAG);
      const next = await nextOpenCandidate();
      target = next ? `/admin/candidati/${next}?mesaj=adaugat&caz=${r.caseId}` : `/admin/candidati?mesaj=adaugat&caz=${r.caseId}`;
    } else if (d.data === "reject") {
      const preset = String(formData.get("reasonPreset") ?? "");
      const text = String(formData.get("reason") ?? "").trim();
      await rejectIncident(admin, id.data, token.data, [preset, text].filter(Boolean).join(" ").trim());
      const next = await nextOpenCandidate();
      target = next ? `/admin/candidati/${next}?mesaj=respins` : `/admin/candidati?mesaj=respins`;
    } else {
      const member = uuid.safeParse(formData.get("memberId"));
      if (!member.success) return { error: "Cerere invalidă." };
      await detachCandidate(admin, member.data, token.data);
      refresh();
      return { message: "Articolul a fost scos din grup și va fi analizat separat." };
    }
  } catch (error) {
    return { ...fail(error), values: values(formData) };
  }
  redirect(target);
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

function listedMessage(r: ListedResult): string {
  const parts: string[] = [];
  if (r.restored) parts.push(`${formatQuantity(r.restored, CASE_NOUN)} ${r.restored === 1 ? "a fost pus" : "au fost puse"} pe site.`);
  if (r.published) parts.push(`${formatQuantity(r.published, CASE_NOUN)} ${r.published === 1 ? "era" : "erau"} deja pe site.`);
  if (r.queued) parts.push(`${formatQuantity(r.queued, ARTICLE_NOUN)} ${r.queued === 1 ? "a fost adăugat" : "au fost adăugate"} în coadă, pentru următoarea sincronizare.`);
  for (const { url, error } of r.refused) parts.push(`Nu a putut fi publicat: ${url} (${error})`);
  if (r.invalid.length) parts.push(`Adrese care nu sunt valide: ${r.invalid.slice(0, 5).map((i) => `„${i.line}”`).join(", ")}.`);
  return parts.join(" ");
}

export async function importBatchAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  try {
    const text = String(formData.get("urls") ?? "");
    const listed = formData.get("listed") === "on" ? await importListed(admin, text) : null;
    if (listed?.restored) updateTag(PUBLIC_DATA_TAG);
    refresh();
    if (listed) return { message: listedMessage(listed) };
    const result = await importBatch(admin, text);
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

export async function requeueAllForAiAction(): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  try {
    const count = await requeueAllForAi(admin);
    refresh();
    return {
      message: count
        ? `Au fost trimise la analiza AI ${formatQuantity(count, ARTICLE_NOUN)}. Vor fi analizate în următoarele rulări, după articolele noi.`
        : "Nu există articole de trimis la analiza AI.",
    };
  } catch (error) {
    return fail(error);
  }
}

export async function checkDuplicatesAction(): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  try {
    const result = await checkPublishedDuplicates(admin);
    if (result.publicChanged) updateTag(PUBLIC_DATA_TAG);
    refresh();
    return result.status === "skipped" ? { error: result.message } : { message: result.message };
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

// ---------------------------------------------------------------------------
// Automatic source setup and historical backfill (administrators)
// ---------------------------------------------------------------------------

export async function detectSourceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  const scopeRaw = String(formData.get("scope") ?? "");
  const scope = (SOURCE_SCOPES as readonly string[]).includes(scopeRaw) ? (scopeRaw as SourceScope) : null;
  const countyRaw = String(formData.get("countyCode") ?? "");
  const name = String(formData.get("name") ?? "").trim().slice(0, 200) || null;
  try {
    const result = await setupFromSite(admin, String(formData.get("siteUrl") ?? ""), { name, scope, countyCode: isCountyCode(countyRaw) ? countyRaw : null });
    refresh();
    if (result.error) return { error: `Nu a fost creată nicio sursă. ${result.error}`, values: values(formData) };
    if (!result.created) return { message: "Sursele detectate erau deja configurate." };
    const problems = result.report?.problems.length ? ` Observații: ${result.report.problems.join(" ")}` : "";
    return {
      message: `${result.created === 1 ? "A fost creată o sursă" : `Au fost create ${formatQuantity(result.created, SOURCE_NOUN)}`} pentru ${result.name} (inactive până la confirmarea condițiilor de utilizare).${problems}`,
    };
  } catch (error) {
    return { ...fail(error), values: values(formData) };
  }
}

export async function importCatalogueAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  void formData;
  try {
    const { results, remaining } = await importCatalogue(admin, "all", 45_000);
    refresh();
    const created = results.reduce((n, r) => n + r.created, 0);
    const failed = results.filter((r) => r.error);
    const parts = [`Site-uri verificate: ${results.length}. Surse create: ${created}.`];
    if (failed.length) parts.push(`Fără surse utilizabile: ${failed.map((f) => f.name).join(", ")}.`);
    if (remaining) parts.push(`Site-uri rămase: ${remaining}. Apăsați din nou pentru a continua.`);
    return { message: parts.join(" ") };
  } catch (error) {
    return fail(error);
  }
}

export async function enableSourcesAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  if (formData.get("termsChecked") !== "on") {
    return { error: "Confirmați că ați verificat condițiile de utilizare ale publicațiilor." };
  }
  try {
    const n = await enableSources(admin, formData.get("scope") === "national" ? "national" : "all");
    refresh();
    return { message: `${n === 1 ? "A fost activată o sursă" : `Au fost activate ${formatQuantity(n, SOURCE_NOUN)}`}. Vor fi verificate la următoarea sincronizare.` };
  } catch (error) {
    return fail(error);
  }
}

export async function createBackfillAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  const maxSteps = Number(String(formData.get("maxSteps") ?? "").trim());
  try {
    const result = await createBackfillJobs(
      admin,
      {
        sourceIds: "all",
        fromDate: String(formData.get("fromDate") ?? ""),
        toDate: String(formData.get("toDate") ?? ""),
        maxSteps,
        repeat: formData.get("repeat") === "on",
      },
      todayInBucharest(),
    );
    refresh();
    const skipped = result.skipped ? ` Surse cu o căutare deja în desfășurare: ${result.skipped}.` : "";
    const done = result.done ? ` Surse a căror arhivă a fost deja parcursă integral: ${result.done}.` : "";
    if (result.created === 0) return { message: `Nu a fost pornită nicio căutare nouă.${skipped}${done}` };
    return {
      message: `${result.created === 1 ? "A fost pornită o căutare" : `Au fost pornite ${formatQuantity(result.created, { one: "căutare", many: "căutări" })}`} în arhivă. Ele avansează la fiecare sincronizare.${skipped}${done}`,
    };
  } catch (error) {
    return { ...fail(error), values: values(formData) };
  }
}

export async function cancelBackfillAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Cerere invalidă." };
  try {
    await cancelBackfillJob(admin, id.data);
  } catch (error) {
    return fail(error);
  }
  refresh();
  return { message: "Căutarea a fost oprită." };
}
