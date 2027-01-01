import type { Metadata } from "next";
import { MethodologyNote } from "@/components/cases/MethodologyNote";
import { RecentCases } from "@/components/cases/RecentCases";
import { RomaniaExplorer } from "@/components/map/RomaniaExplorer";
import { getHomepageData } from "@/lib/data/homepage";

/** Title and description come from the layout. */
export const metadata: Metadata = { alternates: { canonical: "/" } };

const RECENT_CASES_LIMIT = 6;

export default async function HomePage() {
  const data = await getHomepageData("ro");

  return (
    <main>
      <RomaniaExplorer
        cases={data.cases}
        periodOptions={data.periodOptions}
        initialPeriod={data.initialPeriod}
        currentYear={data.currentYear}
        range={data.range}
        coverageGaps={data.meta.coverageGaps}
      />
      <RecentCases cases={data.cases.slice(0, RECENT_CASES_LIMIT)} lastUpdated={data.meta.lastUpdated} />
      <MethodologyNote wide />
    </main>
  );
}
