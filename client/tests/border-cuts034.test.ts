import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_OPTIMIZATION_CONFIG, cutPieces, groupFrame, optimize, optimizeGroup, toLayoutRoom, withMix, type LayoutResult, type RoomMix } from '@tileflow/geometry';
import { layoutRoom, useTileFlowStore as store } from '../src/store/tileFlowStore';
import { cutTileName, regionCutLists } from '../src/hooks/useCutList';
import { sheetRooms, type SheetRoom } from '../src/components/Print/SetOutSheet';
import { sheetLetters } from '../src/components/Print/cutLetters';
import { floorJob } from '../src/components/Job/useJobData';
import { cutListSignature, moveTicks, readTicks, removeTicks, resolveTicks, tally, ticksKey, writeTicks } from '../src/components/Job/ticks';

// 034 — the cuts of a border, rug and frame: lettered, ticked and located like the field's, which stays as it was.
const IN = 25.4;
const FT = 12 * IN;
const initial = store.getState();
beforeEach(() => store.setState(initial, true));
afterEach(() => store.setState(initial, true));
const s = () => store.getState();

const band = { width: 6 * IN, height: 3 * IN, rows: 1, corners: 'mitre' as const };
const mix: RoomMix = {
  border: { ...band, inset: 0 },
  inlay: { x: 2 * FT, y: 3 * FT, width: 3 * FT + 37, height: 4 * FT + 21, tile: { width: 4 * IN, height: 4 * IN, pattern: 'checkerboard' }, alignment: 'center-grout', frame: { ...band, height: 2 * IN } },
};

/** The worker's steps for the room on screen. */
function finish(): LayoutResult {
  const st = s();
  const room = layoutRoom(st);
  const l = withMix(optimize(room, st.tileConfig, DEFAULT_OPTIMIZATION_CONFIG).bestLayout, room, st.tileConfig);
  store.setState({ layout: l, ...(st.plan && st.activeRoomId ? { roomLayouts: { ...st.roomLayouts, [st.activeRoomId]: l } } : {}) });
  return l;
}
const sheet = (): SheetRoom[] => sheetRooms(s(), false, null).rooms;
const lists = (r: SheetRoom) => regionCutLists(r.layout, 'imperial');

/** What the code before 034 gave this floor: its letters, and the signature saved ticks carry. */
const BEFORE = {
  sig: '16-7275fe3a',
  letters: 'A8 B6 C6 D4 E4 F3 G3 H3 I1 J1 K1 L1 M1 N1 O1 P1',
};

/** Two rooms of the template in one pattern group, the first with a border, rug and frame. */
function grouped(): SheetRoom[] {
  s().loadTemplate('two-rooms');
  const [a] = s().plan!.rooms;
  s().setActiveRoom(a.id);
  s().setMix(mix);
  const { plan, derived } = s();
  const g = plan!.groups[0];
  const members = g.roomIds.map((id) => ({ id, ...toLayoutRoom(derived!.rooms.get(id)!, plan!.rooms.find((r) => r.id === id)!)! }));
  const frame = groupFrame(plan!, g, derived!.rooms)!;
  const { layouts } = optimizeGroup(members, g.tileConfig, DEFAULT_OPTIMIZATION_CONFIG, g.alignment, frame);
  store.setState({ roomLayouts: Object.fromEntries(members.map((m, i) => [m.id, withMix(layouts[i], m.room, g.tileConfig)])) });
  return sheet();
}
const scenes: [string, () => SheetRoom][] = [
  ['single room', () => { s().setMix(mix); finish(); return sheet()[0]; }],
  ['plan room', () => { s().setMix(mix); finish(); s().convertToPlan(); finish(); return sheet()[0]; }],
  ['room in a pattern group', () => grouped().find((r) => r.grouped && r.layout.regions?.length)!],
  // A post through the border and one through the rug: one tile can give two pieces.
  ['room with posts', () => {
    s().setMix(mix);
    const { width: w, height: h } = s().room;
    const post = (x: number, y: number, a: number, b: number) => ({ vertices: [{ x, y }, { x: x + a, y }, { x: x + a, y: y + b }, { x, y: y + b }] });
    store.setState({ room: { ...s().room, shape: { boundary: post(0, 0, w, h), holes: [post(700, 20, 60, 30), post(2 * FT + 300, 3 * FT + 300, 20, 400)] } } });
    finish();
    return sheet()[0];
  }],
];

