import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE_OPTIONS, getSupabaseConfig } from "@/lib/auth/config";
import { PREVIEW_COOKIE, previewSecret, verifyPreviewToken } from "@/lib/config/preview";
import { getSiteMode, isReachableWhenPrivate, privateSiteResponse } from "@/lib/config/site-mode";

/**
 * Public paths: nothing to do unless FEMICID_SITE_MODE=private, which answers
 * every public path with the "în pregătire" page (src/lib/config/site-mode.ts),
 * except for an administrator's browser with a signed preview cookie.
 * Public responses never touch the Supabase session (no cookies).
 *
 * /admin: refreshes the Supabase session (rotating tokens and
 * writing updated cookies) before Server Components render, and marks every
 * administration response as private and uncacheable. Authorization is NOT
 * decided here: every admin page and Server Action checks it on the server
 * (src/lib/auth/session.ts).
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return adminProxy(request);
  if (getSiteMode() === "private" && !isReachableWhenPrivate(pathname)) {
    // An administrator's signed preview cookie (src/lib/config/preview.ts) opens the
    // real pages for that browser only; the response is never cached or indexed.
    if (pathname !== "/robots.txt" && (await verifyPreviewToken(request.cookies.get(PREVIEW_COOKIE)?.value, previewSecret()))) {
      const response = NextResponse.next();
      response.headers.set("Cache-Control", "private, no-store");
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
      return response;
    }
    return privateSiteResponse(pathname);
  }
  return NextResponse.next();
}

async function adminProxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const config = getSupabaseConfig();

  if (config) {
    const supabase = createServerClient(config.url, config.publishableKey, {
      cookieOptions: ADMIN_COOKIE_OPTIONS,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
          for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
        },
      },
    });
    await supabase.auth.getClaims();
  }

  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  // Everything except build assets and icons (needed by the admin area too).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png).*)"],
};
