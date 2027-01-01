"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * Link to another page of the public site. Next.js loads the page of every
 * link in view in advance, and the menu and the footer are in view everywhere:
 * that was a third of the requests of a visit, which the hosting plan counts.
 * Here a page is loaded in advance only when someone is about to open it (the
 * pointer or a finger is on the link, or it has the keyboard focus), or never
 * with `prefetch={false}`.
 */
export function SiteLink({ prefetch, ...rest }: ComponentProps<typeof Link>) {
  const [near, setNear] = useState(false);
  const approach = () => setNear(true);
  return <Link {...rest} prefetch={near ? prefetch : false} onPointerEnter={approach} onFocus={approach} />;
}
