import { XMLParser } from "fast-xml-parser";
import { htmlToText, truncate } from "./text";

/**
 * RSS 2.0 / Atom parsing. Only links, titles, dates and the publisher's short
 * description are read.
 */

export interface FeedItem {
  url: string;
  title: string;
  publishedAt: string | null;
  summary: string | null;
}

export interface ParsedFeed {
  title: string | null;
  items: FeedItem[];
}

export class FeedParseError extends Error {}

type Node = Record<string, unknown>;

const asArray = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

function textOf(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (v && typeof v === "object") {
    const node = v as Node;
    if (typeof node["#text"] === "string" || typeof node["#text"] === "number") return String(node["#text"]);
  }
  return "";
}

/** Parses a date string into an ISO timestamp; null when unparseable. */
export function parseFeedDate(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const time = Date.parse(trimmed);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function atomLink(entry: Node): string {
  const links = asArray(entry.link as Node | Node[] | undefined);
  const alternate = links.find((l) => typeof l === "object" && (!l["@_rel"] || l["@_rel"] === "alternate")) ?? links[0];
  if (alternate && typeof alternate === "object") return String(alternate["@_href"] ?? "");
  return textOf(alternate);
}

export function parseFeed(xml: string): ParsedFeed {
  // Entity declarations are never needed in news feeds (and enable expansion attacks).
  if (/<!ENTITY/i.test(xml)) throw new FeedParseError("Fluxul conține declarații de entități, care nu sunt acceptate.");
  let doc: Node;
  try {
    doc = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "@_",
      processEntities: true,
      htmlEntities: true,
      removeNSPrefix: true,
      parseTagValue: false,
      trimValues: true,
    }).parse(xml) as Node;
  } catch {
    throw new FeedParseError("Fluxul nu este un document XML valid.");
  }

  const rss = (doc.rss as Node | undefined)?.channel as Node | undefined;
  const rdf = doc.RDF as Node | undefined;
  const atom = doc.feed as Node | undefined;

  let title: string | null = null;
  let raw: { url: string; title: string; date: string; summary: string }[] = [];
  if (rss || rdf) {
    const channel = (rss ?? (rdf?.channel as Node | undefined) ?? {}) as Node;
    title = textOf(channel.title) || null;
    const items = asArray((rss ? channel.item : rdf?.item) as Node | Node[] | undefined);
    raw = items.map((item) => ({
      url: textOf(item.link) || (textOf(item.guid) && /^https?:/.test(textOf(item.guid)) ? textOf(item.guid) : ""),
      title: textOf(item.title),
      date: textOf(item.pubDate) || textOf(item.date) || textOf(item.published),
      summary: textOf(item.description) || textOf(item.summary),
    }));
  } else if (atom) {
    title = textOf(atom.title) || null;
    raw = asArray(atom.entry as Node | Node[] | undefined).map((entry) => ({
      url: atomLink(entry),
      title: textOf(entry.title),
      date: textOf(entry.published) || textOf(entry.updated),
      summary: textOf(entry.summary) || textOf(entry.content),
    }));
  } else {
    throw new FeedParseError("Documentul nu este un flux RSS sau Atom.");
  }

  const items: FeedItem[] = [];
  for (const r of raw) {
    const url = r.url.trim();
    const itemTitle = truncate(htmlToText(r.title), 500);
    if (!/^https?:\/\//i.test(url) || !itemTitle) continue;
    const summary = htmlToText(r.summary);
    items.push({ url, title: itemTitle, publishedAt: parseFeedDate(r.date), summary: summary ? truncate(summary, 600) : null });
  }
  return { title: title ? truncate(htmlToText(title), 200) : null, items };
}
