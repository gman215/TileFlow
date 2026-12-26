/**
 * 043 — the tiled cap of a half wall: one strip along its top, the tile's own
 * edge at the front and what is cut at the back. Where two capped walls of one
 * height meet, the first runs through and the second butts it, so the corner
 * is laid once. Why: `.claude/specs/043-sloped-walls/design.md`, 8.
 */
import type { CapLayout, LayoutResult, OptimizationWeights, RunLayout, TileConfig, WallRun } from '../types';
import { cutPieces, groupCuts } from '../cuts';
import { layoutGroup } from '../plan/group';
import type { BenchCutGroup, BenchCutList } from './bench';
import { addUp, benchesByTile, centred, ripped, ROWS, sameTile, shareTiles, strip } from './niche';
import { endHeights } from './top';

/** Heights closer than this are one height, mm */
const SAME = 0.5;
/** Room added round a strip, mm, so a whole tile whose edge is on the cap's is not called cut for a rounding error */
const ROOM = 1e-6;

type Laid = Pick<RunLayout['panels'][number], 'panelId' | 'result'>;

/** Where a tile of the wall's top course starts, along the panel, or null in a pattern without courses. */
function topJoint(wall: LayoutResult | undefined, tile: TileConfig): number | null {
  if (!wall || !ROWS.has(tile.pattern)) return null;
  let best: { y: number; x: number } | null = null;
  for (const t of wall.tiles) {
    if (t.isOutside) continue;
    const y = Math.min(...t.original.vertices.map((v) => v.y));
    if (!best || y < best.y - 1e-6) best = { y, x: Math.min(...t.original.vertices.map((v) => v.x)) };
  }
  return best && best.x;
}

/** Lay every cap of a run whose plan walls are resolved. */
export function layoutCaps(run: Pick<WallRun, 'panels' | 'tileConfig'>, walls: Laid[], weights: OptimizationWeights): CapLayout[] {
  const { panels } = run;
  /** A cap that can be laid: on a level wall, with a size */
  const cap = (i: number) => {
    const p = panels[i];
    return p && !p.top && p.cap?.on && p.cap.depth > 0 ? p.cap : null;
  };
  /** The next wall's cap, when the two are one height and so meet */
  const meets = (i: number) => (cap(i) && cap(i + 1) && Math.abs(panels[i].height - panels[i + 1].height) < SAME ? cap(i + 1) : null);
  return panels.flatMap((p, i): CapLayout[] => {
    const spec = cap(i);
    if (!spec) return [];
    const D = spec.depth;
    const before = i > 0 ? meets(i - 1) && cap(i - 1) : null;
    const after = meets(i);
    const outside = p.corner === 'outside';
    const x = before && panels[i - 1].corner === 'outside' ? before.depth : 0;
    const W = p.width - x + (after && !outside ? after.depth : 0);
    if (!(W > 1)) return [];
    const higher = (q: number, side: 'left' | 'right') => endHeights(panels[q])[side] > p.height + SAME;
    const left = before ? 'cap' : (i === 0 ? spec.against?.left : higher(i - 1, 'right')) ? 'wall' : 'free';
    const right = after ? 'cap' : (i === panels.length - 1 ? spec.against?.right : higher(i + 1, 'left')) ? 'wall' : 'free';
    const ends = (k: string) => Number(left === k) + Number(right === k);
    // At an outside corner the next cap covers part of this one's back; at an inside one this one's end is more of the back.
    const back = spec.plainBack ? 0 : W + (after ? (outside ? -after.depth : D) : 0);

    const own = spec.tile && !sameTile(spec.tile, run.tileConfig) ? spec.tile : null;
    const tile = own ?? run.tileConfig;
    const lay = (): Pick<CapLayout, 'result' | 'total' | 'pieces'> => {
      if (!ripped(tile)) {
        // The pattern itself, a tile's edge or point at the middle of the front.
        const result = layoutGroup([{ room: { width: W, height: D }, origin: { x: 0, y: 0 } }], tile, weights, { origin: { x: W / 2, y: D }, angle: 0 }, { x: 0, y: 0 })[0];
        const total = addUp([result], tile);
        return { result, total, pieces: total.cutTileCount };
      }
      const joint = own ? null : topJoint(walls.find((q) => q.panelId === p.id)?.result, tile);
      const tries = [strip(W + ROOM, D + ROOM, 'y', 'end', joint === null ? centred(W + ROOM, tile.width, tile.grout) : joint - x + ROOM / 2, tile, weights)];
      if (Math.abs(tile.width - tile.height) > 0.01) tries.push(strip(W + ROOM, D + ROOM, 'y', 'end', null, { ...tile, width: tile.height, height: tile.width }, weights));
      const all = tries.map((result) => {
        const total = addUp([result], tile);
        const pieces = total.cutTileCount;
        shareTiles(total, cutPieces(result, tile), tile);
        return { result, total, pieces, tiles: total.fullTileCount + total.cutTileCount };
      });
      // On end only when it takes fewer tiles: else its joints carry on from the wall.
      const { tiles: _t, ...best } = all[1] && all[1].tiles < all[0].tiles ? all[1] : all[0];
      return best;
    };
    return [{ panelId: p.id, x, width: W, depth: D, tileConfig: tile, ownTile: own !== null, ...lay(), trim: back + ends('free') * D, joints: ends('wall') * D }];
  });
}

/** Cap cuts, lettered "t1", "t2" … on through the run, a list for each tile they are in. */
export function capCuts(layout: Pick<RunLayout, 'caps'>, stepMM: number): BenchCutList[] {
  let next = 1;
  return benchesByTile(layout.caps).map((list) => {
    const pieces = list.flatMap((c) => cutPieces(c.result, c.tileConfig).map((p) => ({ ...p, panelId: c.panelId, faceId: 'top' as const })));
    const groups = (groupCuts(pieces, stepMM) as BenchCutGroup[]).map((g) => ({ ...g, label: `t${next++}` }));
    return { tileConfig: list[0].tileConfig, ownTile: list[0].ownTile, panelIds: list.map((c) => c.panelId), groups };
  });
}

/** The caps' edges to finish, mm: beside the walls' own top edges, which are their fronts. */
export const capEdges = (layout: Pick<RunLayout, 'caps'>): number => (layout.caps ?? []).reduce((a, c) => a + c.trim, 0);

/** Where the caps' ends meet a wall, mm. */
export const capJoints = (layout: Pick<RunLayout, 'caps'>): number => (layout.caps ?? []).reduce((a, c) => a + c.joints, 0);
