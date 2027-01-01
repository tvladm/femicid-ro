"use server";

import { redirect } from "next/navigation";
import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import {
  addArticle,
  AdminError,
  createCase,
  deleteDraft,
  mergeCase,
  removeArticle,
  setPrimaryArticle,
  transitionCase,
  unmergeCase,
  updateArticle,
  updateCase,
  type MutationResult,
} from "@/lib/admin/cases";
import { deleteMessage, setMessageSolved } from "@/lib/admin/messages";
import { updateAdministrator, updateDatasetSettings } from "@/lib/admin/settings";
import { parseArticleFields, parseCaseFields, partialDateError, type FieldErrors } from "@/lib/admin/validation";
import { TRANSITIONS, type WorkflowAction } from "@/lib/admin/workflow";
import { requireAdmin } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/config/site";
import { PUBLIC_DATA_TAG } from "@/lib/data/published";
import { todayInBucharest } from "@/lib/formatting/dates";
import { COUNTY_CODES } from "@/lib/geography/counties";
import { fillSeparatedCounties } from "@/lib/ingestion/case-county";

/**
 * Server Actions of the administration area. Each one re-authorizes the
 * administrator (never trusting the page that rendered the form), validates
 * its input on the server, and runs one audited transaction.
 */

export interface ActionState {
  error?: string;
  fieldErrors?: FieldErrors;
  message?: string;
  /** Case that already uses a submitted article URL. */
  conflictCaseId?: string;
  /**
   * Submitted values, returned with errors so the form shows what was typed
   * (React resets uncontrolled forms to their defaults after an action).
   */
  values?: Record<string, string | string[]>;
}

function formValues(formData: FormData): Record<string, string | string[]> {
  const values: Record<string, string | string[]> = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$") || typeof value !== "string") continue;
    const existing = values[key];
    if (existing === undefined) values[key] = value;
    else values[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
  }
  return values;
}

const uuid = z.string().uuid();
const version = z.coerce.number().int().positive();

function fail(error: unknown): ActionState {
  if (error instanceof AdminError) {
    return {
      error: error.message,
      fieldErrors: error.field ? { [error.field]: error.message } : undefined,
      conflictCaseId: error.caseId,
    };
  }
  console.error("Admin action failed", error);
  return { error: "Operația nu a putut fi efectuată. Nicio modificare nu a fost salvată. Încercați din nou." };
}

function after(result: MutationResult) {
  // Public pages read cached data tagged PUBLIC_DATA_TAG; refresh them only
  // when something visible changed. The admin page itself always re-renders.
  if (result.publicChanged) updateTag(PUBLIC_DATA_TAG);
  else refresh();
}

function prefixErrors(errors: FieldErrors, prefix: string): FieldErrors {
  return Object.fromEntries(Object.entries(errors).map(([k, v]) => [`${prefix}${k}`, v]));
}

export async function createCaseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const today = todayInBucharest();
  const fields = parseCaseFields(formData, today);
  const article = parseArticleFields(formData, { today, allowDemo: isDemoMode(), prefix: "article." });
  if (!fields.ok || !article.ok) {
    return {
      error: "Formularul conține erori. Verificați câmpurile marcate.",
      fieldErrors: { ...(fields.ok ? {} : fields.errors), ...(article.ok ? {} : article.errors) },
      values: formValues(formData),
    };
  }
  let caseId: string;
  try {
    ({ caseId } = await createCase(admin, fields.data, article.data));
  } catch (error) {
    const state = fail(error);
    if (error instanceof AdminError && error.field) state.fieldErrors = prefixErrors(state.fieldErrors ?? {}, "article.");
    return { ...state, values: formValues(formData) };
  }
  redirect(`/admin/cazuri/${caseId}?mesaj=creat`);
}

export async function updateCaseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const v = version.safeParse(formData.get("version"));
  if (!id.success || !v.success) return { error: "Cerere invalidă." };
  const fields = parseCaseFields(formData, todayInBucharest());
  if (!fields.ok) return { error: "Formularul conține erori. Verificați câmpurile marcate.", fieldErrors: fields.errors, values: formValues(formData) };
  try {
    after(await updateCase(admin, id.data, v.data, fields.data));
    return { message: "Modificările au fost salvate." };
  } catch (error) {
    return { ...fail(error), values: formValues(formData) };
  }
}

const reasonSchema = z.string().trim().max(1000).transform((v) => (v === "" ? null : v));

export async function transitionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const v = version.safeParse(formData.get("version"));
  const action = z.enum(Object.keys(TRANSITIONS) as [WorkflowAction, ...WorkflowAction[]]).safeParse(formData.get("action"));
  const reason = reasonSchema.safeParse(formData.get("reason") ?? "");
  if (!id.success || !v.success || !action.success || !reason.success) return { error: "Cerere invalidă." };
  try {
    after(await transitionCase(admin, id.data, v.data, action.data, reason.data));
    return {
      message: {
        submit: "Cazul a fost trimis la verificare.",
        publish: "Cazul a fost publicat. Harta, arhiva și statisticile au fost actualizate.",
        return_to_draft: "Cazul a fost întors la ciornă.",
        unpublish: "Cazul a fost retras de pe site.",
        republish: "Cazul a fost republicat.",
      }[action.data],
    };
  } catch (error) {
    return fail(error);
  }
}

export async function addArticleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Cerere invalidă." };
  const article = parseArticleFields(formData, { today: todayInBucharest(), allowDemo: isDemoMode() });
  if (!article.ok) return { error: "Verificați câmpurile marcate.", fieldErrors: article.errors, values: formValues(formData) };
  try {
    after(await addArticle(admin, id.data, article.data, formData.get("makePrimary") === "on"));
    return { message: "Sursa a fost adăugată." };
  } catch (error) {
    return { ...fail(error), values: formValues(formData) };
  }
}

