import { DemoNotice } from "@/components/layout/DemoNotice";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { isDemoMode } from "@/lib/config/site";

/** Public website chrome: demonstration notice, header, main region, footer. */
export function SiteChrome({ children }: Readonly<{ children: React.ReactNode }>) {
  const demo = isDemoMode();
  return (
    <>
      {demo && <DemoNotice />}
      <div className="page-glow flex flex-1 flex-col">
        <SiteHeader />
        <div id="continut" className="flex-1">
          {children}
        </div>
        <SiteFooter demo={demo} />
      </div>
    </>
  );
}
