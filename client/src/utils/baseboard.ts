import { baseCuts, type BaseCutGroup, type BaseLayout, type BaseRun, type BaseWall, type DerivedRoom, type Plan, type TileConfig } from '@tileflow/geometry';
import { cutStepMM, pieceKey, type CutList } from '../hooks/useCutList';
import { formatImperialInchesFraction, type MeasurementSystem } from './measurements';
import { REGION_NAMES } from './order';
import { lengthText, wallName, type WallNames } from './shower';

/**
 * 041 — how a tile baseboard is told: its cut list, its walls by name and each
 * wall's pieces left to right. The panel, the cut drawer, the CSV, Job mode
 * and the set-out sheet all read these.
 */

export interface BaseCutList extends Omit<CutList, 'groups'> {
  id: 'base';
  name: string;
  tileConfig: TileConfig;
  base: BaseLayout;
  groups: BaseCutGroup[];
  /** Where a cut goes: "the top wall, the left wall" */
  wallsOf: (g: BaseCutGroup) => string;
}

/** A plan room's baseboard walls by their own names; for the single room see `wallName`. */
export function baseNames(plan: Plan, derived: DerivedRoom | undefined): WallNames {
  const edges = derived?.base?.rings[0]?.edges ?? [];
  return (edge) => {
    const id = edges.find((e) => e.wall === edge)?.ref?.id;
    const n = id ? plan.walls.findIndex((w) => w.id === id) : -1;
    return n >= 0 ? `wall W${n + 1}` : 'the end of a wall';
  };
}

/** "the top wall", "wall W3 + W4" where two are in line, "cut-out 1". */
export function baseWallName(base: BaseLayout, w: BaseWall, names: WallNames): string {
  if (w.island !== undefined) {
    const sides = base.walls.filter((x) => x.island === w.island);
    return `cut-out ${w.island + 1}${sides.length > 1 ? `, side ${sides.indexOf(w) + 1}` : ''}`;
  }
  return [...new Set(w.walls.map((i) => wallName(i, names)))].join(' + ');
}

/** The baseboard's cuts, s1, s2 …; null without a baseboard laid. */
export function baseCutList(base: BaseLayout | undefined, system: MeasurementSystem, names: WallNames): BaseCutList | null {
  if (!base?.result.tiles.length) return null;
  const groups = baseCuts(base, cutStepMM(system));
  const labelOf = new Map<string, string>();
  for (const g of groups) for (const p of g.pieces) labelOf.set(pieceKey(p.tileId, p.piece), g.label);
  return {
    id: 'base',
    name: REGION_NAMES.base,
    tileConfig: base.tileConfig,
    base,
    groups,
    pieces: groups.reduce((a, g) => a + g.count, 0),
    tiles: base.result.cutTileCount,
    precision: system === 'metric' ? '1 mm' : '1/16 in',
    labelOf,
    wallsOf: (g) => [...new Set(g.walls.map((i) => baseWallName(base, base.walls[i], names)))].join(', '),
  };
}

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "strips cut from the floor tile, 2 from a tile, the factory edge up", or its own tile. */
export function baseSourceText(base: BaseLayout): string {
  if (base.source === 'own') return 'its own tile';
  if (base.piece.height >= Math.max(base.tileConfig.height, base.tileConfig.width) - 0.5) return 'whole floor tiles';
  return `strips cut from the floor tile, ${base.perTile} from a tile${base.perTile > 2 ? '' : ', the factory edge up'}`;
}

/** Which joints a wall's baseboard follows, and why it does not follow the floor's. */
export function setOutNote(runs: BaseRun[]): string {
  const laid = runs.filter((r) => r.pieces.length);
  if (!laid.length) return 'none here';
  if (laid.every((r) => r.setOut === 'single')) return laid.length > 1 ? 'one piece in each part' : 'one piece';
  const long = laid.filter((r) => r.setOut !== 'single');
  if (long.every((r) => r.setOut === 'floor')) return 'joints in line with the floor’s';
  if (long.some((r) => r.setOut === 'floor')) return 'joints in line with the floor’s in part, the rest set out on its own';
  return long.some((r) => r.sliver) ? 'set out on its own: the floor’s joints would leave a sliver' : 'set out on its own: the floor’s joints do not run that way';
}

const mm = (x: number, system: MeasurementSystem) => (system === 'metric' ? `${Math.round(x)} mm` : formatImperialInchesFraction(x / 25.4));

export interface BaseRow {
  /** 1, 2 … — its number on the key plan */
  n: number;
  wall: BaseWall;
  name: string;
  /** Wall-side length, and how much of it has a baseboard */
  length: string;
  run: string;
  note: string;
  /** Each part's pieces, left to right */
  parts: { at: string; pieces: { from: number; to: number; label: string; full: boolean }[]; text: string }[];
}

/** Every wall, left to right as you face it, with the pieces on it in order. */
export function baseRows(list: BaseCutList, system: MeasurementSystem, names: WallNames): BaseRow[] {
  let id = 0;
  return list.base.walls.map((wall, i) => {
    const parts = wall.runs.map((r) => {
      const pieces = r.pieces.map((p) => ({ from: p.from, to: p.to, full: p.full, label: list.labelOf.get(pieceKey(id++, 0)) ?? '' }));
      const text: string[] = [];
      for (let k = 0; k < pieces.length; ) {
        let j = k;
        while (j < pieces.length && pieces[j].label === pieces[k].label) j++;
        const what = pieces[k].full ? 'full' : pieces[k].label;
        text.push(j - k > 1 ? `${j - k} × ${what}` : what);
        k = j;
      }
      return { at: wall.runs.length > 1 ? `from ${mm(Math.max(0, r.from), system)}` : '', pieces, text: text.join(', ') };
    });
    return {
      n: i + 1,
      wall,
      name: baseWallName(list.base, wall, names),
      length: lengthText(wall.length, system),
      run: lengthText(wall.runs.reduce((a, r) => a + r.to - r.from, 0), system),
      note: setOutNote(wall.runs),
      parts,
    };
  });
}

/** "40 ft 2 in on 4 walls: 38 pieces, 12 of them cut" */
export function baseSummary(list: BaseCutList, system: MeasurementSystem): string {
  const { base } = list;
  const walls = base.walls.filter((w) => w.runs.length).length;
  return `${lengthText(base.length, system)} on ${n(walls, 'wall')}: ${n(base.result.tiles.length, 'piece')} from ${n(base.result.fullTileCount + base.result.cutTileCount, 'tile')}`;
}
