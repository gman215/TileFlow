import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectPayload } from '../src/hooks/useProjectActions';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { EMPTY_ORDER, useOrderStore } from '../src/store/orderStore';
import { useProposalStore } from '../src/store/proposalStore';
import { usePriceListStore } from '../src/store/priceListStore';
import { EMPTY_PRICE_LIST } from '../src/components/Proposal/priceList';
import { EMPTY_DRAFT } from '../src/components/Proposal/types';
import { memoryKV, projectKey, RECORD_KEY, setStorage, useLocalStore, type KV, type LocalRecord } from '../src/offline/localProject';
import { forgetPage, keep, newProject, openProject, saveCopy, saveProject, startProjects, useProjects } from '../src/offline/projects';
import { parseFile, toFile } from '../src/offline/projectFile';

// 036 R5 — a proposal from a newer version survives every way this one saves a project.

const initialState = store.getState();
const newer = {
  ...EMPTY_DRAFT,
  notes: 'from next month',
  options: [
    {
      id: 'oa', name: 'A', note: '', capturedAt: '2026-12-12T10:00:00.000Z', geometrySig: 'f:room:6000000', pictures: { plan: null, walls: [] }, prices: { tile: {}, labour: 40 },
      surfaces: [{ id: 'room', kind: 'floor', name: 'Floor', areaMm2: 6e6, tile: { width: 300, height: 600, grout: 3, pattern: 'grid' }, product: '300x600', look: { color: '#F2EFE9', grout: '#8E8C88' }, placed: 42, orders: [47], perBox: null, boxes: null, wastePct: 7, heated: true }],
    },
  ],
};
let kv: KV;
const s = () => store.getState();
const stored = async (key: string) => ((await kv.get(key)) as LocalRecord).payload.proposal;
const id = () => useLocalStore.getState().localId!;

async function visit() {
  store.setState(initialState, true);
  useOrderStore.getState().load(EMPTY_ORDER);
  useProposalStore.getState().reset();
  forgetPage();
  await startProjects();
}

beforeEach(async () => {
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', vi.fn(async () => new Response('none', { status: 404, headers: { 'content-type': 'text/plain' } })));
  kv = memoryKV();
  setStorage(kv);
  await visit();
  // What a newer version left on this device.
  await newProject();
  s().setProjectName('Quoted');
  s().setRoomWidthMM(3000);
  await keep();
  const rec = (await kv.get(projectKey(id()))) as LocalRecord;
  const next = { ...rec, payload: { ...rec.payload, proposal: newer as never } };
  await kv.write([[projectKey(id()), next], [RECORD_KEY, next]]);
  await visit();
});
afterEach(() => {
  vi.unstubAllGlobals();
  store.setState(initialState, true);
  useProposalStore.getState().reset();
});

describe('a proposal this version cannot read', () => {
  it('is untouched by opening the project, by an edit, and by the next visit', async () => {
    expect(s().projectName).toBe('Quoted');
    expect(useProposalStore.getState().options).toEqual([]);
    expect(await stored(RECORD_KEY)).toEqual(newer);
    s().setRoomWidthMM(3500);
    // Prices typed elsewhere copy themselves into the draft: still not over it.
    usePriceListStore.getState().set({ ...EMPTY_PRICE_LIST, labour: { floor: 9 } });
    await keep();
    expect(await stored(RECORD_KEY)).toEqual(newer);
    expect(await stored(projectKey(id()))).toEqual(newer);
    await visit();
    expect(s().room.width).toBe(3500);
    expect(await stored(projectKey(id()))).toEqual(newer);
  });

  it('goes with a copy and comes back after another project, which gets none of it', async () => {
    const first = id();
    await saveCopy();
    expect(id()).not.toBe(first);
    expect(await stored(projectKey(id()))).toEqual(newer);
    await newProject();
    expect(projectPayload().proposal).toBeNull();
    s().setRoomWidthMM(4000);
    await keep();
    expect(await stored(projectKey(id()))).toBeNull();
    await openProject({ localId: first });
    await keep();
    expect(await stored(projectKey(first))).toEqual(newer);
  });

  it('is sent to the server as it is; a refusal says to reload and changes nothing', async () => {
    const sent: any[] = [];
    let status = 201;
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit = {}) => {
      const body = JSON.parse(String(init.body));
      sent.push(body);
      return new Response(JSON.stringify(status === 201 ? { ...body, id: 'srv1' } : { error: 'Validation error', details: [{ path: ['proposal'], message: 'Unrecognized key' }] }), { status, headers: { 'content-type': 'application/json' } });
    });
    await saveProject();
    expect(sent[0].proposal).toEqual(newer);
    expect(useLocalStore.getState().status).toBe('synced');
    status = 400;
    s().setRoomWidthMM(3600);
    await saveProject();
    expect(useProjects.getState().message).toMatchObject({ kind: 'error', text: expect.stringMatching(/newer version.*reload/i) });
    expect(await stored(projectKey(id()))).toEqual(newer);
  });

  it('is in an exported file, which this version then refuses by name', async () => {
    const r = await parseFile(toFile(projectPayload()));
    expect(JSON.parse(toFile(projectPayload())).project.proposal).toEqual(newer);
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/proposal.*Reload/) });
  });
});
