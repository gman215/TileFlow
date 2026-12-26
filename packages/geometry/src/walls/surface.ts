/**
 * A wall run as the tile engine's input (014).
 *
 * The run is unfolded: panels side by side in one plane, x along the run, y up
 * from the panel bottoms. The engine tiles a `Room` at the origin with y down,
 * so each panel goes in the way a plan room does (`toLayoutRoom`): its own
 * room, plus where that room's (0, 0) sits in the run's engine space. Laying
 * every panel against one shared lattice in that space is what makes courses
 * level and joints wrap round corners (T2).
 */

import polygonClipping from 'polygon-clipping';
import type { MultiPolygon, Ring } from 'polygon-clipping';
import type { Polygon, Rect, Room, RunIssue, Vec2, WallFeature, WallRun, WallTop } from '../types';
import { rectToPolygon } from '../utils/math';
import { planBenches, type PlannedBench } from './bench-plan';
import { isSloped, panelOutline, slopes, topProblem, underTop, type Topped } from './top';

/** Segments in a round feature's outline: within 0.5 % of the circle's area */
export const ROUND_SEGMENTS = 32;
/** A feature may sit this far outside its panel and still count as inside (rounding) */
const EDGE_TOL = 0.5;
/** Overlap smaller than this (mm²) is two features touching, not overlapping */
const OVERLAP_AREA = 1;

export interface PanelSurface {
  panelId: string;
  index: number;
  /** Where the panel starts along the unfolded run, mm */
  x0: number;
  width: number;
  /** At its tallest */
  height: number;
  /** 043 — a sloped top that can be laid; absent when level */
  top?: WallTop;
  /** The engine's input: the panel with its laid features cut out, y down from its top */
  room: Room;
  /** Run engine-space position of the room's (0, 0): (x0, H − height) */
  origin: Vec2;
  /** Each laid feature's outline in room coordinates — for anchors and drilled holes */
  features: { id: string; polygon: Polygon }[];
  /** Features left in the tile to be drilled (not cut out of the room) */
  drilled: string[];
  /** 039 — what a bench stands in front of, room coordinates; absent without. `bench` is the panel the bench is on. */
  covered?: (Rect & { bench: string })[];
}

export interface RunSurfaces {
  panels: PanelSurface[];
  /** Length of the unfolded run, mm */
  width: number;
  /** H — the tallest panel; run engine space has y = H − elevation y */
  height: number;
  issues: RunIssue[];
  /** 039 — absent without any */
  benches?: PlannedBench[];
}

/**
 * Elevation (y up) ⇄ run engine space (y down). The flip is its own inverse,
 * and this is the only place it is written — every consumer converts with it.
 */
export function toElevation(p: Vec2, H: number): Vec2 {
  return { x: p.x, y: H - p.y };
}

/** A feature's outline in elevation coordinates, panel-local. */
export function featureOutline(f: WallFeature): Polygon {
  if (!f.round) return rectToPolygon(f.x, f.y, f.width, f.height);
  const r = f.width / 2;
  const c = { x: f.x + f.width / 2, y: f.y + f.height / 2 };
  return {
    vertices: Array.from({ length: ROUND_SEGMENTS }, (_, i) => {
      const a = (2 * Math.PI * i) / ROUND_SEGMENTS;
      return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
    }),
  };
}

const ring = (p: Polygon): Ring => p.vertices.map((v) => [v.x, v.y] as [number, number]);
/** As polygon-clipping gives them back: `fromRing` takes the repeated point off again, cut or not */
const closed = (p: Polygon): Ring => ring({ vertices: [...p.vertices, p.vertices[0]] });
/** polygon-clipping closes rings by repeating the first point; ours are implicitly closed */
const fromRing = (r: Ring): Polygon => ({ vertices: r.slice(0, -1).map(([x, y]) => ({ x, y })) });
const areaOf = (m: MultiPolygon): number =>
  m.reduce(
    (sum, poly) =>
      sum +
      poly.reduce((s, r, k) => {
        let a = 0;
        for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
        return s + (k === 0 ? 1 : -1) * Math.abs(a / 2);
      }, 0),
    0
  );

/** Why a feature cannot be laid on a w × h panel, or null when it can. */
function featureProblem(f: WallFeature, wall: Topped): string | null {
  const { width: w, height: h } = wall;
  const fh = f.round ? f.width : f.height;
  if (!(f.width > 0) || !(fh > 0)) return 'has no size';
  if (f.x < -EDGE_TOL || f.y < -EDGE_TOL || f.x + f.width > w + EDGE_TOL || f.y + fh > h + EDGE_TOL) {
    return 'crosses the panel edge';
  }
  // 043 — against the real outline, not the box round it.
  if (!underTop(wall, featureOutline(f))) return 'pokes through the sloped top of the wall — move it down or make it smaller';
  // Full width or full height would split the panel or move its outline;
  // that is a smaller panel, not a feature.
  if (f.width >= w - EDGE_TOL) return 'is as wide as the panel — make the panel narrower instead';
  if (fh >= h - EDGE_TOL) return 'is as tall as the panel — make the panel shorter instead';
  return null;
}

