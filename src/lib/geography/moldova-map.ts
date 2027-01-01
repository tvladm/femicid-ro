import generated from "@/data/geography/moldova-map.generated.json";
import type { RegionShape } from "./map-data";
import type { DistrictCode } from "./moldova";

/** Generated from the map of MapSVG, checked against the boundaries published by the United Nations (DATA_SOURCES.md). */
export interface DistrictShape extends RegionShape<DistrictCode> {
  /** The name, in one or two lines: centred on the point, or `outside` the district and starting there. */
  label: { lines: string[]; at: [number, number]; outside?: true };
}

export interface MoldovaMapGeometry {
  width: number;
  height: number;
  districts: DistrictShape[];
}

export const MOLDOVA_MAP = generated as unknown as MoldovaMapGeometry;
