import { SiteChrome } from "@/components/layout/SiteChrome";
import { VisitCounter } from "@/components/layout/VisitCounter";
import { countsVisits } from "@/lib/config/site";

export default function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <SiteChrome>{children}</SiteChrome>
      {countsVisits() && <VisitCounter />}
    </>
  );
}
