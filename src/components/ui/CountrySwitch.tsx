"use client";

import { COUNTRIES, type CountryKey } from "@/lib/geography/countries";
import { SiteLink } from "./SiteLink";

interface CountrySwitchProps {
  /** What the page is; stands here while there is no other country to choose. */
  page: string;
  current: CountryKey;
  /** Every country has its own address, so it can be shared and found. */
  hrefs: Readonly<Record<CountryKey, string>>;
  /** Shows the country on the page that is already open, instead of loading its address. */
  onChange?: (country: CountryKey) => void;
}

/** "România | Republica Moldova", above the title of every page with cases, with the space between them. */
export function CountrySwitch({ page, current, hrefs, onChange }: CountrySwitchProps) {
  // The pages of a country that is not listed lead back to the others.
  const countries = Object.values(COUNTRIES).filter((c) => c.listed || c.key === current);
  if (countries.length === 1) return <p className="eyebrow mb-2.5 max-md:pt-2">{page}</p>;

  return (
    <nav aria-label="Țara" className="mb-6 md:mb-8">
      {/* On a phone it stands in the page's pink light, so its track is a little stronger there. */}
      <ul className="inline-flex max-w-full gap-0.5 rounded-full bg-tint p-[0.3125rem] max-md:bg-tint-strong md:gap-1.5">
        {countries.map(({ key, name }) => (
          <li key={key}>
            <SiteLink
              href={hrefs[key]}
              scroll={false}
              prefetch={onChange ? false : undefined}
              onNavigate={
                onChange &&
                ((e) => {
                  e.preventDefault();
                  onChange(key);
                })
              }
              aria-current={key === current ? "page" : undefined}
              className={`inline-flex h-[2.375rem] items-center justify-center rounded-full px-[clamp(0.4375rem,3.2vw,0.75rem)] text-[clamp(0.8125rem,3.7vw,0.875rem)] whitespace-nowrap transition-[background-color,box-shadow] duration-150 focus-visible:rounded-full md:h-[2.625rem] md:px-[1.3125rem] md:text-[1rem] ${
                key === current ? "bg-surface font-bold text-accent shadow-[var(--shadow-thumb)]" : "text-wine hover:bg-tint-strong"
              }`}
            >
              {name}
            </SiteLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
