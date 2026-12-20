#!/usr/bin/env node
/**
 * Builds the optimized geographical assets used by the interactive map.
 *
 * Input:
 *   data/geography/source/ne_10m_admin_1_romania.geojson
 *     Romania subset of Natural Earth 1:10m "Admin 1 – States, Provinces"
 *     (public domain). See DATA_SOURCES.md for provenance and processing.
 *
 * Outputs:
 *   public/geography/romania-counties.topo.json
 *     Quantized TopoJSON (WGS84 lon/lat) with shared county borders. Kept as the
 *     canonical optimized dataset for future consumers (statistics, exports).
 *   src/data/geography/romania-map.generated.json
 *     Pre-projected SVG path data, label anchors and bounds for each of the 42
 *     first-level units. The map component renders these strings directly, so
 *     no projection code or geographic dataset is shipped to the browser.
 *
 * Run with: npm run geo:build
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { geoPath, geoStereographic } from "d3-geo";
import { topology } from "topojson-server";
import { feature, mesh } from "topojson-client";
import polylabel from "polylabel";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = resolve(root, "data/geography/source/ne_10m_admin_1_romania.geojson");
const TOPO_OUT = resolve(root, "public/geography/romania-counties.topo.json");
const MAP_OUT = resolve(root, "src/data/geography/romania-map.generated.json");

/** Width of the generated SVG coordinate system. Height follows the geography. */
const VIEW_WIDTH = 1000;
/** Padding (in SVG units) so outer strokes are never clipped. */
const PADDING = 4;

/**
 * Manual label anchors (SVG units, relative to the generated viewBox) for units
 * where the pole of inaccessibility is not the best visual position.
 * Verified visually (Ilfov's pole of inaccessibility already sits in its
 * northern band, clear of Bucharest). Keep this list short.
 */
const LABEL_OVERRIDES = {
  // e.g. IF: { dx: 0, dy: -4 }
};

const source = JSON.parse(readFileSync(SOURCE, "utf8"));
if (source.features.length !== 42) {
  throw new Error(`Expected 42 first-level units, found ${source.features.length}`);
}

// 1. Topology with shared arcs (guarantees adjoining borders align exactly).
const topo = topology(
  {
    counties: {
      type: "FeatureCollection",
      features: source.features.map((f) => ({
        type: "Feature",
        id: f.properties.iso_3166_2.replace("RO-", ""),
        properties: { iso: f.properties.iso_3166_2 },
        geometry: f.geometry,
      })),
    },
  },
  1e5,
);

mkdirSync(dirname(TOPO_OUT), { recursive: true });
writeFileSync(TOPO_OUT, JSON.stringify(topo));

// 2. Project. An oblique stereographic projection centred on 25°E, 46°N closely
//    matches Romania's national Stereo 70 system and preserves local shapes.
const counties = feature(topo, topo.objects.counties);
const projection = geoStereographic()
  .rotate([-25, -46])
  .fitWidth(VIEW_WIDTH - PADDING * 2, counties);
const [tx, ty] = projection.translate();
projection.translate([tx + PADDING, ty]);

const path = geoPath(projection).digits(1);
const [[, y0], [, y1]] = path.bounds(counties);
// Shift vertically so the shape starts at PADDING (tight viewBox, no dead space).
projection.translate([tx + PADDING, ty - y0 + PADDING]);
const height = Math.ceil(y1 - y0 + PADDING * 2);

const round = (n) => Math.round(n * 10) / 10;

function largestPolygon(geometry) {
  const polys = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  let best = null;
  let bestArea = -Infinity;
  for (const p of polys) {
    const area = path.area({ type: "Polygon", coordinates: p });
    if (area > bestArea) {
      bestArea = area;
      best = p;
    }
  }
  return best;
}

const out = counties.features
  .map((f) => {
    const code = f.id;
    const poly = largestPolygon(f.geometry);
    const projectedRings = poly.map((ring) => ring.map((pt) => projection(pt)));
    const [lx, ly] = polylabel(projectedRings, 0.25);
    const override = LABEL_OVERRIDES[code];
    const label = override ? [lx + override.dx, ly + override.dy] : [lx, ly];
    const [[bx0, by0], [bx1, by1]] = path.bounds(f);
    return {
      code,
      iso: f.properties.iso,
      d: path(f),
      label: label.map(round),
      bounds: [bx0, by0, bx1, by1].map(round),
      area: round(path.area(f)),
    };
  })
  .sort((a, b) => a.code.localeCompare(b.code));

const outline = path(mesh(topo, topo.objects.counties, (a, b) => a === b));

mkdirSync(dirname(MAP_OUT), { recursive: true });
writeFileSync(
  MAP_OUT,
  JSON.stringify({
    generatedBy: "scripts/build-geography.mjs",
    source: "Natural Earth 1:10m Admin 1 – States, Provinces (public domain)",
    projection: "geoStereographic rotate([-25,-46]) — Stereo 70-like",
    width: VIEW_WIDTH,
    height,
    outline,
    counties: out,
  }),
);

console.log(
  `Wrote ${out.length} units. viewBox 0 0 ${VIEW_WIDTH} ${height}. ` +
    `Arcs: ${topo.arcs.length}.`,
);
