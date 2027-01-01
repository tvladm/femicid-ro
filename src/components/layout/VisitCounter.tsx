"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { usePathname } from "next/navigation";
import { UNCOUNTED_PAGE, countedAddress } from "@/lib/config/visits";

let counted = false;

/** Lets through only the first page of the visit. */
function firstPage(event: BeforeSendEvent): BeforeSendEvent | null {
  const url = counted ? null : countedAddress(event.url, document.referrer);
  if (!url) return null;
  counted = true;
  return { ...event, url };
}

/** Counts visits with Vercel Web Analytics: no cookies, and requests only to this site. */
export function VisitCounter() {
  if (usePathname() === UNCOUNTED_PAGE) return null;
  return <Analytics mode="production" beforeSend={firstPage} />;
}
