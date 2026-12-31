import { caseReviewCsv } from "@/lib/admin/case-export";
import { requireAdmin } from "@/lib/auth/session";

/** Download behind "Descarcă lista (CSV)" in Admin → Cazuri. */
export async function GET(): Promise<Response> {
  await requireAdmin();
  return new Response(await caseReviewCsv(), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="femicid-lista-verificare.csv"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
