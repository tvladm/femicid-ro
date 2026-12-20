import "server-only";
import { getDataSource } from "@/lib/config/site";
import { getPool } from "@/lib/db/pool";
import type { Dataset } from "@/types/case";
import {
  lastUpdatedFrom,
  rowsToCases,
  rowsToCoverageGaps,
  type CoverageGapRow,
  type PublicArticleRow,
  type PublicCaseRow,
  type PublicVictimRow,
} from "./db-mapping";
import type { CaseRepository } from "./repository";

interface SettingsRow {
  kind: "demo" | "production";
  coverage_start: string | null;
  public_data_changed_at: Date | null;
}

/**
 * Published cases from PostgreSQL. Reads only the femicid.public_* views, so
 * unpublished cases and private moderation fields cannot leak into pages.
 */
export const databaseRepository: CaseRepository = {
  async getPublishedDataset(): Promise<Dataset> {
    const pool = getPool();
    const settings = await pool.query<SettingsRow>(
      "select kind, coverage_start, public_data_changed_at from femicid.dataset_settings",
    );
    const row = settings.rows[0];
    if (!row) throw new Error("femicid.dataset_settings is empty: run the database migrations.");

    // The configured source and the database must agree on whether the data
    // is fictional, so demonstration data is never shown as real.
    const expectedKind = getDataSource() === "database" ? "production" : "demo";
    if (row.kind !== expectedKind) {
      throw new Error(
        `The database holds a "${row.kind}" dataset but FEMICID_DATA_SOURCE=${getDataSource()} expects "${expectedKind}".`,
      );
    }
    if (!row.coverage_start) {
      throw new Error(
        "The monitoring start date is not set. An administrator must set it under /admin/setari before the public site can be built.",
      );
    }

    const [cases, victims, articles, gaps] = await Promise.all([
      pool.query<PublicCaseRow>(
        `select id, incident_date, incident_date_precision, county_code, locality, area_type,
                victim_count, perpetrator_relationship, previous_violence_reported,
                protection_order_issued, previous_threats_documented, display_title, primary_article_id
           from femicid.public_cases`,
      ),
      pool.query<PublicVictimRow>("select case_id, position, age from femicid.public_victims"),
      pool.query<PublicArticleRow>(
        "select case_id, article_id, url, title, publication_name, published_on from femicid.public_case_articles",
      ),
      pool.query<CoverageGapRow>("select year, county_code from femicid.coverage_gaps"),
    ]);

    return {
      meta: {
        kind: row.kind,
        lastUpdated: lastUpdatedFrom(row.public_data_changed_at),
        coverageStart: row.coverage_start,
        coverageGaps: rowsToCoverageGaps(gaps.rows),
      },
      cases: rowsToCases(cases.rows, victims.rows, articles.rows),
    };
  },
};
