import type { Metadata } from "next";
import { MethodologyNote } from "@/components/cases/MethodologyNote";
import { MoldovaExplorer } from "@/components/map/MoldovaExplorer";
import { getHomepageData } from "@/lib/data/homepage";
import type { PublicCase } from "@/lib/data/public-case";

export const metadata: Metadata = {
  title: "Harta cazurilor de femicid din Republica Moldova",
  description: "Harta pe raioane a cazurilor de femicid documentate în Republica Moldova.",
};

/** The archive cannot hold cases from the Republic of Moldova yet (TASKS.md); the page says so. */
const CASES: PublicCase[] = [];

export default async function MoldovaPage() {
  const { periodOptions, initialPeriod, currentYear } = await getHomepageData();

  return (
    <main>
      <MoldovaExplorer
        cases={CASES}
        periodOptions={periodOptions}
        initialPeriod={initialPeriod}
        currentYear={currentYear}
        range={null}
        coverageGaps={[]}
      />
      <div className="pt-16 sm:pt-20">
        <MethodologyNote wide />
      </div>
    </main>
  );
}
