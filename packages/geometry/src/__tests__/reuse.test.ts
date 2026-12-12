import { describe, it, expect } from 'vitest';
import { computeLayout } from '../optimization';
import { computeAlignmentOffset } from '../patterns';
import { cutPieces, type CutKind, type CutPiece } from '../cuts';
import { offcutReuse, layoutOffcutReuse, runOffcutReuse, DEFAULT_KERF_MM } from '../cuts/reuse';
import { layoutRun } from '../walls/layout';
import { DEFAULT_OPTIMIZATION_CONFIG } from '../types';
import type { PatternType, Room, TileConfig, WallRun } from '../types';

// 015 R4 — offcut reuse, counted conservatively.

let nextId = 1;
const piece = (kind: CutKind, width: number, height: number, extra: Partial<CutPiece> = {}): CutPiece => ({
  tileId: nextId++,
  piece: 0,
  kind,
  width,
  height,
  area: width * height,
  labelAt: { x: 0, y: 0 },
  labelSize: 10,
  ...extra,
});
const many = (n: number, kind: CutKind, w: number, h: number, extra: Partial<CutPiece> = {}) =>
  Array.from({ length: n }, () => piece(kind, w, h, extra));
const tile = (pattern: PatternType = 'grid', width = 300, height = 600): { width: number; height: number; pattern: PatternType } => ({ width, height, pattern });

describe('offcutReuse', () => {
  it('pairs complementary straight cuts: min of the two walls (AC-4.2)', () => {
    // 300 wide: a 180 cut leaves 117 (kerf 3) — enough for a 100 cut; the 100
    // cut's 197 leftover makes a 180 too. Either way one tile per pair.
    const left = many(4, 'straight', 180, 600);
    const right = many(3, 'straight', 100, 600);
    const r = offcutReuse([[...left, ...right]], tile());
    expect(r.kerf).toBe(DEFAULT_KERF_MM);
    expect(r.cutTiles).toBe(7);
    expect(r.saved).toBe(3);
    expect(r.matches).toHaveLength(3);
  });

  it('pairs none when the kerf pushes them over the tile', () => {
    // 180 + 119 = 299; plus a 3 mm kerf is 302 > 300.
    const pieces = () => [...many(2, 'straight', 180, 600), piece('straight', 119, 600)];
    expect(offcutReuse([pieces()], tile()).saved).toBe(0);
    // Without a kerf the 119 cut's 181 strip makes a 180.
    expect(offcutReuse([pieces()], tile(), { kerf: 0 }).saved).toBe(1);
  });

  it('cuts a two-cut corner piece from a strip it fits (AC-4.3)', () => {
    const r = offcutReuse([[piece('straight', 300, 100), piece('corner', 250, 400)]], tile());
    // 300 × 600 cut to 100 high leaves 300 × 497: room for 250 × 400.
    expect(r.saved).toBe(1);
    expect(r.matches[0].from.tileId).not.toBe(r.matches[0].to.tileId);
  });

  it('never gives or takes notched, angled or shave pieces, or a split tile', () => {
    const donor = piece('straight', 100, 600);
    const r = offcutReuse(
      [[donor, piece('notched', 50, 50), piece('angled', 40, 40), piece('shave', 299.8, 600), piece('straight', 50, 600, { tileId: 999, piece: 0 }), piece('straight', 50, 600, { tileId: 999, piece: 1 })]],
      tile()
    );
    expect(r.saved).toBe(0);
    // The split tile is one tile cut, the rest one each.
    expect(r.cutTiles).toBe(5);
    // An angled cut leaves no counted strip either.
    expect(offcutReuse([[piece('angled', 100, 600), piece('straight', 50, 600)]], tile()).saved).toBe(0);
  });

  it('counts nothing for a hexagon', () => {
    const r = offcutReuse([[...many(2, 'straight', 100, 200), ...many(2, 'straight', 50, 200)]], tile('hexagon', 200, 200));
    expect(r.saved).toBe(0);
    expect(r.cutTiles).toBe(4);
  });

  it('never matches across a checkerboard’s colours (AC-4.4)', () => {
    const light = many(2, 'straight', 100, 300, { variant: 0 });
    const dark = many(2, 'straight', 150, 300, { variant: 1 });
    const r = offcutReuse([[...light, ...dark]], tile('checkerboard', 300, 300));
    // Within each colour: 100 + 100 + 3 ≤ 300 and 150 + 150 + 3 > 300.
    expect(r.saved).toBe(1);
    expect(r.savedByVariant).toEqual([1, 0]);
    for (const m of r.matches) {
      const all = [...light, ...dark];
      const v = (id: number) => all.find((p) => p.tileId === id)!.variant;
      expect(v(m.from.tileId)).toBe(v(m.to.tileId));
    }
  });

  it('turns a piece a quarter only in a square tile', () => {
    // A 300 × 600 tile cut to 300 × 100 leaves 300 × 497: room for 280 × 280.
    const rect = offcutReuse([[piece('straight', 300, 100), piece('corner', 280, 280)]], tile('grid', 300, 600));
    expect(rect.saved).toBe(1);
    const notTurned = offcutReuse([[piece('straight', 100, 600), piece('corner', 190, 150)]], tile('grid', 300, 600));
    // Leftover 197 × 600: 190 × 150 fits as is.
    expect(notTurned.saved).toBe(1);
    const needsTurn = offcutReuse([[piece('straight', 100, 600), piece('corner', 250, 150)]], tile('grid', 300, 600));
    expect(needsTurn.saved).toBe(0);
    // Square 400: leftover 400 × 297 takes a 250 × 350 turned a quarter.
    const square = offcutReuse([[piece('straight', 400, 100), piece('corner', 290, 350)]], tile('grid', 400, 400));
    expect(square.saved).toBe(1);
  });

  it('uses a tile once: never both donor and receiver, a strip once', () => {
    const pieces = [...many(5, 'straight', 100, 600), ...many(5, 'straight', 80, 600), ...many(3, 'corner', 60, 200)];
    const r = offcutReuse([pieces], tile());
    const used = r.matches.flatMap((m) => [`${m.from.set}:${m.from.tileId}`, `${m.to.set}:${m.to.tileId}`]);
    expect(new Set(used).size).toBe(used.length);
    expect(r.saved).toBe(r.matches.length);
    // 13 single-piece tiles can make at most 6 pairs.
    expect(r.saved).toBe(6);
  });

  it('is deterministic: the same input gives the same matches', () => {
    const pieces = [...many(6, 'straight', 120, 600), ...many(4, 'straight', 90, 600), ...many(4, 'corner', 100, 100)];
    const a = offcutReuse([pieces], tile());
    const b = offcutReuse([[...pieces].reverse()], tile());
    expect(b).toEqual(a);
  });
});

