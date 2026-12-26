import { beforeEach, expect, it } from 'vitest';
import { estimateJob, jobNow } from '../src/ai/job';
import { floorJob } from '../src/components/Job/useJobData';
import { sheetRooms } from '../src/components/Print/SetOutSheet';
import { newKeepOut, offFloor, snap, within } from '../src/store/heat';
import { roomHeat, showerCondition } from '../src/utils/heat';
import { defaultPlanShower } from '../src/store/planFeatures';
import { FT, IN, L_ROOM, layAll, reset, s, twoRooms } from './helpers041';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';

// 044 — the panel, the sheet, Job mode and the brief say one thing.
beforeEach(reset);
const box = (kind: 'tub' | 'vanity', x: number, y: number, w: number, h: number) => ({ kind, x: x * IN, y: y * IN, width: w * IN, height: h * IN });
const FIXTURES = [box('tub', 0, 0, 60, 30), box('vanity', 48, 99, 48, 21)];
const job = () => {
  const { rooms, isPlan } = sheetRooms(s(), false, null);
  return { room: rooms[0], job: floorJob(rooms[0], isPlan, {}, 10, s().system) };
};

it('on the sheet and in Job mode, in both units, and in the brief', () => {
  store.setState({ room: { width: 8 * FT, height: 10 * FT } });
  layAll();
  expect(job().room.heat).toBeUndefined();
  expect('heat' in job().job).toBe(false);
  s().setHeat({ system: 'cable-warmup', keepOuts: FIXTURES });
  const h = job().job.heat!;
  expect(h.heated).toBe('50.0 ft² heated of 80.0 ft² of floor; 30.0 ft² stays unheated');
  expect(h.load).toBe('655 W, 5.5 A at 120 V');
  expect(h.zone).toBe('54.6 ft² of 80.0 ft² is clear for heating');
  expect(h.picks).toEqual(['1 × NADCM-C-120-655: 50.0 ft², 655 W']);
  expect(JSON.stringify(estimateJob() ?? jobNow())).toContain('655 W');
  s().setSystem('metric');
  expect(job().job.heat!.heated).toBe('4.65 m² heated of 7.43 m² of floor; 2.79 m² stays unheated');
});

it('says why there is none', () => {
  store.setState({ room: { width: 2 * FT, height: 2 * FT } });
  layAll();
  s().setHeat({ system: 'cable-warmup' });
  expect(job().job.heat).toMatchObject({ heated: null, load: null, picks: [], notes: [expect.stringContaining('the smallest is 5.0 ft²')] });
  s().setHeat({ system: 'own-mat' });
  expect(job().job.heat!.notes[0]).toContain('Type the area and watts');
  s().setHeat({ keepOuts: [{ kind: 'other', x: 0, y: 0, width: 2 * FT, height: 2 * FT }] });
  s().setHeat({ system: 'mesh-nuheat' });
  expect(job().job.heat!.notes[0]).toContain('Nothing is left to heat');
  reset();
  s().makeShowerFloor();
  s().setHeat({});
  layAll();
  expect(job().job.heat!.notes[0]).toContain('sloped shower');
  expect(showerCondition('own-cable')).toBeNull();
});

it('the curb of a shower next door is taken off this room’s floor', () => {
  twoRooms();
  const [a, b] = s().plan!.rooms;
  s().setActiveRoom(b.id);
  const sh = defaultPlanShower(s().plan!, s().derived!.rooms.get(b.id)!, s().room, s().roomOrigins[b.id], 'imperial');
  s().setShower(sh);
  // Wide enough to come out of the wall between them, on to the first room's floor.
  s().setCurbTile({ on: true, width: 300 });
  s().setActiveRoom(a.id);
  s().setHeat({ system: 'cable-warmup' });
  layAll();
  const at = () => roomHeat(s(), s().room, a.id, s().roomOrigins[a.id])!.zone.areaMm2;
  const withCurb = at();
  s().setActiveRoom(b.id);
  s().setCurbTile({ on: false });
  s().setActiveRoom(a.id);
  layAll();
  expect(withCurb).toBeLessThan(at() - 10000);
});

it('a new keep-out goes to a free corner of the floor, and a dragged one takes hold of the walls', () => {
  const room = { width: 8 * FT, height: 10 * FT };
  const tub = newKeepOut('tub', room, 'imperial');
  expect(tub).toMatchObject({ x: 0, y: 0, width: 60 * IN });
  const v = newKeepOut('vanity', room, 'imperial', [tub]);
  expect([v.x, v.y]).toEqual([room.width - v.width, room.height - v.height]); // top right is under the tub's end
  // An L: its low right corner is not floor.
  const corners = ['tub', 'tub', 'tub'] as const;
  const got = corners.reduce<ReturnType<typeof newKeepOut>[]>((o, k) => [...o, newKeepOut(k, L_ROOM, 'imperial', o)], []);
  expect(got.map((k) => [Math.round(k.x / FT), Math.round(k.y / FT)])).not.toContainEqual([7, 8]);
  expect(snap({ ...v, x: 20, y: 500 }, room, [], 50)).toMatchObject({ x: 0, y: 500 });
  expect(snap({ ...v, width: 24 * IN, x: tub.width + 30, y: 10 }, room, [tub], 50)).toMatchObject({ x: tub.width, y: 0 });
  expect([offFloor(v, room), offFloor(v, { width: 8 * FT, height: 6 * FT })]).toEqual([false, true]);
  expect(within({ ...v, x: -900, y: 99999 }, room)).toMatchObject({ x: 0, y: room.height - v.height });
});
