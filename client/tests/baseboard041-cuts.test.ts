import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Baseboard } from '@tileflow/geometry';
import { cutListSignature } from '../src/components/Job/ticks';
import { fieldName, floorJob, jobSections } from '../src/components/Job/useJobData';
import { blockHeight, wallPages } from '../src/components/Print/BasePages';
import { sheetRooms } from '../src/components/Print/SetOutSheet';
import { baseCutList, baseRows } from '../src/utils/baseboard';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { FT, IN, L_ROOM, layAll, reset, s, twoRooms } from './helpers041';
import { setUp as setUp037 } from './helpers037';

// 041 R4, R5 — the baseboard's cuts, its ticks and its pages.

const OWN: Baseboard = { on: true, height: 4 * IN, source: 'own', tile: { width: 12 * IN, height: 3 * IN }, corner: 'mitre' };
const job = (i = 0) => {
  const st = s();
  return floorJob(sheetRooms(st, true, null).rooms[i], !!st.plan, st.boxSizes, 10, st.system);
};
beforeEach(() => reset());
afterAll(reset);

describe('cuts', () => {
  it('has letters of its own, a section and ticks of its own; the floor’s are untouched', () => {
    store.setState({ room: L_ROOM, tileConfig: { width: 12 * IN, height: 24 * IN, grout: IN / 8, pattern: 'grid' } });
    layAll();
    const before = job();
    s().setBaseboard(OWN);
    layAll();
    const now = job();
    expect(now.rows).toEqual(before.rows);
    expect(cutListSignature(now.rows)).toBe(cutListSignature(before.rows));
    expect([before.regions.length, now.regions.map((g) => g.id), fieldName(now)]).toEqual([0, ['base'], 'Floor']);
    const base = jobSections(now)[1];
    expect(base.rows.map((r) => r.id)).toEqual(base.rows.map((_, i) => `s${i + 1}`));
    const laid = s().layout!.base!;
    expect(base.rows.reduce((a, r) => a + r.count, 0)).toBe(laid.result.tiles.filter((t) => !t.isFull).length);
    // The L's one outside corner: two mitred ends, one on each wall.
    expect(base.rows.filter((r) => r.mitre).reduce((a, r) => a + r.count, 0)).toBe(2);
    for (const r of base.rows) expect([r.pieces.length, /^wall W\d/.test(r.walls!)]).toEqual([r.count, true]);
  });

  it('a mitre on the other end is another cut to the ticks', () => {
    const row = { id: 's1', kind: 'angled', width: 200, height: 75, count: 1 };
    expect(cutListSignature([{ ...row, mitre: 'left' }])).not.toBe(cutListSignature([{ ...row, mitre: 'right' }]));
  });

  it('beside a border and rug the floor is still its field', () => {
    setUp037('border and rug');
    s().setBaseboard(OWN);
    layAll();
    expect([fieldName(job()), job().regions.map((g) => g.id)]).toEqual(['Field', ['border', 'inlay', 'frame', 'base']]);
  });

  it('keeps the box line when the strips come from the floor tile', () => {
    store.setState({ room: { width: 10 * FT, height: 12 * FT }, tileConfig: { width: 12 * IN, height: 24 * IN, grout: IN / 8, pattern: 'grid' }, boxSizes: { '304.8x609.6': 8 } });
    s().setBaseboard({ ...OWN, source: 'floor' });
    layAll();
    const o = job().order;
    expect(o.box!.boxes).toBe(Math.ceil(o.order / 8));
    expect(o.regions[0]).toMatchObject({ name: 'Baseboard', joined: true });
  });
});

describe('wall by wall', () => {
  it('lists every piece once, left to right, with its cut’s letter', () => {
    store.setState({ room: L_ROOM, tileConfig: { width: 12 * IN, height: 24 * IN, grout: IN / 8, pattern: 'grid' } });
    s().setBaseboard({ ...OWN, skip: [2], openings: [{ wall: 0, width: 32 * IN }] });
    layAll();
    const list = baseCutList(s().layout!.base, 'imperial', false)!;
    const rows = baseRows(list, 'imperial', false);
    expect(rows.map((r) => r.name)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `wall W${n}`));
    expect(rows[0].parts).toHaveLength(2);
    expect(rows[2]).toMatchObject({ parts: [], note: 'none here' });
    const pieces = rows.flatMap((r) => r.parts.flatMap((p) => p.pieces));
    expect(pieces).toHaveLength(list.base.result.tiles.length);
    expect(pieces.every((p) => p.full === (p.label === ''))).toBe(true);
    for (const g of list.groups) expect(pieces.filter((p) => p.label === g.label)).toHaveLength(g.count);
    // The text says what the pieces are.
    const said = rows.flatMap((r) => r.parts).flatMap((p) => p.text.split(', ')).reduce((a, t) => a + (/^(\d+) ×/.test(t) ? parseInt(t, 10) : 1), 0);
    expect(said).toBe(pieces.length);
  });

  it('names a plan room’s walls as the plan does', () => {
    twoRooms();
    s().setBaseboard(OWN);
    layAll();
    const names = job().base!.rows.map((r) => r.name);
    expect(names).toHaveLength(4);
    for (const n of names) expect(n).toMatch(/^wall W[1-7]$/);
    expect(new Set(names).size).toBe(4);
    // The door is on one of them, in two parts.
    expect(job().base!.rows.filter((r) => r.parts.length === 2)).toHaveLength(1);
  });

  it('goes on to more pages, every wall on one of them and none past its foot', () => {
    // A comb: forty short walls.
    const v = Array.from({ length: 20 }, (_, i) => ({ x: i * 600, y: Math.floor((i + 1) / 2) % 2 ? 0 : 500 }));
    store.setState({ room: { width: 11400, height: 4000, shape: { boundary: { vertices: [...v, { x: 11400, y: 4000 }, { x: 0, y: 4000 }] }, holes: [] } } as never });
    s().setBaseboard(OWN);
    layAll();
    const list = baseCutList(s().layout!.base, 'imperial', false)!;
    const rows = baseRows(list, 'imperial', false);
    const pages = wallPages(rows, 170, 260, 175);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flat()).toEqual(rows);
    pages.forEach((p, i) => expect(p.reduce((a, r) => a + blockHeight(r, i ? 260 : 170), 0)).toBeLessThanOrEqual(175));
  });
});