export async function updateArticleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const articleId = uuid.safeParse(formData.get("articleId"));
  if (!id.success || !articleId.success) return { error: "Cerere invalidă." };
  const article = parseArticleFields(formData, { today: todayInBucharest(), allowDemo: isDemoMode() });
  if (!article.ok) return { error: "Verificați câmpurile marcate.", fieldErrors: article.errors, values: formValues(formData) };
  try {
    after(await updateArticle(admin, id.data, articleId.data, article.data));
    return { message: "Sursa a fost actualizată." };
  } catch (error) {
    return { ...fail(error), values: formValues(formData) };
  }
}

export async function articleCommandAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const articleId = uuid.safeParse(formData.get("articleId"));
  const command = z.enum(["remove", "primary"]).safeParse(formData.get("command"));
  if (!id.success || !articleId.success || !command.success) return { error: "Cerere invalidă." };
  try {
    if (command.data === "remove") {
      after(await removeArticle(admin, id.data, articleId.data));
      return { message: "Sursa a fost eliminată." };
    }
    after(await setPrimaryArticle(admin, id.data, articleId.data));
    return { message: "Sursa principală a fost schimbată." };
  } catch (error) {
    return fail(error);
  }
}

export async function mergeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const v = version.safeParse(formData.get("version"));
  if (!id.success || !v.success) return { error: "Cerere invalidă." };
  const target = uuid.safeParse(String(formData.get("targetId") ?? "").trim().toLowerCase());
  if (!target.success) {
    return { error: "Introduceți identificatorul cazului țintă.", fieldErrors: { targetId: "Identificator invalid (format UUID)." } };
  }
  if (formData.get("confirm") !== "on") return { error: "Confirmați unirea cazurilor.", fieldErrors: { confirm: "Bifați pentru a confirma." } };
  let result: MutationResult;
  try {
    result = await mergeCase(admin, id.data, v.data, target.data);
  } catch (error) {
    return fail(error);
  }
  if (result.publicChanged) updateTag(PUBLIC_DATA_TAG);
  redirect(`/admin/cazuri/${result.caseId}?mesaj=unit`);
}

export async function unmergeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const v = version.safeParse(formData.get("version"));
  if (!id.success || !v.success) return { error: "Cerere invalidă." };
  let result: MutationResult;
  try {
    result = await unmergeCase(admin, id.data, v.data);
    await fillSeparatedCounties();
  } catch (error) {
    return fail(error);
  }
  if (result.publicChanged) updateTag(PUBLIC_DATA_TAG);
  redirect(`/admin/cazuri/${result.caseId}?mesaj=separat`);
}

export async function deleteDraftAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const v = version.safeParse(formData.get("version"));
  if (!id.success || !v.success) return { error: "Cerere invalidă." };
  if (formData.get("confirm") !== "on") return { error: "Confirmați ștergerea.", fieldErrors: { confirm: "Bifați pentru a confirma." } };
  try {
    await deleteDraft(admin, id.data, v.data);
  } catch (error) {
    return fail(error);
  }
  redirect("/admin/cazuri?mesaj=sters");
}

export async function updateSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  const today = todayInBucharest();
  const coverageStart = String(formData.get("coverageStart") ?? "").trim();
  const dateError = partialDateError(coverageStart, "day", today);
  if (dateError) return { error: "Verificați data.", fieldErrors: { coverageStart: dateError.replace("incidentului", "") } };

  const gaps: { year: number; countyCode: string }[] = [];
  for (const line of String(formData.get("coverageGaps") ?? "").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = /^(\d{4})\s*:\s*([A-Za-z,\s]+)$/.exec(trimmed);
    if (!match) return { error: "Verificați lista.", fieldErrors: { coverageGaps: `Rând invalid: „${trimmed}”. Format: 2024: MH, SJ` } };
    for (const code of match[2].split(",").map((c) => c.trim().toUpperCase()).filter(Boolean)) {
      if (!(COUNTY_CODES as readonly string[]).includes(code)) {
        return { error: "Verificați lista.", fieldErrors: { coverageGaps: `Cod de județ necunoscut: ${code}` } };
      }
      gaps.push({ year: Number(match[1]), countyCode: code });
    }
  }
  try {
    await updateDatasetSettings(admin, coverageStart, gaps);
  } catch (error) {
    return fail(error);
  }
  updateTag(PUBLIC_DATA_TAG);
  return { message: "Setările au fost salvate. Paginile publice au fost actualizate." };
}

export async function updateAdministratorAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin("admin");
  const userId = uuid.safeParse(formData.get("userId"));
  const command = z.enum(["make_admin", "make_editor", "deactivate", "reactivate"]).safeParse(formData.get("command"));
  if (!userId.success || !command.success) return { error: "Cerere invalidă." };
  const change = {
    make_admin: { role: "admin" as const },
    make_editor: { role: "editor" as const },
    deactivate: { active: false },
    reactivate: { active: true },
  }[command.data];
  try {
    await updateAdministrator(admin, userId.data, change);
  } catch (error) {
    return fail(error);
  }
  refresh();
  return { message: "Contul a fost actualizat." };
}

/** "Rezolvat", "Mută la cele noi" and "Șterge" under a message (/admin/mesaje). */
export async function messageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const action = z.enum(["solve", "reopen", "delete"]).safeParse(formData.get("action"));
  if (!id.success || !action.success) return { error: "Cerere invalidă." };
  try {
    if (action.data === "delete") await deleteMessage(admin, id.data);
    else await setMessageSolved(admin, id.data, action.data === "solve");
    refresh();
    return {};
  } catch (error) {
    return fail(error);
  }
}
