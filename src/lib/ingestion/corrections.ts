import "server-only";
import { lockCaseIn, setCountyIn, transitionCaseIn } from "@/lib/admin/cases";
import { actorLabel, OWNER_REQUEST_ACTOR } from "@/lib/auth/types";
import { withTransaction } from "@/lib/db/pool";
import type { CountyCode } from "@/lib/geography/counties";

export interface Correction {
  caseId: string;
  /** Shown in the journal. Neutral, without names: this repository is public. */
  reason: string;
  /** The county of a case that has none; without it, the case is taken off the site. */
  county?: CountyCode;
}

/**
 * Corrections of published cases made for the owner, instead of opening each
 * case in the admin area. Entries that were applied do nothing and can be
 * deleted.
 */
export const CORRECTIONS: Correction[] = [
  { caseId: "aded4be6-53b4-4e83-88a6-bc5f80591f0f", reason: "Articolul este despre legea femicidului, nu despre un caz." },
  { caseId: "facdddc2-3466-4c57-af97-70d297c846f0", reason: "Fapta este din 2024, înainte de perioada acoperită de arhivă." },
  { caseId: "c86dd7e6-aba9-4a81-a3db-25117eb80017", reason: "Fapta este din 1999, înainte de perioada acoperită de arhivă." },
  { caseId: "4b131e23-39c8-4dd9-99a7-209f1ab36dc6", reason: "Fapta este de acum aproximativ 20 de ani, înainte de perioada acoperită de arhivă." },
  { caseId: "a7935397-706e-42fe-b6ac-1d5e892ce6d7", county: "BZ", reason: "Județul nu apare în articol; este numit de presa locală." },
];

/**
 * Applies each correction once, as an administrator would: later reports are
 * added to a withdrawn case without bringing it back, and an administrator who
 * republishes it or changes its county is not overruled by the next
 * synchronization.
 */
export async function applyCorrections(requests: Correction[] = CORRECTIONS): Promise<{ withdrawn: number; counties: number }> {
  const done = { withdrawn: 0, counties: 0 };
  for (const { caseId, reason, county } of requests) {
    const changed = await withTransaction(async (db) => {
      const row = await lockCaseIn(db, caseId);
      if (row?.workflow_status !== "published" || (county && row.county_code)) return false;
      const { rowCount: applied } = await db.query("select 1 from femicid.audit_logs where case_id = $1 and action = $2 and actor_label = $3 limit 1", [
        caseId,
        county ? "case.updated" : "case.unpublished",
        actorLabel(OWNER_REQUEST_ACTOR),
      ]);
      if (applied) return false;
      if (county) await setCountyIn(db, OWNER_REQUEST_ACTOR, row, county, { reason });
      else await transitionCaseIn(db, OWNER_REQUEST_ACTOR, caseId, null, "unpublish", reason);
      return true;
    }).catch((error) => {
      // A case that cannot be changed must not stop the run that collects the news.
      console.error(error);
      return false;
    });
    if (changed) done[county ? "counties" : "withdrawn"]++;
  }
  return done;
}
