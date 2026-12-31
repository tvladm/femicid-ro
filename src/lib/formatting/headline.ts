export interface Headline {
  title: string;
  publicationName: string | null;
  url: string;
}

/** Letters and digits without diacritics: "Știrile ProTV" → "stirileprotv". */
const plain = (value: string) => value.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * A headline as it is shown: without the publication's own name, which some
 * newspapers put at its end for search engines ("… - Știrile ProTV"). The
 * publication is shown beside it anyway. Nothing else is removed, and the
 * stored title stays as the newspaper wrote it.
 */
export function headlineOf({ title, publicationName, url }: Headline): string {
  // Split at the last separator between spaces: a name can contain a hyphen.
  const parts = /^(.*\S)\s+[-–—|•·]\s+(.+)$/.exec(title.trim());
  if (!parts) return title;
  const host = /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(url)?.[1] ?? "";
  const names = [publicationName ?? "", host, host.replace(/\.[a-z]+$/i, "")].map(plain);
  const last = plain(parts[2]);
  return last && names.includes(last) ? parts[1] : title;
}
