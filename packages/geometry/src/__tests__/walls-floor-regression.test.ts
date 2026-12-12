import { it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { optimize, computeLayout } from '../optimization';
import { optimizeGroup } from '../plan/group';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { PatternType, Room } from '../types';
const L: Room = { width: 4200, height: 3600, shape: { boundary: { vertices: [[0,0],[4200,0],[4200,2100],[2400,2100],[2400,3600],[0,3600]].map(([x,y])=>({x,y})) }, holes: [{ vertices: [[900,900],[2100,900],[2100,1650],[900,1650]].map(([x,y])=>({x,y})) }] } };
const R: Room = { width: 1500, height: 2400 };
// 014 AC-8.1: guard floor searches with no wall ledger. The baseline includes
// scoring individual pieces where diagonal or herringbone tiles cross a cut-out.
it('floor layouts are unchanged by wall tiling', () => {
  const h = createHash('sha256');
  const pats: [PatternType, number, number][] = [['grid',300,600],['offset-1/2',600,300],['offset-1/3',600,300],['herringbone',300,100],['diagonal-45',300,300],['offset-1/4',600,300],['basketweave',600,298.5],['checkerboard',300,300],['hexagon',200,200]];
  for (const [p,w,hh] of pats) for (const room of [L, R]) {
    const t = { width: w, height: hh, grout: 3, pattern: p };
    const o = optimize(room, t, DEFAULT_OPTIMIZATION_CONFIG);
    h.update(JSON.stringify([o.bestLayout.offsetX, o.bestLayout.offsetY, o.candidatesEvaluated, o.bestLayout.fullTileCount, o.bestLayout.cutTileCount, o.bestLayout.totalTileArea]));
    const g = optimizeGroup([{ room: L, origin: { x: 0, y: 0 } }, { room: R, origin: { x: 4200, y: 0 } }], t, DEFAULT_OPTIMIZATION_CONFIG, 'optimize', { origin: { x: 2000, y: 1500 }, angle: 0 });
    h.update(JSON.stringify([g.offset, g.candidatesEvaluated, g.layouts.map((l) => [l.fullTileCount, l.cutTileCount, l.totalTileArea])]));
    h.update(JSON.stringify(computeLayout(room, t, 37, -11, DEFAULT_OPTIMIZATION_CONFIG.weights).tiles.map((x) => x.clipped)));
  }
  expect(h.digest('hex')).toBe('a832ccf582ea3debed5683fd6f7299f149bf1c733f4505e01d338ed2fa5e128f');
});
