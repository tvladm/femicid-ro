/**
 * Text helpers for Romanian news content.
 */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
// Some Romanian sites write these in their metadata ("&icirc;n" for "în"). Case matters here.
const LETTERS: Record<string, string> = {
  acirc: "â", Acirc: "Â", icirc: "î", Icirc: "Î", abreve: "ă", Abreve: "Ă", scedil: "ş", Scedil: "Ş", tcedil: "ţ", Tcedil: "Ţ",
  eacute: "é", Eacute: "É", egrave: "è", ouml: "ö", Ouml: "Ö", uuml: "ü", Uuml: "Ü", aacute: "á", oacute: "ó",
  ndash: "–", mdash: "—", hellip: "…", bdquo: "„", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", sbquo: "‚", laquo: "«", raquo: "»",
};

/** Decodes HTML entities (numeric, the named basics, and those found in Romanian text). */
export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return LETTERS[code] ?? ENTITIES[code.toLowerCase()] ?? m;
  });
}

/** Strips tags from an HTML fragment and collapses whitespace. */
export function htmlToText(html: string): string {
  return collapse(
    decodeEntities(
      html
        .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
        .replace(/<[^>]+>/g, " "),
    ),
  );
}

/** One space between words and one line break between lines. */
export function collapse(value: string): string {
  return value
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .trim();
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Lower-case, diacritics-free form for matching (ă/â→a, î→i, ș/ş→s, ț/ţ→t),
 * keeping string length aligned with the input where possible.
 */
export function foldRomanian(value: string): string {
  return value
    .toLowerCase()
    .replace(/[ăâ]/g, "a")
    .replace(/î/g, "i")
    .replace(/[șş]/g, "s")
    .replace(/[țţ]/g, "t")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Splits text into sentences (approximate; good enough for evidence quotes). */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+(?=[A-ZĂÂÎȘŞȚŢ„"«0-9])|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Whitespace- and quote-insensitive comparison key (for evidence verification). */
export function quoteKey(value: string): string {
  return foldRomanian(value)
    .replace(/[„”“"«»'’‘`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
