/** Administrator identity types, shared by the auth DAL and the admin data layer. */

export type AdminRole = "editor" | "admin";

export interface AdminUser {
  userId: string;
  email: string;
  displayName: string;
  role: AdminRole;
}

/** "Name <email>" snapshot stored with audit entries. */
export function actorLabel(admin: AdminUser): string {
  return `${admin.displayName} <${admin.email}>`;
}
