import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_OPTIMIZATION_CONFIG, cutPieces, groupFrame, optimize, optimizeGroup, toLayoutRoom, withMix, type LayoutResult, type RoomMix } from '@tileflow/geometry';
import { layoutRoom, useTileFlowStore as store } from '../src/store/tileFlowStore';
import { cutTileName, regionCutLists } from '../src/hooks/useCutList';
import { sheetRooms, type SheetRoom } from '../src/components/Print/SetOutSheet';
import { floorJob } from '../src/components/Job/useJobData';
import { cutListSignature } from '../src/components/Job/ticks';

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
      const rows = floorJob(make(), Boolean(s().plan), {}, 10).rows;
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
