/**
 * Validation and normalization of source-article URLs entered by
 * administrators. Nothing is fetched in Phase 3; these rules make sure a
 * stored link is a plain public web address that is safe to render.
 */

export const DEMO_ARTICLE_PREFIX = "/demonstrativ/articol/";

/** Query parameters that only track the click and never identify the article. */
const TRACKING_PARAMS = /^(utm_[a-z_]+|fbclid|gclid|dclid|gbraid|wbraid|mc_cid|mc_eid|igshid|yclid|_ga|ref_src)$/i;

export type UrlResult = { ok: true; url: string } | { ok: false; error: string };

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true;
  // IP literals (v4 or v6) are never news sites.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) return true;
  // A public host needs a dot and a plausible TLD.
  return !/^[a-z0-9.-]+\.[a-z]{2,63}$/i.test(host) && !/^xn--/i.test(host.split(".").pop() ?? "");
}

/**
 * Returns the canonical form of an article URL, or a Romanian error message.
 * - http(s) only; no credentials, IP addresses, local or internal hosts;
 * - lower-case host, no default port, no fragment, no tracking parameters.
 * Fictional demonstration paths are accepted only when `allowDemo` is set.
 */
export function normalizeArticleUrl(raw: string, { allowDemo = false }: { allowDemo?: boolean } = {}): UrlResult {
  const value = raw.trim();
  if (!value) return { ok: false, error: "Introduceți adresa articolului." };
  if (value.length > 2048) return { ok: false, error: "Adresa este prea lungă." };

  if (value.startsWith("/")) {
    if (allowDemo && /^\/demonstrativ\/articol\/[a-z0-9-]+$/.test(value)) return { ok: true, url: value };
    return { ok: false, error: "Introduceți adresa completă a articolului, începând cu https://." };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, error: "Adresa nu este validă. Copiați-o direct din bara browserului." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, error: "Sunt acceptate doar adrese web (https:// sau http://)." };
  }
  if (url.username || url.password) return { ok: false, error: "Adresa nu poate conține nume de utilizator sau parolă." };
  if (isPrivateHost(url.hostname)) return { ok: false, error: "Adresa trebuie să indice un site public." };

  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
  }
  url.hostname = url.hostname.toLowerCase();
  return { ok: true, url: url.toString() };
}
