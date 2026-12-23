import { afterEach, beforeEach, expect, it } from 'vitest';
import { applyProject, projectPayload } from '../src/hooks/useProjectActions';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { useOrderStore, EMPTY_ORDER } from '../src/store/orderStore';
import {
  asPending,
  asSynced,
  memoryKV,
  newRecord,
  parseRecord,
  payloadKey,
  RECORD_KEY,
  shouldSync,
  statusOf,
} from '../src/offline/localProject';

const initialState = store.getState();

beforeEach(() => store.setState(initialState, true));
afterEach(() => {
  store.setState(initialState, true);
  useOrderStore.getState().load(EMPTY_ORDER);
});

it('opens a stored payload into the same project (plan, walls, name)', () => {
  store.getState().loadTemplate('apartment');
  store.getState().addRun('shower');
  store.setState({ projectName: 'Site visit' });
  const saved = structuredClone(projectPayload());
  const before = payloadKey(saved);

  store.setState(initialState, true);
  expect(payloadKey(projectPayload())).not.toBe(before);
  expect(applyProject({ ...saved, id: null }).ok).toBe(true);
  expect(payloadKey(projectPayload())).toBe(before);
  expect(store.getState().projectName).toBe('Site visit');
  expect(store.getState().projectId).toBeNull();
});

it('opens a single-room payload', () => {
  store.getState().setRoomWidthMM(3210);
  store.getState().setRoomHeightMM(2100);
  const saved = structuredClone(projectPayload());
  store.setState(initialState, true);
  expect(applyProject({ ...saved, id: 'abc' }).ok).toBe(true);
  expect(store.getState().room.width).toBe(3210);
  expect(store.getState().projectId).toBe('abc');
});

it('refuses a plan from a newer version, changing nothing', () => {
  store.getState().loadTemplate('apartment');
  const saved = structuredClone(projectPayload()) as any;
  saved.plan.version = 99;
  const plan = store.getState().plan;
  expect(applyProject({ ...saved, id: null }).ok).toBe(false);
  expect(store.getState().plan).toBe(plan);
});

it('ignores a stored record that is not one', () => {
  expect(parseRecord(null)).toBeNull();
  expect(parseRecord({ v: 2, payload: { name: 'x', room: null }, projectId: null, savedAt: 1 })).toBeNull();
  expect(parseRecord({ v: 1, payload: { name: 3 }, projectId: null, savedAt: 1 })).toBeNull();
  expect(parseRecord({ v: 1, payload: { name: 'x', room: { width: 'w' } }, projectId: null, savedAt: 1 })).toBeNull();
  expect(parseRecord({ v: 1, payload: { name: 'x', room: null }, projectId: 7, savedAt: 1 })).toBeNull();
  const ok = parseRecord({ v: 1, payload: { name: 'x', room: null }, projectId: 'p', savedAt: 1, pending: 'yes' });
  expect(ok).toMatchObject({ projectId: 'p', syncedKey: null, pending: false, localId: null, untouched: false });
});

it('says local, synced or waiting — and only sends updates of existing projects', () => {
  const payload = projectPayload();
  const local = newRecord(payload, 1);
  expect(statusOf(null)).toBe('none');
  expect(statusOf(local)).toBe('local');
  const synced = asSynced(local, 'p', payloadKey(payload));
  expect(statusOf(synced)).toBe('synced');
  // An edit after a sync is only on this device until it is saved.
  const edited = { ...synced, payload: { ...payload, name: 'Renamed' } };
  expect(statusOf(edited)).toBe('local');
  const waiting = asPending(edited);
  expect(statusOf(waiting)).toBe('pending');
  expect(shouldSync(waiting, true)).toBe(true);
  expect(shouldSync(waiting, false)).toBe(false);
  expect(asSynced(waiting, 'p', payloadKey(waiting.payload))).toMatchObject({ pending: false });
  // Never created on the server: never sent by itself.
  expect(shouldSync({ ...local, pending: true }, true)).toBe(false);
  expect(asPending(local).pending).toBe(false);
});

it('round-trips through the storage adapter as plain data; a refused write changes nothing', async () => {
  store.getState().loadTemplate('l-kitchen');
  const rec = newRecord(projectPayload(), 5);
  const kv = memoryKV();
  expect(await kv.write([[RECORD_KEY, rec]])).toBe(true);
  expect(parseRecord(await kv.get(RECORD_KEY))).toEqual(rec);
  expect(await kv.write([['a', 1]], [RECORD_KEY], { key: RECORD_KEY, ok: () => false })).toBe(false);
  expect(await kv.get('a')).toBeUndefined();
  expect(parseRecord(await kv.get(RECORD_KEY))).toEqual(rec);
});
