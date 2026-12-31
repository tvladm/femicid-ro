import Link from "next/link";
import { SEGMENTED_TRACK, segmentClass } from "@/components/ui/Segmented";
import type { MapCountryKey } from "@/lib/map/color-scale";

const COUNTRIES: readonly { key: MapCountryKey; href: string; label: string }[] = [
  { key: "ro", href: "/", label: "România" },
  { key: "md", href: "/moldova", label: "Republica Moldova" },
];

/** Every country has its own page, so its map can be shared and found. */
export function CountrySwitch({ current }: { current: MapCountryKey }) {
  return (
    <nav aria-label="Țara de pe hartă">
      {/* On a phone it stands in the page's pink light, so its track is a little stronger there. */}
      <ul className={`${SEGMENTED_TRACK} max-md:bg-tint-strong`}>
        {COUNTRIES.map(({ key, href, label }) => (
          <li key={key}>
            <Link
              href={href}
              scroll={false}
              aria-current={key === current ? "page" : undefined}
              className={`${segmentClass(key === current)} ${key === current ? "text-accent" : ""}`}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
