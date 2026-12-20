import "server-only";
import { getDataSource } from "@/lib/config/site";
import type { Dataset } from "@/types/case";
import { demoRepository } from "./demo-repository";

/**
 * Data-access abstraction. UI code depends only on this interface; the
 * demonstration implementation will be joined by a PostgreSQL/Supabase one
 * in Phase 3 without changes to components.
 */
export interface CaseRepository {
  /** Returns published cases only, plus dataset metadata. */
  getPublishedDataset(): Promise<Dataset>;
}

export function getCaseRepository(): CaseRepository {
  const source = getDataSource();
  switch (source) {
    case "demo":
      return demoRepository;
  }
}
