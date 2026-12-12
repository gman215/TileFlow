import { afterEach, beforeEach, expect, it } from 'vitest';
import { applyProject, projectPayload } from '../src/hooks/useProjectActions';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { useOrderStore, EMPTY_ORDER } from '../src/store/orderStore';
import {
  markPending,
  markSynced,
  memoryKV,
  parseRecord,
  payloadKey,
  readRecord,
  setStorage,
  shouldSync,
  statusOf,
  withPayload,
  writeRecord,
  type LocalRecord,
} from '../src/offline/localProject';

const initialState = store.getState();

beforeEach(() => {
  store.setState(initialState, true);
  setStorage(memoryKV());
});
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
  expect(ok).toMatchObject({ projectId: 'p', syncedKey: null, pending: false });
});

it('says local, synced or waiting — and only sends updates of existing projects', () => {
  const payload = projectPayload();
  const local: LocalRecord = withPayload(null, payload, null, 1);
  expect(statusOf(null)).toBe('none');
  expect(statusOf(local)).toBe('local');
  const synced = { ...withPayload(null, payload, 'p', 1), syncedKey: payloadKey(payload) };
  expect(statusOf(synced)).toBe('synced');
  // An edit after a sync is only on this device until it is saved.
  const edited = withPayload(synced, { ...payload, name: 'Renamed' }, 'p', 2);
  expect(statusOf(edited)).toBe('local');
  const waiting = { ...edited, pending: true };
  expect(statusOf(waiting)).toBe('pending');
  expect(shouldSync(waiting, true)).toBe(true);
  expect(shouldSync(waiting, false)).toBe(false);
  // Never created on the server: never sent by itself (Create is the user's).
  expect(shouldSync({ ...local, pending: true }, true)).toBe(false);
  // Another project's bookkeeping does not carry over.
  expect(withPayload(waiting, payload, 'q', 3)).toMatchObject({ syncedKey: null, pending: false });
});

it('marks a Save made offline as waiting, and a Save that reached the server as synced', async () => {
  const payload = projectPayload();
  await markPending(payload, 'p');
  expect(statusOf(await readRecord())).toBe('pending');
  await markSynced(payload, 'p');
  const rec = await readRecord();
  expect(statusOf(rec)).toBe('synced');
  expect(rec!.pending).toBe(false);
  await markPending(payload, null);
  expect(statusOf(await readRecord())).toBe('local');
});

it('round-trips through the storage adapter as plain data', async () => {
  store.getState().loadTemplate('l-kitchen');
  const rec = withPayload(null, projectPayload(), null, 5);
  await writeRecord(rec);
  expect(await readRecord()).toEqual(rec);
});
