import "server-only";
import { transitionCaseIn } from "@/lib/admin/cases";
import { actorLabel, OWNER_REQUEST_ACTOR } from "@/lib/auth/types";
import { getPool, withTransaction } from "@/lib/db/pool";

export interface Withdrawal {
  caseId: string;
  /** Shown in the journal. Neutral, without names: this repository is public. */
  reason: string;
}

/**
 * Published cases the owner asked to have taken off the site for them, instead
 * of opening each one in the admin area. Entries that were applied do nothing
 * and can be deleted.
 */
export const WITHDRAWALS: Withdrawal[] = [
  { caseId: "aded4be6-53b4-4e83-88a6-bc5f80591f0f", reason: "Articolul este despre legea femicidului, nu despre un caz." },
  { caseId: "facdddc2-3466-4c57-af97-70d297c846f0", reason: "Fapta este din 2024, înainte de perioada acoperită de arhivă." },
  { caseId: "c86dd7e6-aba9-4a81-a3db-25117eb80017", reason: "Fapta este din 1999, înainte de perioada acoperită de arhivă." },
  { caseId: "4b131e23-39c8-4dd9-99a7-209f1ab36dc6", reason: "Fapta este de acum aproximativ 20 de ani, înainte de perioada acoperită de arhivă." },
];

/**
 * Withdraws each listed case once, as an administrator would: later reports are
 * added to it without bringing it back, and an administrator who republishes it
 * is not overruled by the next synchronization. Returns how many were withdrawn.
 */
export async function applyWithdrawals(requests: Withdrawal[] = WITHDRAWALS): Promise<number> {
  const { rows } = await getPool().query<{ id: string }>(
    `select c.id from femicid.cases c
      where c.id = any($1::uuid[]) and c.workflow_status = 'published'
        and not exists (select 1 from femicid.audit_logs l where l.case_id = c.id and l.action = 'case.unpublished' and l.actor_label = $2)`,
    [requests.map((r) => r.caseId), actorLabel(OWNER_REQUEST_ACTOR)],
  );
  let withdrawn = 0;
  for (const { id } of rows) {
    const { reason } = requests.find((r) => r.caseId === id)!;
    // A case that cannot be changed must not stop the run that collects the news.
    const done = await withTransaction((db) => transitionCaseIn(db, OWNER_REQUEST_ACTOR, id, null, "unpublish", reason)).catch((error) => {
      console.error(error);
      return null;
    });
    if (done) withdrawn++;
  }
  return withdrawn;
}
