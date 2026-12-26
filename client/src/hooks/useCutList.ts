import { useMemo } from 'react';
import { cutPieces, groupCuts, type CutGroup, type CurbLayout, type CutKind, type LayoutResult, type RegionId, type RegionLayout, type Slant, type TileConfig } from '@tileflow/geometry';
import { useTileFlowStore } from '../store/tileFlowStore';
import { useShower } from './useShower';
import { COLOUR_NAMES, laidWith, lineNames, REGION_NAMES } from '../utils/order';
import { formatImperialInchesFraction, type MeasurementSystem } from '../utils/measurements';

/** The precision an installer marks a tile to (AC-1.3). */
export function cutStepMM(system: MeasurementSystem): number {
  return system === 'metric' ? 1 : 25.4 / 16;
}

export const CUT_KIND_LABEL: Record<CutKind, string> = {
  straight: 'Straight',
  corner: 'Two cuts',
  notched: 'Notched',
  angled: 'Angled',
  shave: 'Shave < 0.5 mm',
};

export interface CutList {
  groups: CutGroup[];
  /** Piece count, all groups */
  pieces: number;
  /** Tiles cut — equals the stats card's Cut (AC-1.7) */
  tiles: number;
  /** "1 mm" / "1/16 in" */
  precision: string;
  /** label → group, for the canvas and the sheet */
  labelOf: Map<string, string>;
  /** 016 — on a shower floor: tiles cut along the slope lines and round the drain (counted in `tiles`) */
  shower?: { fold: number; drain: number };
}

/** Group key per piece, so a drawing can find a piece's letter. */
export const pieceKey = (tileId: number, piece: number) => `${tileId}:${piece}`;

/** The cut list for any layout — the sheet uses it for every room of a plan. */
export function buildCutList(layout: LayoutResult, tileConfig: TileConfig, system: MeasurementSystem): CutList {
  const pieces = cutPieces(layout, tileConfig);
  const groups = groupCuts(pieces, cutStepMM(system));
  const labelOf = new Map<string, string>();
  for (const g of groups) for (const p of g.pieces) labelOf.set(pieceKey(p.tileId, p.piece), g.label);
  return {
    groups,
    pieces: pieces.length,
    tiles: new Set(pieces.map((p) => p.tileId)).size,
    precision: system === 'metric' ? '1 mm' : '1/16 in',
    labelOf,
  };
}

/** 017 AC-4.3 — a border's, rug's, frame's or curb's (039) cut list: labels b1, r1, f1, c1, which no field letter (A … Z, AA …) can be read as (034). */
export interface RegionCutList extends CutList {
  id: RegionId;
  name: string;
  tileConfig: TileConfig;
}

const REGION_PREFIX: Record<RegionId, string> = { border: 'b', inlay: 'r', frame: 'f', curb: 'c' };

/** 034 — the one source of these letters: the drawer, CSV, plan, sheet, Job mode and 3D all read it. */
export function regionCutList(r: Pick<RegionLayout, 'id' | 'result' | 'tileConfig'>, system: MeasurementSystem): RegionCutList {
  const list = buildCutList(r.result, r.tileConfig, system);
  const groups = list.groups.map((g, i) => ({ ...g, label: `${REGION_PREFIX[r.id]}${i + 1}` }));
  const labelOf = new Map<string, string>();
  for (const g of groups) for (const p of g.pieces) labelOf.set(pieceKey(p.tileId, p.piece), g.label);
  // A curb's strips share tiles, so its tiles are the engine's count, not one a piece.
  return { ...list, ...(r.id === 'curb' ? { tiles: r.result.cutTileCount } : {}), groups, labelOf, id: r.id, name: REGION_NAMES[r.id], tileConfig: r.tileConfig };
}

export const regionCutLists = (layout: LayoutResult | null, system: MeasurementSystem): RegionCutList[] => (layout ? laidWith(layout) : []).map((r) => regionCutList(r, system));

/** 039 — "top, inside face": where on the curb a cut goes. */
export function curbFaces(c: Pick<CurbLayout, 'faces'>): (g: Pick<CutGroup, 'pieces'>) => string {
  const names = { top: 'top', inside: 'inside face', outside: 'outside face' };
  const at = (y: number) => c.faces.find((f) => y >= f.y && y < f.y + f.height)?.id ?? 'top';
  return (g) => {
    const ids = new Set(g.pieces.map((p) => at(p.labelAt.y)));
    return (['top', 'inside', 'outside'] as const).filter((id) => ids.has(id)).map((id) => names[id]).join(', ');
  };
}

