import type { ReactNode } from "react";
import type { Country, RegionCode } from "@/lib/geography/countries";

type Point = readonly [x: number, y: number];

export interface MapShape {
  code: RegionCode;
  /** SVG path data. */
  d: string;
  className?: string;
  label?: {
    /** One entry per line of text. */
    lines: readonly string[];
    /** Middle of the text; where it starts when it stands `outside` the shape. */
    at: Point;
    outside?: boolean;
    className?: string;
  };
}

/**
 * A map of the homepage: what is drawn and how the page speaks about it. The
 * country's key also ends the element ids of its page: both pages can be in
 * the document at once.
 */
export interface MapCountry extends Country {
  /** Page title, in two lines. */
  title: readonly [string, string];
  titleClass: string;
  width: number;
  height: number;
  shapes: readonly MapShape[];
  /** Weight of the labels and, for each width of the map, their size in map units. */
  textClass: string;
  /** Labels wider than their region keep its colour around them. */
  textHalo?: boolean;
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
