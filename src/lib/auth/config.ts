import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * Supabase Auth configuration for the administration area.
 *
 * Only the project URL and the publishable key are used by the web
 * application; both are read on the server (no NEXT_PUBLIC_ prefix), so no
 * Supabase client code or key is shipped to browsers. The secret key is used
 * only by command-line scripts (scripts/admin.ts), never by the web app.
 */
export interface SupabaseConfig {
  url: string;
  publishableKey: string;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.SUPABASE_URL?.trim();
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

/**
 * Auth cookies are scoped to /admin: visitors of the public site never send
 * or receive them, and public pages stay cookie-free.
 */
export const ADMIN_COOKIE_OPTIONS: CookieOptionsWithName = {
  name: "femicid-admin",
  path: "/admin",
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  httpOnly: true,
};
