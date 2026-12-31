import type { ReactNode } from "react";
import type { Region, RegionCode } from "@/lib/geography/map-data";
import type { MapCountryKey } from "@/lib/map/color-scale";

type Point = readonly [x: number, y: number];

export interface MapShape {
  code: RegionCode;
  /** SVG path data. */
  d: string;
  className?: string;
  /** Text drawn inside the shape. */
  label?: { text: string; at: Point; className?: string };
}

/** A map of the homepage: what is drawn and how the page speaks about it. */
export interface MapCountry {
  /** Also ends the element ids of its page: both pages can be in the document at once. */
  key: MapCountryKey;
  /** After "în" and "din". */
  name: string;
  /** Page title, in two lines. */
  title: readonly [string, string];
  titleClass: string;
  /** Sorted by name. */
  regions: readonly Region[];
  width: number;
  height: number;
  shapes: readonly MapShape[];
  /** Towns marked with a dot, for countries whose regions have no well-known short codes. */
  towns: readonly { name: string; at: Point }[];
  /** Size of the texts on the map, in map units per width of the map. */
  textClass: string;
  /** Where the map stands in its column; centred when empty. */
  mapClass: string;
  /** CSS lengths: the map never gets narrower, nor taller than fits the first screen together with its legend. */
  minWidth: string;
  maxHeight: string;
  text: {
    /** Accessible name of the map. */
    map: string;
    /** The list of regions. */
    choose: string;
    /** Under the list. */
    hint: string;
    /** The same, before the first case is added. */
    pending: string;
  };
  /** Where the drawing comes from, when its licence asks for it. */
  credit?: ReactNode;
}
