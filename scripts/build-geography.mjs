#!/usr/bin/env node
/**
 * Builds the optimized geographical assets used by the interactive maps.
 *
 * Inputs (see DATA_SOURCES.md for provenance and processing):
 *   data/geography/source/ne_10m_admin_1_romania.geojson
 *     Romania subset of Natural Earth 1:10m "Admin 1 – States, Provinces"
 *     (public domain).
 *   data/geography/source/svg-maps-moldova-2.0.0.svg
 *     Map of the Republic of Moldova by MapSVG (CC BY 4.0).
 *
 * Outputs:
 *   public/geography/romania-counties.topo.json
 *     Quantized TopoJSON (WGS84 lon/lat) with shared county borders. Kept as the
 *     canonical optimized dataset for future consumers (statistics, exports).
 *   src/data/geography/romania-map.generated.json
 *     Pre-projected SVG path data, label anchors and bounds for each of the 42
 *     first-level units. The map component renders these strings directly, so
 *     no projection code or geographic dataset is shipped to the browser.
 *   src/data/geography/moldova-map.generated.json
 *     The same for the Republic of Moldova, with the names written on its map.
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
import { DISTRICTS_BY_NAME } from "../src/lib/geography/moldova.ts";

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
  `Romania: ${out.length} units. viewBox 0 0 ${VIEW_WIDTH} ${height}. ` +
    `Arcs: ${topo.arcs.length}.`,
);

// ---------------------------------------------------------------------------
// Republic of Moldova. Natural Earth is too coarse here: it draws Chișinău at a
// third of its area and names several units wrongly.
// ---------------------------------------------------------------------------

const MD_SOURCE = resolve(root, "data/geography/source/svg-maps-moldova-2.0.0.svg");
const MD_OUT = resolve(root, "src/data/geography/moldova-map.generated.json");

/** Ids of the source drawing → ISO 3166-2:MD. */
const MD_CODES = {
  an: "AN", bl: "BA", be: "BD", br: "BR", bs: "BS", ca: "CA", cl: "CL", cm: "CM", cr: "CR", cs: "CS",
  ct: "CT", c: "CU", dn: "DO", dr: "DR", db: "DU", ed: "ED", fl: "FA", fr: "FL", utag: "GA", gl: "GL",
  hn: "HI", il: "IA", lv: "LE", ns: "NI", oc: "OC", or: "OR", rz: "RE", rs: "RI", sd: "SD", sg: "SI",
  utsn: "SN", sr: "SO", st: "ST", sv: "SV", ta: "TA", tl: "TE", un: "UN",
};

/** Names written on two lines. */
const MD_TWO_LINES = ["MD-AN", "MD-SV"];

/**
 * Where a name stands when the computed place is not the best one (map units).
 * `outside`: next to a district too narrow for its name, which starts there.
 */
const MD_LABEL_PLACES = {
  "MD-AN": { at: [712, 650] },
  "MD-BS": { at: [680, 924], outside: true },
  "MD-FL": { at: [485, 252] },
  "MD-NI": { at: [418, 600] },
  "MD-SD": { at: [574, 296] },
  "MD-SN": { at: [750, 330], outside: true },
  "MD-ST": { at: [533, 580] },
};

/**
 * Drawing units → kilometres in an oblique stereographic projection centred on
 * 28.5°E, 47°N. Fitted to the centroids of the same 37 units in the boundaries
 * published by the United Nations: median difference 1.1 km, largest 2.8 km.
 */
const toKm = ([x, y]) => [0.43193 * x + 0.00059 * y - 138.17486, 0.001 * x + 0.43894 * y - 169.15896];

/** Points of each ring. The drawing uses only relative moves and lines. */
function ringsOf(d) {
  const rings = [];
  let at = [0, 0];
  for (const part of d.trim().split(/z\s*/).filter(Boolean)) {
    if (!/^m [-\d.,\s]+$/.test(part)) throw new Error(`Unexpected path data: ${part.slice(0, 40)}`);
    const ring = part.slice(2).trim().split(/\s+/).map((pair) => {
      const [dx, dy] = pair.split(",").map(Number);
      return (at = [at[0] + dx, at[1] + dy]);
    });
    rings.push(ring);
    at = ring[0];
  }
  return rings;
}

const mdUnits = [...readFileSync(MD_SOURCE, "utf8").matchAll(/<path\s([^>]*)>/g)].map(([, attributes]) => {
  const id = /\sid="md-(\w+)"/.exec(` ${attributes}`)?.[1];
  if (!MD_CODES[id]) throw new Error(`Unknown unit: ${id}`);
  return { code: `MD-${MD_CODES[id]}`, rings: ringsOf(/\bd="([^"]+)"/.exec(attributes)[1]).map((ring) => ring.map(toKm)) };
});
if (new Set(mdUnits.map((u) => u.code)).size !== 37) throw new Error(`Expected 37 units, found ${mdUnits.length}`);

const boundsOf = (points) => {
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const [kx0, ky0, kx1, ky1] = boundsOf(mdUnits.flatMap((u) => u.rings.flat()));
const mdScale = (VIEW_WIDTH - PADDING * 2) / (kx1 - kx0);
const toView = ([x, y]) => [round((x - kx0) * mdScale + PADDING), round((y - ky0) * mdScale + PADDING)];

const ringArea = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring.at(i - 1)[1] - ring.at(i - 1)[0] * y, 0)) / 2;

/**
 * The lines of a district's name and their middle: the point farthest from the
 * borders once the shape is squeezed as much as the name is wider than tall.
 */
function mdLabel(code, rings) {
  const { name } = DISTRICTS_BY_NAME.find((d) => d.code === code);
  const lines = MD_TWO_LINES.includes(code) ? name.split(" ") : [name];
  if (MD_LABEL_PLACES[code]) return { lines, ...MD_LABEL_PLACES[code] };
  // In ems: a letter is about 0.56 wide, a line 0.75 tall and 1.05 from the next.
  const squeeze = (Math.max(...lines.map((line) => line.length)) * 0.56) / (0.75 + (lines.length - 1) * 1.05);
  const outer = rings.toSorted((a, b) => ringArea(b) - ringArea(a))[0];
  const [x, y] = polylabel([[...outer, outer[0]].map(([px, py]) => [px / squeeze, py])], 0.5);
  return { lines, at: [Math.round(x * squeeze), Math.round(y)] };
}

const districts = mdUnits
  .map(({ code, rings }) => {
    const drawn = rings.map((ring) => ring.map(toView).filter((p, i, all) => i === 0 || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]));
    return {
      code,
      d: drawn.map((ring) => `M${ring.map((p) => p.join(",")).join("L")}Z`).join(""),
      bounds: boundsOf(drawn.flat()),
      label: mdLabel(code, drawn),
    };
  })
  .sort((a, b) => a.code.localeCompare(b.code));
const mdHeight = Math.ceil((ky1 - ky0) * mdScale + PADDING * 2);

writeFileSync(
  MD_OUT,
  JSON.stringify({
    generatedBy: "scripts/build-geography.mjs",
    source: "MapSVG, https://mapsvg.com/maps/moldova (CC BY 4.0), as published in @svg-maps/moldova 2.0.0; adapted",
    projection: "geoStereographic rotate([-28.5,-47])",
    width: VIEW_WIDTH,
    height: mdHeight,
    districts,
  }),
);

console.log(`Republic of Moldova: ${districts.length} units. viewBox 0 0 ${VIEW_WIDTH} ${mdHeight}.`);
