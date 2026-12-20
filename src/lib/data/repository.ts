import "server-only";
import { getDataSource } from "@/lib/config/site";
import type { Dataset } from "@/types/case";
import { databaseRepository } from "./db-repository";
import { demoRepository } from "./demo-repository";

/**
 * Data-access abstraction. UI code depends only on this interface; the
 * bundled demonstration dataset and PostgreSQL implement it identically.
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
    case "database":
    case "database-demo":
      return databaseRepository;
  }
}