describe('one letter per cut (R1)', () => {
  for (const [name, make] of scenes) {
    it(`${name}: the pieces per letter are the engine's cuts, and no letter is used twice`, () => {
      const r = make();
      expect(r.layout.regions!.map((x) => x.id)).toEqual(['border', 'inlay', 'frame']);
      for (const [i, x] of lists(r).entries()) {
        const { result, tileConfig } = r.layout.regions![i];
        const pieces = cutPieces(result, tileConfig);
        expect(x.groups.reduce((n, g) => n + g.count, 0)).toBe(pieces.length);
        expect(new Set(x.groups.flatMap((g) => g.pieces.map((p) => p.tileId))).size).toBe(result.cutTileCount);
        expect(result.cutTileCount).toBeGreaterThan(0);
        expect(x.labelOf.size).toBe(pieces.length);
      }
      const letters = [...r.cuts.groups, ...lists(r).flatMap((x) => x.groups)].map((g) => g.label);
      expect(new Set(letters.map((l) => l.toLowerCase())).size).toBe(letters.length);
      expect(letters.filter((l) => /^[bfr][1-9]\d*$/.test(l)).length).toBe(letters.length - r.cuts.groups.length);
      expect(r.cuts.groups.every((g) => /^[A-Z]+$/.test(g.label))).toBe(true);
    });
  }

  it('the posts do split a tile, so pieces and tiles differ', () => {
    const r = scenes[3][1]();
    expect(lists(r).some((x) => x.pieces > x.tiles)).toBe(true);
  });

  it('the field keeps its letters and its signature', () => {
    for (const [, make] of scenes.slice(0, 2)) {
      const rows = floorJob(make(), Boolean(s().plan), {}, 10, s().system).rows;
      expect(rows.map((x) => x.id + x.count).join(' ')).toBe(BEFORE.letters);
      expect(cutListSignature(rows)).toBe(BEFORE.sig);
      store.setState(initial, true);
    }
  });

  it('names the hand or size a cut is from', () => {
    const chevron = { width: 400, height: 100, grout: 3, pattern: 'chevron' as const };
    expect([0, 1].map((part) => cutTileName({ part }, chevron))).toEqual(['Left', 'Right']);
    expect(cutTileName({ variant: 1 }, { ...chevron, pattern: 'checkerboard' })).toBe('Dark');
    expect(cutTileName({}, { ...chevron, pattern: 'grid' })).toBe('');
  });
});

