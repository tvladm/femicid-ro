import { parse, type HTMLElement } from "node-html-parser";
import { parseFeedDate } from "./feeds";
import { collapse, decodeEntities, truncate } from "./text";

/**
 * Metadata and readable text from a news article page. The text is used only
 * in memory for analysis and is never stored.
 */

export interface ArticlePage {
  title: string | null;
  siteName: string | null;
  publishedAt: string | null;
  description: string | null;
  canonicalUrl: string | null;
  /** Readable article text (paragraphs), capped. Empty when not available. */
  text: string;
  /** False when the page declares that the content is not freely accessible. */
  accessibleForFree: boolean | null;
}

export const MAX_ARTICLE_TEXT = 40_000;

type JsonLd = Record<string, unknown>;

function meta(root: HTMLElement, ...keys: string[]): string | null {
  for (const key of keys) {
    const el = root.querySelector(`meta[property="${key}"]`) ?? root.querySelector(`meta[name="${key}"]`);
    const content = el?.getAttribute("content")?.trim();
    if (content) return collapse(decodeEntities(content));
  }
  return null;
}

const ARTICLE_TYPES = /^(NewsArticle|Article|ReportageNewsArticle|AnalysisNewsArticle|BackgroundNewsArticle|BlogPosting|LiveBlogPosting)$/;

function jsonLdArticles(root: HTMLElement): JsonLd[] {
  const found: JsonLd[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const obj = node as JsonLd;
    const type = obj["@type"];
    const types = Array.isArray(type) ? type : [type];
    if (types.some((t) => typeof t === "string" && ARTICLE_TYPES.test(t))) found.push(obj);
    if (obj["@graph"]) visit(obj["@graph"]);
  };
  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      visit(JSON.parse(script.rawText));
    } catch {
      // Malformed JSON-LD is common; ignore it.
    }
  }
  return found;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? collapse(decodeEntities(v)) : null);

function publisherName(ld: JsonLd): string | null {
  const p = ld.publisher;
  if (p && typeof p === "object" && !Array.isArray(p)) return str((p as JsonLd).name);
  return null;
}

function paragraphs(scope: HTMLElement): string[] {
  return scope
    .querySelectorAll("p")
    .filter((p) => !p.closest("nav, footer, aside, header, form, figure figcaption"))
    .map((p) => collapse(decodeEntities(p.textContent)))
    .filter((t) => t.length >= 40);
}

export function extractArticlePage(html: string, pageUrl: string): ArticlePage {
  const root = parse(html, { blockTextElements: { script: true, noscript: false, style: false, pre: true } });
  const ld = jsonLdArticles(root)[0] ?? null;

  const title =
    meta(root, "og:title", "twitter:title") ??
    (ld ? str(ld.headline) : null) ??
    (root.querySelector("h1") ? collapse(decodeEntities(root.querySelector("h1")!.textContent)) || null : null) ??
    (root.querySelector("title") ? collapse(decodeEntities(root.querySelector("title")!.textContent)) || null : null);

  const publishedRaw =
    meta(root, "article:published_time", "og:published_time", "date", "pubdate") ??
    (ld ? str(ld.datePublished) : null) ??
    root.querySelector("time[datetime]")?.getAttribute("datetime") ??
    null;

  let canonicalUrl: string | null = null;
  const canonical = root.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? meta(root, "og:url");
  if (canonical) {
    try {
      canonicalUrl = new URL(canonical, pageUrl).toString();
    } catch {
      canonicalUrl = null;
    }
  }

  const free = ld?.isAccessibleForFree;
  const accessibleForFree = free === false || free === "False" || free === "false" ? false : free === undefined ? null : true;

  let text = ld ? (str(ld.articleBody) ?? "") : "";
  if (!text) {
    const article = root.querySelector("article") ?? root.querySelector("main") ?? root.querySelector("body") ?? root;
    let list = paragraphs(article);
    if (list.length === 0 && article !== root) list = paragraphs(root);
    text = list.join("\n\n");
  }

  return {
    title: title ? truncate(title, 500) : null,
    siteName: meta(root, "og:site_name", "application-name") ?? (ld ? publisherName(ld) : null),
    publishedAt: publishedRaw ? parseFeedDate(publishedRaw) : null,
    description: (() => {
      const d = meta(root, "og:description", "description", "twitter:description");
      return d ? truncate(d, 600) : null;
    })(),
    canonicalUrl,
    text: text.slice(0, MAX_ARTICLE_TEXT),
    accessibleForFree,
  };
}
