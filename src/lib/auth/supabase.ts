import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { ADMIN_COOKIE_OPTIONS, getSupabaseConfig } from "./config";

/**
 * Supabase client bound to the current request's admin cookies. In Server
 * Components cookies are read-only (the /admin proxy refreshes sessions); in
 * Server Actions and Route Handlers updated cookies are written back.
 */
export async function createSupabaseServerClient() {
  const config = getSupabaseConfig();
  if (!config) throw new Error("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set for the administration area.");
  const cookieStore = await cookies();
  return createServerClient(config.url, config.publishableKey, {
    cookieOptions: ADMIN_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component: cookies are read-only there. The
          // proxy (src/proxy.ts) has already refreshed the session.
        }
      },
    },
  });
}
