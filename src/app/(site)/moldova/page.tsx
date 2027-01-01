import type { Metadata } from "next";
import { MethodologyNote } from "@/components/cases/MethodologyNote";
import { MoldovaExplorer } from "@/components/map/MoldovaExplorer";
import { pageMetadata } from "@/lib/config/page-metadata";
import { getHomepageData } from "@/lib/data/homepage";
import { COUNTRIES } from "@/lib/geography/countries";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Harta cazurilor de femicid din Republica Moldova",
    description: "Harta pe raioane a cazurilor de femicid documentate în Republica Moldova.",
    canonical: "/moldova",
  }),
  ...(COUNTRIES.md.listed ? {} : { robots: { index: false, follow: false } }),
};

export default async function MoldovaPage() {
  const data = await getHomepageData("md");

  return (
    <main>
      <MoldovaExplorer
        cases={data.cases}
        periodOptions={data.periodOptions}
        initialPeriod={data.initialPeriod}
        currentYear={data.currentYear}
        range={data.range}
        coverageGaps={data.meta.coverageGaps}
      />
      <div className="pt-16 sm:pt-20">
        <MethodologyNote wide />
      </div>
    </main>
  );
}
