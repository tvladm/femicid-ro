"use client";

import { useSearchParams } from "next/navigation";
import { getCountyBySlug } from "@/lib/geography/counties";

/**
 * Acknowledges filters passed from the map (e.g. /cazuri?judet=cluj&an=2026),
 * so links from county popovers land on a page that understands them. The
 * full filterable archive arrives in Phase 2 and will reuse these parameters.
 */
export function ArchiveContext() {
  const params = useSearchParams();
  const county = getCountyBySlug(params.get("judet") ?? "");
  const yearParam = params.get("an");
  const year = yearParam && /^\d{4}$/.test(yearParam) ? yearParam : null;
  if (!county && !year) return null;

  const parts = [county ? county.locative : null, year ? `anul ${year}` : null].filter(Boolean).join(", ");
  return (
    <p className="mt-6 border-l-2 border-burgundy/60 pl-4 text-[0.9375rem] leading-relaxed text-ink-2">
      Ai ajuns aici de pe hartă, pentru {parts}. Până la lansarea arhivei, cazurile acestui județ pot fi consultate direct pe
      hartă, în fereastra județului.
    </p>
  );
}
