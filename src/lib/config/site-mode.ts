/**
 * FEMICID_SITE_MODE=private closes the public site while collection and
 * review run for real (deployment stage 1, docs/DEPLOYMENT.md): every public
 * page answers with a short "în pregătire" page and no data, robots.txt
 * disallows everything, and only /admin and /api/sync work. Unset or
 * "public": the normal site. Enforced in src/proxy.ts, before any page or
 * cached payload is served.
 */

export type SiteMode = "public" | "private";

export function getSiteMode(): SiteMode {
  const raw = process.env.FEMICID_SITE_MODE?.trim();
  if (!raw || raw === "public") return "public";
  if (raw === "private") return "private";
  throw new Error(`Unsupported FEMICID_SITE_MODE "${raw}". Supported: public, private.`);
}

/** Paths that stay reachable while the site is private. */
export function isReachableWhenPrivate(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/api/sync";
}

const PAGE = `<!DOCTYPE html>
<html lang="ro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Femicid România — în pregătire</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; color: #341c26;
         background: #fefcfd radial-gradient(ellipse 50% 31.5rem at 85% 3.5rem, #ffe6f1 0%, #fff1f6 50%, rgb(255 241 246 / 0) 100%) no-repeat;
         font: 18px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 36rem; padding: 3rem 1.5rem; }
  p.mark { margin: 0 0 2rem; color: #341c26; font: 700 1.75rem/1 Georgia, "Times New Roman", serif; letter-spacing: -.04em; }
  p.mark span { color: #b71957; }
  h1 { margin: 0 0 1.25rem; font: 400 2.5rem/1.15 Georgia, "Times New Roman", serif; letter-spacing: -.02em; text-wrap: balance; }
  p { margin: 0 0 1rem; color: #66535c; }
</style>
</head>
<body>
<main>
<p class="mark">femicid<span>.ro</span></p>
<h1>Platforma este în pregătire</h1>
<p>Femicid România documentează cazurile de femicid relatate public în România. Site-ul nu este încă deschis publicului.</p>
</main>
</body>
</html>
`;

/** The response for any public path while the site is private. */
export function privateSiteResponse(pathname: string): Response {
  const headers = {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
  if (pathname === "/robots.txt") {
    return new Response("User-agent: *\nDisallow: /\n", { status: 200, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  }
  return new Response(PAGE, { status: 200, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}
