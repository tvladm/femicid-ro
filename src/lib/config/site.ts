import "server-only";
import { getSiteMode } from "./site-mode";

/**
 * Server-side site configuration. Read from environment variables documented
 * in .env.example. Nothing here is secret, but it is evaluated on the server
 * so configuration mistakes fail loudly at build/render time.
 */

/**
 * - "demo": the bundled fictional dataset (src/data/demo/dataset.json).
 * - "database": real data from PostgreSQL. The database must be marked as a
 *   production dataset (femicid.dataset_settings.kind = 'production').
 * - "database-demo": PostgreSQL holding fictional data imported with
 *   `npm run db:import-demo`, for local development and end-to-end tests.
 *   The database must be marked kind = 'demo'; the site is labelled as a demo.
 */
export type DataSource = "demo" | "database" | "database-demo";

const DATA_SOURCES: readonly DataSource[] = ["demo", "database", "database-demo"];

/**
 * Which dataset the site renders.
 *
 * Production builds MUST set FEMICID_DATA_SOURCE explicitly, so fictional
 * demonstration data can never be used silently. In development and tests
 * the demo dataset is the default.
 */
export function getDataSource(): DataSource {
  const raw = process.env.FEMICID_DATA_SOURCE?.trim();
  if (!raw) {
    if (process.env.NODE_ENV !== "production") return "demo";
    throw new Error(
      "FEMICID_DATA_SOURCE is not set. Set FEMICID_DATA_SOURCE=database for real data, " +
        "or FEMICID_DATA_SOURCE=demo to build with the fictional demonstration dataset.",
    );
  }
  if (!DATA_SOURCES.includes(raw as DataSource)) {
    throw new Error(`Unsupported FEMICID_DATA_SOURCE "${raw}". Supported: ${DATA_SOURCES.join(", ")}.`);
  }
  return raw as DataSource;
}

/** Whether the site shows fictional data (and must label itself as a demonstration). */
export function isDemoMode(): boolean {
  return getDataSource() !== "database";
}

/** Whether cases are read from (and administered in) PostgreSQL. */
export function usesDatabase(): boolean {
  return getDataSource() !== "demo";
}

/** Whether visits are counted (src/lib/config/visits.ts): on the real site, once it is open to everybody. */
export function countsVisits(): boolean {
  return !isDemoMode() && getSiteMode() === "public";
}

/** Absolute production URL, e.g. https://femicid.ro. Only used when configured. */
export function getSiteUrl(): URL | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw);
  } catch {
    throw new Error(`NEXT_PUBLIC_SITE_URL is not a valid URL: "${raw}"`);
  }
}

/**
 * Search engines may index the site only when explicitly allowed AND real
 * (non-demonstration) data is served. Development, demo and staging builds
 * are always noindex.
 */
export function isIndexingAllowed(): boolean {
  return process.env.FEMICID_ALLOW_INDEXING === "true" && !isDemoMode();
}

export const SITE_NAME = "Femicid România";
export const SITE_WORDMARK = "femicid.ro";
/** Who made the site: in the footer and on /metodologie, at the owner's request. Who answers for its data is a separate setting (getOperatorName). */
export const SITE_AUTHOR = "Vlad Tutunaru";
export const SITE_DESCRIPTION =
  "Platformă independentă pentru documentarea și monitorizarea cazurilor de femicid din România.";

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/**
 * E-mail address shown on /contact beside the form, if the owner has
 * configured one (FEMICID_CONTACT_EMAIL). Never invented.
 */
export function getContactEmail(): string | null {
  const raw = process.env.FEMICID_CONTACT_EMAIL?.trim();
  if (!raw) return null;
  if (!EMAIL.test(raw)) throw new Error(`FEMICID_CONTACT_EMAIL is not a valid e-mail address: "${raw}"`);
  return raw;
}

/**
 * The person or organisation responsible for the site and its data
 * (FEMICID_OPERATOR_NAME), as the owner wants it published. Without it, the
 * privacy page says that it is a draft.
 */
export function getOperatorName(): string | null {
  return process.env.FEMICID_OPERATOR_NAME?.trim() || null;
}
