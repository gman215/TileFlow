import { afterEach, beforeEach, expect, it } from 'vitest';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { applyProject, projectPayload } from '../src/hooks/useProjectActions';
import { validShower } from '../src/utils/shower';
import { effectiveSetOut } from '../src/store/shower';

// 016 T4 — the shower on the room: one undo step per edit, kept through outline edits, saved and loaded.
const IN = 25.4;
const initial = store.getState();
beforeEach(() => store.setState(initial, true));
afterEach(() => store.setState(initial, true));

it('Shower floor: 60 × 36 in, a centre drain on a joint, one undo step', () => {
  store.getState().makeShowerFloor();
  const s = store.getState();
  expect(s.room.width / IN).toBeCloseTo(60, 9);
  expect(s.room.height / IN).toBeCloseTo(36, 9);
  expect(s.room.shower?.drain).toMatchObject({ kind: 'centre', at: { x: 30 * IN, y: 18 * IN }, setOut: 'joint' });
  // the grate on a joint is 011's anchor + Centre a joint
  expect(s.room.anchor).toEqual({ kind: 'point', at: { x: 30 * IN, y: 18 * IN } });
  expect(s.alignment).toBe('center-grout');
  s.undoShape();
  expect(store.getState().room.shower).toBeUndefined();
  expect(store.getState().room.width).toBe(initial.room.width);
});

it('moving the drain moves its anchor, in one step; a free grate leaves the anchor alone', () => {
  store.getState().makeShowerFloor();
  store.getState().moveDrain({ x: 20 * IN, y: 18 * IN });
  expect(store.getState().room.anchor?.at).toEqual({ x: 20 * IN, y: 18 * IN });
  store.getState().undoShape();
  expect(store.getState().room.anchor?.at).toEqual({ x: 30 * IN, y: 18 * IN });
  const sh = store.getState().room.shower!;
  store.getState().setShower({ ...sh, drain: { ...sh.drain, setOut: 'free' } as typeof sh.drain });
  expect(store.getState().room.anchor).toBeUndefined();
});

it('outline edits keep the shower; a drawn outline shifted by normalising moves a centre drain with it', () => {
  store.getState().makeShowerFloor();
  store.getState().resizeRoomRect(72 * IN, 36 * IN);
  expect(store.getState().room.shower).toBeDefined();
  // As an outline, drag the top-left corner 10 in further left: the floor shifts right by 10 in.
  store.getState().setRoomShape({ boundary: { vertices: [{ x: 0, y: 0 }, { x: 72 * IN, y: 0 }, { x: 72 * IN, y: 36 * IN }, { x: 0, y: 36 * IN }] }, holes: [] });
  expect(store.getState().room.shower).toBeDefined();
  store.getState().moveShapeVertex(0, 0, { x: -10 * IN, y: 0 });
  const d = store.getState().room.shower!.drain;
  expect(d.kind === 'centre' && d.at.x / IN).toBeCloseTo(40, 6);
  store.getState().resetToRect();
  expect(store.getState().room.shower).toBeDefined();
  store.getState().setShower(null);
  expect(store.getState().room.shower).toBeUndefined();
});

it('the payload carries the shower; loading it restores it, and an old project opens flat', () => {
  store.getState().makeShowerFloor();
  const p = projectPayload();
  expect(p.room.shower).toEqual(store.getState().room.shower);
  const shower = p.room.shower;
  store.setState(initial, true);
  const dto = { id: 'p1', name: 'Shower', room: { ...p.room }, tileConfig: { ...p.tileConfig }, plan: null, walls: null } as Parameters<typeof applyProject>[0];
  expect(applyProject(dto).ok).toBe(true);
  expect(store.getState().room.shower).toEqual(shower);
  // A project saved before 016 has no shower field: the floor is flat, even over a shower that was open.
  const { shower: _s, ...oldRoom } = p.room;
  expect(applyProject({ ...dto, room: oldRoom } as Parameters<typeof applyProject>[0]).ok).toBe(true);
  expect(store.getState().room.shower).toBeUndefined();
});

it('validShower keeps well-formed showers only', () => {
  const good = { drain: { kind: 'linear', wall: 3, offset: 0, length: 800, width: 60 }, slope: 1 / 48, curb: null };
  expect(validShower(good)).toEqual(good);
  expect(validShower({ ...good, slope: 1 })).toBeNull();
  expect(validShower({ ...good, drain: { kind: 'round' } })).toBeNull();
  expect(validShower('x')).toBeNull();
  expect(validShower({ drain: { kind: 'centre', at: { x: 1, y: 2 }, size: 100 }, slope: 1 / 48, curb: { wall: 2, height: 100 } })?.drain).toMatchObject({ setOut: 'free' });
});

it('a step-4 card that moves the layout off the drain makes the grate free; moving the drain then keeps the card', () => {
  store.getState().makeShowerFloor();
  expect(effectiveSetOut(store.getState().room, store.getState().alignment)).toBe('joint');
  // "Least waste" (step 4) — the anchor stays, the alignment changes.
  store.getState().setAlignment('optimize');
  expect(effectiveSetOut(store.getState().room, store.getState().alignment)).toBe('free');
  store.getState().moveDrain({ x: 20 * IN, y: 18 * IN });
  expect(store.getState().alignment).toBe('optimize');
  expect(store.getState().room.shower!.drain).toMatchObject({ setOut: 'free' });
  // A card anchored elsewhere: free too.
  store.getState().setShower({ ...store.getState().room.shower!, drain: { ...store.getState().room.shower!.drain, setOut: 'tile' } as never });
  expect(effectiveSetOut(store.getState().room, store.getState().alignment)).toBe('tile');
  store.getState().setLayoutAnchor({ kind: 'point', at: { x: 5 * IN, y: 5 * IN } });
  expect(effectiveSetOut(store.getState().room, store.getState().alignment)).toBe('free');
});