describe('Job mode (R3)', () => {
  const make = (i: number) => floorJob(scenes[i][1](), Boolean(s().plan), {}, 10, s().system);

  for (const [i, [name]] of scenes.entries()) {
    it(`${name}: a row per letter, lighting exactly its pieces`, () => {
      const job = make(i);
      expect(job.regions.map((g) => g.name)).toEqual(['Border', 'Rug', 'Rug frame']);
      for (const row of [...job.rows, ...job.regions.flatMap((g) => g.rows)]) {
        expect(row.pieces).toHaveLength(row.count);
        for (const p of row.pieces) expect(job.drawing.tiles).toContain(p.poly);
      }
      const { layout } = job.floor!.room;
      const all = [layout, ...layout.regions!.map((x) => x.result)].reduce((n, l) => n + l.fullTileCount + l.cutTileCount, 0);
      expect(job.order.placed.all).toBe(all);
      expect(job.order.placed.field + job.order.regions.reduce((n, g) => n + g.placed, 0)).toBe(all);
    });
  }

  it('ticks saved before 034 still apply; a new rug tile refuses the rug’s only', () => {
    const before = make(0);
    const saved = { sig: BEFORE.sig, ticks: { A: 5, C: 1 } };
    expect(resolveTicks(saved, cutListSignature(before.rows))).toEqual({ stale: false, ticks: saved.ticks });
    const sigs = new Map(before.regions.map((g) => [g.id, cutListSignature(g.rows)]));
    s().setMix({ ...mix, inlay: { ...mix.inlay!, tile: { width: 5 * IN, height: 5 * IN, pattern: 'grid' } } });
    finish();
    const after = floorJob(sheet()[0], false, {}, 10, s().system);
    expect(resolveTicks(saved, cutListSignature(after.rows)).stale).toBe(false);
    const stale = after.regions.filter((g) => resolveTicks({ sig: sigs.get(g.id)!, ticks: { x: 1 } }, cutListSignature(g.rows)).stale);
    expect(stale.map((g) => g.id)).toEqual(['inlay']);
  });

  it('progress adds the products up; a refused one counts none of its own', () => {
    const rows = [{ id: 'A', count: 5 }];
    expect(tally([{ rows, ticks: { A: 2 }, stale: false }, { rows, ticks: {}, stale: true }])).toEqual({ done: 2, total: 10, stale: false });
    expect(tally([{ rows, ticks: {}, stale: true }, { rows: [], ticks: {}, stale: false }]).stale).toBe(true);
    expect(tally([{ rows: [], ticks: {}, stale: false }]).stale).toBe(false);
  });

  it('a region’s ticks go with the project, and with it when it is deleted (030)', () => {
    const data = new Map<string, string>();
    const store = {
      get length() { return data.size; },
      key: (i: number) => [...data.keys()][i] ?? null,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    } as unknown as Storage;
    const at = (id: string, scope: string) => ticksKey({ id, name: '' }, scope, 'imperial');
    writeTicks(at('local-1', 'floor'), { sig: 'f', ticks: { A: 1 } }, store);
    writeTicks(at('local-1', 'floor:border'), { sig: 'b', ticks: { b1: 2 } }, store);
    writeTicks(at('local-1', 'room:r1:frame'), { sig: 'r', ticks: { f1: 3 } }, store);
    moveTicks('local-1', 'srv', store);
    expect(readTicks(at('srv', 'floor'), store)?.ticks).toEqual({ A: 1 });
    expect(readTicks(at('srv', 'floor:border'), store)?.ticks).toEqual({ b1: 2 });
    expect(readTicks(at('srv', 'room:r1:frame'), store)?.ticks).toEqual({ f1: 3 });
    expect(data.size).toBe(3);
    removeTicks('srv', store);
    expect(data.size).toBe(0);
  });
});

describe('letters on the sheet’s drawing (R2)', () => {
  const at = (min: number) => {
    const r = scenes[0][1]();
    return { r, ...sheetLetters(r.cuts.groups, lists(r), r.layout.regions, min, 100) };
  };

  it('letters every piece, a mitred corner’s slivers beside the band', () => {
    const { r, letters, left } = at(30);
    expect(left).toEqual([]);
    expect(letters).toHaveLength([r.cuts, ...lists(r)].reduce((n, x) => n + x.pieces, 0));
    expect(letters.every((l) => l.size >= 30)).toBe(true);
    const off = letters.filter((l) => l.from);
    expect(off.length).toBeGreaterThan(0);
    const { width: w, height: h } = r.room;
    for (const l of off.filter((x) => x.label.startsWith('b'))) expect(l.at.x < 0 || l.at.y < 0 || l.at.x > w || l.at.y > h).toBe(true);
  });

  it('too small to stand apart: some are left out and it says where; the field’s never are', () => {
    const { r, letters, left } = at(90);
    expect(left).toContain('Rug');
    expect(letters.filter((l) => /^[A-Z]/.test(l.label))).toHaveLength(r.cuts.pieces);
  });

  it('no letter it moves or adds covers a field letter', () => {
    for (const [, make] of scenes) {
      const r = make();
      for (const min of [30, 45, 60]) {
        const { letters } = sheetLetters(r.cuts.groups, lists(r), r.layout.regions, min, min * 1.9);
        const wide = (l: { size: number; label: string }) => l.size * 0.65 * l.label.length;
        const field = letters.filter((l) => /^[A-Z]/.test(l.label));
        for (const l of letters.filter((x) => x.from)) {
          expect(field.filter((f) => Math.abs(f.at.x - l.at.x) < (wide(f) + wide(l)) / 2 && Math.abs(f.at.y - l.at.y) < (f.size + l.size) * 0.45).map((f) => f.label)).toEqual([]);
        }
        // The frame's and border's letters are all somewhere.
        if (min === 30) for (const x of lists(r)) if (x.id !== 'inlay') for (const g of x.groups) expect(letters.some((l) => l.label === g.label)).toBe(true);
      }
      store.setState(initial, true);
    }
  });
});
