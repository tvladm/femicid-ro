"use client";

import { ExternalLink } from "@/components/cases/ExternalLink";
import { COUNTRIES } from "@/lib/geography/countries";
import { MOLDOVA_MAP } from "@/lib/geography/moldova-map";
import type { MapCountry } from "./country";
import { MapExplorer, type MapExplorerProps } from "./MapExplorer";

const MOLDOVA: MapCountry = {
  ...COUNTRIES.md,
  title: ["Femicidul în", "Republica Moldova"],
  titleClass: "text-[clamp(2rem,10.3vw,2.75rem)] whitespace-nowrap sm:text-[3.5rem] lg:text-[3.75rem]",
  width: MOLDOVA_MAP.width,
  height: MOLDOVA_MAP.height,
  shapes: MOLDOVA_MAP.districts,
  // About 8px on a phone, 12px on a laptop: few people know the short codes, so the names are written out.
  textClass: "font-semibold text-[24px] @min-[26rem]:text-[22px]",
  textHalo: true,
  mapClass: "",
  minWidth: "18rem",
  maxHeight: "min(100svh - var(--header-height), 52rem) - 8rem",
  text: {
    map: "Harta Republicii Moldova pe raioane. Fiecare zonă poate fi selectată pentru a vedea cazurile documentate.",
    choose: "Alege o zonă",
    hint: "Selectează o zonă pe hartă sau din listă pentru a citi articolele despre fiecare caz.",
    pending: "Urmează să adunăm cazurile și de aici. Harta se va completa treptat.",
  },
  credit: (
    <>
      Hartă adaptată după{" "}
      <ExternalLink href="https://mapsvg.com/maps/moldova" className="hover:text-accent">
        MapSVG
      </ExternalLink>
      ,{" "}
      <ExternalLink href="https://creativecommons.org/licenses/by/4.0/deed.ro" className="hover:text-accent">
        CC BY 4.0
      </ExternalLink>
    </>
  ),
};

export function MoldovaExplorer(props: Omit<MapExplorerProps, "country">) {
  return <MapExplorer country={MOLDOVA} {...props} />;
}