/** 039 — those that lie on the floor, for a drawing of it: a curb's are drawn unfolded, on a page of their own. */
export const floorCutLists = (layout: LayoutResult | null, system: MeasurementSystem): RegionCutList[] => regionCutLists(layout, system).filter((x) => x.id !== 'curb');

/** Which tile a cut is from, where a product has several: "Left", "16 × 24", "Dark"; else empty. */
export function cutTileName(g: Pick<CutGroup, 'variant' | 'part'>, tile: TileConfig): string {
  const names = g.part !== undefined ? lineNames(tile) : [];
  return names.length > 1 ? names[g.part!] ?? '' : g.variant !== undefined ? COLOUR_NAMES[g.variant] : '';
}

/** The layout on screen's cut list (in a floor plan, the active room's). One source for the drawer and the canvas. */
export function useCutList(): CutList | null {
  const layout = useTileFlowStore((s) => s.layout);
  const tileConfig = useTileFlowStore((s) => s.tileConfig);
  const system = useTileFlowStore((s) => s.system);
  // 016 — a shower floor's cuts include those along the slope lines and round the drain.
  const split = useShower()?.split ?? null;
  return useMemo(() => {
    if (!layout) return null;
    if (!split) return buildCutList(layout, tileConfig, system);
    return { ...buildCutList(split.layout, tileConfig, system), shower: { fold: split.foldTiles.length, drain: split.drainTiles.length } };
  }, [layout, split, tileConfig, system]);
}

/**
 * "412 × 300 mm" or "16 1/4 × 12 in": what is marked on the tile — whole mm,
 * or sixteenths of an inch, the step the pieces were grouped to.
 */
export function cutLength(mm: number, system: MeasurementSystem): string {
  return system === 'metric' ? String(Math.round(mm)) : formatImperialInchesFraction(mm / 25.4).replace(/ in$/, '');
}
export function cutSize(g: { width: number; height: number }, system: MeasurementSystem): string {
  return `${cutLength(g.width, system)} × ${cutLength(g.height, system)} ${system === 'metric' ? 'mm' : 'in'}`;
}

/** 043 — how to mark a cut along a sloped top, as the piece sits on the wall: its two sides, or the corner to cut off, and the angle. */
export function slantText(s: Slant, system: MeasurementSystem): string {
  const f = (mm: number) => cutLength(mm, system);
  const angle = `${s.angle.toFixed(1)}°`;
  const [c, d] = s.off;
  if (!c) return `Angled · mark it in place, ${angle} from level`;
  if (d) return `Angled · ${s.off.map((x) => `top ${x.corner} corner off, ${f(x.across)} across × ${f(x.down)} down`).join('; ')}`;
  // Its whole top is the slope: the two sides say it.
  if (Math.abs(c.across - s.box.width) < 0.5) {
    const low = Math.max(0, s.box.height - c.down);
    const [left, right] = c.corner === 'left' ? [low, s.box.height] : [s.box.height, low];
    if (low < 0.5) return `Angled · triangle, ${c.corner === 'left' ? 'right' : 'left'} side ${f(s.box.height)}, ${angle}`;
    return `Angled · left side ${f(left)}, right side ${f(right)}, ${angle}`;
  }
  return `Angled · top ${c.corner} corner off, ${f(c.across)} across × ${f(c.down)} down, ${angle}`;
}

/** "Notched · 6 × 4" — the notch to cut out of an L piece, when it is one rectangle. */
export function cutKindText(g: { kind: CutKind; notch?: { width: number; height: number }; mitre?: 'left' | 'right' | 'both'; slant?: Slant }, system: MeasurementSystem): string {
  if (g.slant) return slantText(g.slant, system);
  // 041 — a baseboard's piece at an outside corner, measured to its long point.
  if (g.mitre) return g.mitre === 'both' ? 'Mitred both ends' : `Mitred ${g.mitre} end`;
  return g.notch ? `${CUT_KIND_LABEL[g.kind]} ${cutLength(g.notch.width, system)} × ${cutLength(g.notch.height, system)}` : CUT_KIND_LABEL[g.kind];
}
