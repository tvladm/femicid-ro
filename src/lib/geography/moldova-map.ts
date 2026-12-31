import generated from "@/data/geography/moldova-map.generated.json";
import type { RegionShape } from "./map-data";
import type { DistrictCode } from "./moldova";

/** Generated from the map of MapSVG, checked against the boundaries published by the United Nations (DATA_SOURCES.md). */
export interface MoldovaMapGeometry {
  width: number;
  height: number;
  districts: RegionShape<DistrictCode>[];
  /** The towns named on the map. */
  towns: { name: string; at: [number, number] }[];
}

export const MOLDOVA_MAP = generated as unknown as MoldovaMapGeometry;
