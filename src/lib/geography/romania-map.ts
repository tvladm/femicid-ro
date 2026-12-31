import generated from "@/data/geography/romania-map.generated.json";
import type { CountyCode } from "./counties";
import type { RegionShape } from "./map-data";

/** Generated from Natural Earth boundaries. */
export interface CountyShape extends RegionShape<CountyCode> {
  iso: string;
  /** Label anchor (pole of inaccessibility of the largest polygon). */
  label: [number, number];
  area: number;
}

export interface RomaniaMapGeometry {
  width: number;
  height: number;
  /** Country outline (exterior borders only). */
  outline: string;
  counties: CountyShape[];
}

export const ROMANIA_MAP = generated as unknown as RomaniaMapGeometry;
