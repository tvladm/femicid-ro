import { DataNote } from "@/components/cases/DataNote";
import { RecentCases } from "@/components/cases/RecentCases";
import { MapExplorer } from "@/components/map/MapExplorer";
import { Container } from "@/components/ui/Container";
import { isDemoMode } from "@/lib/config/site";
import { getHomepageData } from "@/lib/data/homepage";

const RECENT_CASES_LIMIT = 6;

export default async function HomePage() {
  const data = await getHomepageData();
  const demo = isDemoMode();

  return (
    <main>
      <section
        aria-labelledby="harta-titlu"
        className="pt-6 sm:pt-7 [--map-chrome:280px] md:[--map-chrome:318px] [@media(min-width:768px)_and_(max-height:820px)]:pt-5 [@media(min-width:768px)_and_(max-height:820px)]:[--map-chrome:296px]"
      >
        <Container>
          <h1
            id="harta-titlu"
            className="text-center font-serif text-[2.125rem] leading-[1.1] font-normal tracking-[-0.02em] text-ink sm:text-[2.75rem] lg:text-[3rem] [@media(min-width:768px)_and_(max-height:820px)]:text-[2.5rem]"
          >
            Femicidul în România
          </h1>
          <div className="mt-3">
            <MapExplorer
              cases={data.cases}
              periodOptions={data.periodOptions}
              currentYear={data.currentYear}
              range={data.range}
              coverageGaps={data.meta.coverageGaps}
              lastUpdated={data.meta.lastUpdated}
              demo={demo}
            />
          </div>
        </Container>
      </section>

      <RecentCases cases={data.cases.slice(0, RECENT_CASES_LIMIT)} />
      <DataNote demo={demo} />
    </main>
  );
}