const lay = (room: Room, cfg: TileConfig, mode: 'center-tile' | 'center-grout') => {
  const { offsetX, offsetY } = computeAlignmentOffset(room, cfg, mode);
  return computeLayout(room, cfg, offsetX, offsetY, DEFAULT_OPTIMIZATION_CONFIG.weights);
};

describe('layoutOffcutReuse', () => {
  it('reads a real room: 2000 × 1000 of 300 grid tiles, a tile centred', () => {
    // Columns end in 250 cuts (leftover 47 — useless), rows in 50 cuts
    // (leftover 300 × 247): 10 row cuts and 4 corners of 250 × 50. The four
    // corners each take a row cut's strip, the other six row cuts pair up.
    const cfg: TileConfig = { width: 300, height: 300, grout: 0, pattern: 'grid' };
    const result = lay({ width: 2000, height: 1000 }, cfg, 'center-tile');
    const r = layoutOffcutReuse(result, cfg);
    expect(r.cutTiles).toBe(result.cutTileCount);
    expect(r.cutTiles).toBe(20);
    expect(r.saved).toBe(7);
    // Every match is a piece that fits its strip.
    const pieces = cutPieces(result, cfg);
    const find = (id: number) => pieces.find((p) => p.tileId === id)!;
    for (const m of r.matches) {
      const d = find(m.from.tileId);
      const t = find(m.to.tileId);
      expect(d.kind).toBe('straight');
      expect(['straight', 'corner']).toContain(t.kind);
    }
  });

  it('finds little in a 45° diagonal room: its cuts are angled', () => {
    const cfg: TileConfig = { width: 300, height: 300, grout: 3, pattern: 'diagonal-45' };
    const r = layoutOffcutReuse(lay({ width: 2000, height: 1500 }, cfg, 'center-tile'), cfg);
    expect(r.saved).toBe(0);
  });
});

describe('runOffcutReuse', () => {
  it('matches between the walls of one run', () => {
    const cfg: TileConfig = { width: 300, height: 300, grout: 0, pattern: 'grid' };
    const run: WallRun = {
      id: 'r',
      name: 'Run',
      // Panel A ends in a 100 mm column, panel B (restarted) in 150: they pair across the corner.
      panels: [
        { id: 'A', width: 1000, height: 900, features: [] },
        { id: 'B', width: 1050, height: 900, features: [], corner: 'inside', continuity: 'restart' },
      ],
      tileConfig: cfg,
      alignment: 'center-grout',
      weights: DEFAULT_OPTIMIZATION_CONFIG.weights,
    };
    const layout = layoutRun(run, DEFAULT_OPTIMIZATION_CONFIG);
    const r = runOffcutReuse(layout, cfg);
    const perPanel = layout.panels.map((p) => cutPieces(p.result, cfg));
    expect(r.cutTiles).toBe(perPanel.reduce((s, ps) => s + new Set(ps.map((p) => p.tileId)).size, 0));
    expect(r.saved).toBeGreaterThan(0);
    expect(r.matches.some((m) => m.from.set !== m.to.set)).toBe(true);
  });
});