const KIND_NAME: Record<WallFeature['kind'], string> = {
  window: 'Window',
  niche: 'Niche',
  valve: 'Valve',
  outlet: 'Outlet',
  'cut-out': 'Cut-out',
};

/**
 * The panel rooms of a run. A feature that leaves its panel or overlaps an
 * earlier one is reported and left out — never laid (AC-2.2) — so a bad drag
 * cannot throw or tile over a window.
 *
 * Panels linked to a plan wall (`source`) use their stored width here; T7
 * resolves them against the plan.
 */
export function runSurfaces(run: WallRun, opts: { drilled?: ReadonlySet<string> } = {}): RunSurfaces {
  const H = Math.max(0, ...run.panels.map((p) => p.height));
  const issues: RunIssue[] = [];
  const panels: PanelSurface[] = [];
  let x0 = 0;
  const { benches, covered: behind, issues: benchIssues } = planBenches(run);
  issues.push(...benchIssues);

  run.panels.forEach((panel, index) => {
    const w = panel.width;
    const h = panel.height;
    // Panel-local, y down from the panel top: the frame the engine tiles in.
    const down = (p: Polygon): Polygon => ({ vertices: p.vertices.map((v) => ({ x: v.x, y: h - v.y })) });

    const laid: { id: string; polygon: Polygon }[] = [];
    const drilled: string[] = [];
    const wrong = topProblem(panel);
    if (wrong) issues.push({ panelId: panel.id, message: `Wall ${index + 1}: ${wrong}, so it is laid level at its tallest.` });
    const wall: Topped = { width: w, height: h, ...(!wrong && isSloped(panel) ? { top: panel.top } : {}) };
    let region: MultiPolygon = [[closed(wall.top ? panelOutline(wall) : rectToPolygon(0, 0, w, h))]];
    let covered = behind.get(panel.id) ?? [];
    for (const r of covered) region = polygonClipping.difference(region, [ring(rectToPolygon(r.x, r.y, r.width, r.height))]);
    // Two benches can leave a gable in two parts, and a room has one outline: tile it whole, high and not short.
    if (region.length !== 1) {
      covered = [];
      region = [[closed(panelOutline(wall))]];
      issues.push({ panelId: panel.id, message: `Wall ${index + 1}: the benches cut it in two, so the tile behind them is counted too.` });
    }
    for (const raw of panel.features) {
      const f = raw.round ? { ...raw, height: raw.width } : raw;
      const name = KIND_NAME[f.kind];
      const problem = featureProblem(f, wall);
      if (problem) {
        issues.push({ panelId: panel.id, featureId: f.id, message: `${name} ${problem}` });
        continue;
      }
      const polygon = down(featureOutline(f));
      // 039 — a bench is there first: what it hides is not laid.
      const boxes = covered.map((r) => [ring(rectToPolygon(r.x, r.y, r.width, r.height))]);
      if (boxes.some((b) => areaOf(polygonClipping.intersection([ring(polygon)], b)) > OVERLAP_AREA)) {
        const all = areaOf(polygonClipping.difference([ring(polygon)], ...boxes)) < OVERLAP_AREA;
        issues.push({ panelId: panel.id, featureId: f.id, message: all ? `${name} is behind the bench` : `${name} runs into the bench — move one of them clear` });
        continue;
      }
      const clash = laid.some(
        (other) => areaOf(polygonClipping.intersection([ring(polygon)], [ring(other.polygon)])) > OVERLAP_AREA
      );
      if (clash) {
        issues.push({ panelId: panel.id, featureId: f.id, message: `${name} overlaps another feature` });
        continue;
      }
      // Drilled through a tile, not cut out: checked like any feature, but the
      // room keeps the tile whole (AC-2.3).
      if (opts.drilled?.has(f.id)) {
        laid.push({ id: f.id, polygon });
        drilled.push(f.id);
        continue;
      }
      // Cut it out of what is left. A feature touching an edge (a door from
      // the floor) becomes a notch in the outline rather than a hole sharing
      // the boundary. Two features side by side can still cut the panel in
      // two, and a room has one outline — so the second one is refused.
      const next = polygonClipping.difference(region, [ring(polygon)]);
      if (next.length !== 1) {
        issues.push({ panelId: panel.id, featureId: f.id, message: `${name} splits the panel in two` });
        continue;
      }
      region = next;
      laid.push({ id: f.id, polygon });
    }

    let room: Room = { width: w, height: h };
    if (laid.length > drilled.length || covered.length || wall.top) {
      // One polygon: the outer ring, then one ring per interior hole.
      const [outer, ...inner] = region[0];
      room = { width: w, height: h, shape: { boundary: fromRing(outer), holes: inner.map(fromRing) }, ...(wall.top ? { slopes: slopes(wall) } : {}) };
    }

    panels.push({ panelId: panel.id, index, x0, width: w, height: h, ...(wall.top ? { top: wall.top } : {}), room, origin: { x: x0, y: H - h }, features: laid, drilled, ...(covered.length ? { covered } : {}) });
    x0 += w;
  });

  return { panels, width: x0, height: H, issues, ...(benches.length ? { benches } : {}) };
}
