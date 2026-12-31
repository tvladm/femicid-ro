/** Administrator identity types, shared by the auth DAL and the admin data layer. */

export type AdminRole = "editor" | "admin";

export interface AdminUser {
  userId: string;
  email: string;
  displayName: string;
  role: AdminRole;
}

/**
 * Who performs a mutation: an administrator, or the automatic analysis acting
 * on the owner's standing instruction (no account, so no user id).
 */
export interface Actor {
  userId: string | null;
  email: string;
  displayName: string;
  role: AdminRole;
}

/** The AI analysis, which publishes and rejects on its own (owner's choice, 23 December 2026). */
export const AI_ACTOR: Actor = { userId: null, email: "", displayName: "Analiza AI (automat)", role: "editor" };

/** Corrections the owner asked for outside the admin area (`src/lib/ingestion/corrections.ts`): an administrator's decision, not the AI's. */
export const OWNER_REQUEST_ACTOR: Actor = { userId: null, email: "", displayName: "Site-ul (la cererea administratorului)", role: "admin" };

/** "Name <email>" snapshot stored with audit entries. */
export function actorLabel(admin: Actor): string {
  return admin.email ? `${admin.displayName} <${admin.email}>` : admin.displayName;
}
