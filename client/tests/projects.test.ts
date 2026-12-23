import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectPayload } from '../src/hooks/useProjectActions';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { useOrderStore, EMPTY_ORDER } from '../src/store/orderStore';
import { useProposalStore } from '../src/store/proposalStore';
import { memoryKV, payloadKey, RECORD_KEY, setStorage, useLocalStore, type KV } from '../src/offline/localProject';
import {
  deleteProject,
  forgetPage,
  keep,
  newProject,
  openImported,
  openProject,
  renameProject,
  saveCopy,
  saveProject,
  sendWaiting,
  startNew,
  startProjects,
  useProjects,
} from '../src/offline/projects';

const initialState = store.getState();
let kv: KV;

const s = () => store.getState();
const list = () => useProjects.getState().devices;
const names = () => list().map((d) => d.name).sort();
const message = () => useProjects.getState().message;
const byName = (n: string) => list().find((d) => d.name === n)!;
const online = (onLine: boolean) => vi.stubGlobal('navigator', { onLine });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
/** The live site: every project route is the host's own 404. */
const noBackend = () => vi.stubGlobal('fetch', vi.fn(async () => new Response('The page could not be found', { status: 404, headers: { 'content-type': 'text/plain' } })));

/** A small working server, with the calls it got. */
function backend() {
  const db = new Map<string, any>();
  const calls: string[] = [];
  let n = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const id = url.replace(/\?.*/, '').split('/')[3];
    calls.push(`${method} ${id ?? ''}`.trim());
    if (method === 'POST') {
      const p = { ...JSON.parse(String(init.body)), id: `srv${++n}`, updatedAt: '2026-01-01T00:00:00Z' };
      db.set(p.id, p);
      return json(201, p);
    }
    if (!id) return json(200, [...db.values()]);
    if (!db.has(id)) return json(404, { error: 'Project not found' });
    if (method === 'PUT') db.set(id, { ...db.get(id), ...JSON.parse(String(init.body)) });
    return json(200, db.get(id));
  });
  return { db, calls };
}

/** A new visit: the same storage, a new page. */
async function reload() {
  store.setState(initialState, true);
  useOrderStore.getState().load(EMPTY_ORDER);
  useProposalStore.getState().reset();
  forgetPage();
  await startProjects();
}

beforeEach(async () => {
  online(true);
  noBackend();
  kv = memoryKV();
  setStorage(kv);
  await reload();
});
afterEach(() => {
  vi.unstubAllGlobals();
  store.setState(initialState, true);
  useOrderStore.getState().load(EMPTY_ORDER);
});

async function made(name: string, width: number) {
  await newProject();
  s().setProjectName(name);
  s().setRoomWidthMM(width);
  expect(await keep()).toBe(true);
}

describe('the list on this device', () => {
  it('stores nothing until something is done, and does not list an example only looked at', async () => {
    await keep();
    expect(await kv.get(RECORD_KEY)).toBeUndefined();
    await startNew('Bathroom', () => s().loadTemplate('bathroom'));
    await startNew('Two rooms', () => s().loadTemplate('two-rooms'));
    s().setSystem('metric');
    await keep();
    expect(list()).toEqual([]);
    // It still comes back next time (018), and still counts as untouched.
    await reload();
    expect(s().plan?.rooms).toHaveLength(2);
    expect(useLocalStore.getState().restored).toBe(true);
    await keep();
    expect(list()).toEqual([]);
    s().setPlanTool('select');
    s().addWalls([{ x: 0, y: 9000 }, { x: 4000, y: 9000 }], false, 10);
    await keep();
    expect(names()).toEqual(['Two rooms']);
  });

  it('switches between two projects without mixing them', async () => {
    await made('A', 3000);
    s().addRun('shower');
    useOrderStore.getState().setRoomBuffer('room', 17);
    useProposalStore.getState().patch({ notes: 'for A' });
    s().setMix({ border: { width: 76.2, height: 152.4, rows: 1, corners: 'butt', inset: 0 } });
    await keep();
    const a = payloadKey(projectPayload());
    await made('B', 5000);
    expect(s().wallRuns).toEqual([]);
    const b = payloadKey(projectPayload());
    for (let i = 0; i < 3; i++) {
      expect(await openProject({ localId: byName('A').id })).toBe(true);
      expect(payloadKey(projectPayload())).toBe(a);
      expect(await openProject({ localId: byName('B').id })).toBe(true);
      expect(payloadKey(projectPayload())).toBe(b);
    }
    // Opening is not a change of either.
    const dates = list().map((d) => d.savedAt);
    await openProject({ localId: byName('A').id });
    await keep();
    expect(list().map((d) => d.savedAt)).toEqual(dates);
    await reload();
    expect(payloadKey(projectPayload())).toBe(a);
    expect(names()).toEqual(['A', 'B']);
  });

  it('keeps an edit made just before opening another project', async () => {
    await made('A', 3000);
    await made('B', 5000);
    s().setRoomWidthMM(5555);
    await openProject({ localId: byName('A').id });
    await openProject({ localId: byName('B').id });
    expect(s().room.width).toBe(5555);
  });

  it('never writes an example over the project that was open', async () => {
    const { db } = backend();
    await made('Smith', 3000);
    await saveProject();
    expect(s().projectId).toBe('srv1');
    await startNew('Bathroom', () => s().loadTemplate('bathroom'));
    expect(s().projectId).toBeNull();
    await saveProject();
    expect(db.get('srv1').room.width).toBe(3000);
    expect([...db.values()].map((p) => p.name)).toEqual(['Smith', 'Bathroom']);
  });

  it('uses a name typed before choosing how to start', async () => {
    s().setProjectName('Jones kitchen');
    await keep();
    expect(list()).toEqual([]);
    await startNew('Bathroom', () => s().loadTemplate('bathroom'));
    expect(s().projectName).toBe('Jones kitchen');
  });

  it('keeps an example that was only named, across a visit too', async () => {
    await made('A', 3000);
    await startNew('Bathroom', () => s().loadTemplate('bathroom'));
    s().setProjectName('Miller');
    await keep();
    await reload();
    await openProject({ localId: byName('A').id });
    expect(names()).toEqual(['A', 'Miller']);
    await startNew('Bathroom', () => s().loadTemplate('bathroom'));
    s().setProjectName('Garcia');
    await startNew('Two rooms', () => s().loadTemplate('two-rooms'));
    expect(s().projectName).toBe('Two rooms');
    expect(names()).toEqual(['A', 'Garcia', 'Miller']);
  });

  it('copies, renames and deletes', async () => {
    await made('A', 3000);
    await saveCopy();
    expect(s().projectName).toBe('A copy');
    s().setRoomWidthMM(4000);
    await keep();
    await renameProject(byName('A').id, 'A first');
    await renameProject(byName('A copy').id, '  A second ');
    expect(s().projectName).toBe('A second');
    await openProject({ localId: byName('A first').id });
    expect(s().room.width).toBe(3000);
    expect(s().projectName).toBe('A first');
    // The one that is not open, then the one that is.
    await deleteProject(byName('A second'));
    expect(names()).toEqual(['A first']);
    await deleteProject(byName('A first'));
    expect(list()).toEqual([]);
    expect(s().room.width).toBe(initialState.room.width);
    await keep();
    await reload();
    expect(list()).toEqual([]);
    expect(s().room.width).toBe(initialState.room.width);
  });

  it('keeps job ticks with their project', async () => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) });
    m.set('tileflow.job.v1.unsaved%3AUntitled%20Project.floor.metric', 'ticks');
    m.set('tileflow.job.v1.other.floor.metric', 'x');
    s().setRoomWidthMM(3000);
    await keep();
    const id = list()[0].id;
    expect(m.get(`tileflow.job.v1.${id}.floor.metric`)).toBe('ticks');
    backend();
    await saveProject();
    expect([...m.keys()].filter((k) => k.startsWith('tileflow.job')).sort()).toEqual(['tileflow.job.v1.other.floor.metric', 'tileflow.job.v1.srv1.floor.metric']);
  });
});

describe('the upgrade from 018', () => {
  const old = (width: number, extra = {}) => {
    s().setRoomWidthMM(width);
    s().setProjectName('Old job');
    const payload = structuredClone(projectPayload());
    return { v: 1, payload, projectId: null, savedAt: 1234, syncedKey: null, pending: false, ...extra };
  };

  it('opens and lists the one copy, once', async () => {
    const rec = old(3333);
    await kv.write([[RECORD_KEY, rec]]);
    await reload();
    expect(s().room.width).toBe(3333);
    expect(useLocalStore.getState().restored).toBe(true);
    expect(list()).toMatchObject([{ name: 'Old job', savedAt: 1234 }]);
    // A second tab that started at the same moment still saw the old record.
    await kv.write([[RECORD_KEY, rec]]);
    await reload();
    await keep();
    expect(list()).toHaveLength(1);
    // A cached 018 bundle can still read what is stored now.
    expect(await kv.get(RECORD_KEY)).toMatchObject({ v: 1, projectId: null, payload: { name: 'Old job' } });
  });

  it('sends a Save that was waiting', async () => {
    const { db } = backend();
    db.set('p', { id: 'p', name: 'x' });
    await kv.write([[RECORD_KEY, old(3333, { projectId: 'p', pending: true })]]);
    await reload();
    expect(useLocalStore.getState().status).toBe('pending');
    await sendWaiting();
    expect(db.get('p').room.width).toBe(3333);
    expect(useLocalStore.getState().status).toBe('synced');
  });

  it('lists a project it cannot open rather than writing over it', async () => {
    s().loadTemplate('two-rooms');
    const payload = structuredClone(projectPayload()) as any;
    payload.plan.version = 99;
    payload.name = 'From the future';
    await kv.write([[RECORD_KEY, { v: 1, payload, projectId: null, savedAt: 5, syncedKey: null, pending: false }]]);
    await reload();
    s().setRoomWidthMM(4444);
    await keep();
    expect(names()).toEqual(['From the future', 'Untitled Project']);
    expect(await openProject({ localId: byName('From the future').id })).toBe(false);
    expect(message()).toMatchObject({ kind: 'error' });
    expect(s().room.width).toBe(4444);
    expect(((await kv.get(`project:${byName('From the future').id}`)) as any).payload.plan.version).toBe(99);
  });
});

describe('Save', () => {
  it('with no backend keeps the project here and says so, not as an error', async () => {
    await saveProject();
    expect(message()?.kind).toBe('ok');
    expect(message()?.text).toMatch(/Saved on this device.*no server/);
    expect(names()).toEqual(['Untitled Project']);
    expect(useProjects.getState().server).toBe('none');
  });

  it('shows a refusal or a fault as an error, and keeps the work', async () => {
    s().setRoomWidthMM(3000);
    for (const [status, error] of [[400, 'Validation error'], [500, 'Internal server error']] as const) {
      vi.stubGlobal('fetch', async () => json(status, { error }));
      await saveProject();
      expect(message()).toMatchObject({ kind: 'error' });
      expect(message()!.text).toContain(error);
      expect(message()!.text).toContain('kept on this device');
    }
    expect(list()).toHaveLength(1);
  });

  it('gives a late answer to the project it was for', async () => {
    await made('A', 3000);
    await made('B', 5000);
    let answer!: (r: Response) => void;
    vi.stubGlobal('fetch', () => new Promise<Response>((r) => (answer = r)));
    const saving = saveProject();
    await vi.waitFor(() => expect(answer).toBeDefined());
    await openProject({ localId: byName('A').id });
    answer(json(201, { id: 'srvB' }));
    await saving;
    expect(s().projectId).toBeNull();
    expect(s().room.width).toBe(3000);
    expect(byName('B')).toMatchObject({ projectId: 'srvB', status: 'synced' });
    expect(byName('A').projectId).toBeNull();
  });

  it('counts an edit made while the answer was coming as not sent', async () => {
    await made('A', 3000);
    let answer!: (r: Response) => void;
    vi.stubGlobal('fetch', () => new Promise<Response>((r) => (answer = r)));
    const saving = saveProject();
    await vi.waitFor(() => expect(answer).toBeDefined());
    s().setRoomWidthMM(3100);
    await keep();
    answer(json(201, { id: 'x' }));
    await saving;
    expect(s().room.width).toBe(3100);
    expect(useLocalStore.getState().status).toBe('local');
    await openProject({ localId: byName('A').id });
    await reload();
    expect(s().room.width).toBe(3100);
  });

  it('offline keeps every waiting project and sends them all later, open or not', async () => {
    const { db, calls } = backend();
    for (const n of ['A', 'B']) {
      await made(n, 3000);
      await saveProject();
    }
    online(false);
    s().setRoomWidthMM(6000);
    await saveProject();
    expect(message()?.text).toMatch(/offline/);
    await openProject({ localId: byName('A').id, projectId: 'srv1' });
    expect(s().projectName).toBe('A');
    s().setRoomWidthMM(7000);
    await saveProject();
    await newProject();
    expect(list().map((d) => d.status)).toEqual(['pending', 'pending']);
    await sendWaiting();
    expect(calls.filter((c) => c.startsWith('PUT'))).toEqual([]);
    online(true);
    await sendWaiting();
    expect([db.get('srv1').room.width, db.get('srv2').room.width]).toEqual([7000, 6000]);
    expect(list().map((d) => d.status)).toEqual(['synced', 'synced']);
  });

  it('puts a project deleted on the server back with the next Save', async () => {
    const { db } = backend();
    await made('A', 3000);
    await saveProject();
    db.clear();
    s().setRoomWidthMM(3200);
    await saveProject();
    expect(message()).toMatchObject({ kind: 'error' });
    expect(s().projectId).toBeNull();
    await saveProject();
    expect(db.get('srv2').room.width).toBe(3200);
    expect(list()).toHaveLength(1);
  });
});

describe('a server project and its copy here', () => {
  it('opens the server version when they agree, the copy here when it is ahead', async () => {
    const { db } = backend();
    await made('A', 3000);
    await saveProject();
    await newProject();
    db.get('srv1').room.width = 3500; // changed from another device
    await openProject({ localId: byName('A').id, projectId: 'srv1' });
    expect(s().room.width).toBe(3500);
    s().setRoomWidthMM(3600);
    await newProject();
    await openProject({ localId: byName('A').id, projectId: 'srv1' });
    expect(s().room.width).toBe(3600);
    // The server's version instead: the changes here stay as their own project.
    await openProject({ localId: byName('A').id, projectId: 'srv1', serverVersion: true });
    expect(s().room.width).toBe(3500);
    expect(names()).toEqual(['A', 'A (this device)']);
    await openProject({ localId: byName('A (this device)').id });
    expect(s().room.width).toBe(3600);
    expect(s().projectId).toBeNull();
  });

  it('opens it in a later visit as the same project, not as another tab’s', async () => {
    const { db } = backend();
    await made('A', 3000);
    await saveProject();
    await newProject();
    await reload();
    await openProject({ localId: byName('A').id, projectId: 'srv1' });
    await keep();
    expect(s().projectId).toBe('srv1');
    expect(list()).toMatchObject([{ name: 'A', projectId: 'srv1', status: 'synced' }]);
    s().setRoomWidthMM(3300);
    await saveProject();
    expect(db.size).toBe(1);
    expect(db.get('srv1').room.width).toBe(3300);
    expect(list()).toHaveLength(1);
  });

  it('opens the copy here when the server cannot be reached, but shows a server fault', async () => {
    backend();
    await made('A', 3000);
    await saveProject();
    await newProject();
    vi.stubGlobal('fetch', async () => json(500, { error: 'Internal server error' }));
    expect(await openProject({ localId: byName('A').id, projectId: 'srv1' })).toBe(false);
    expect(message()?.kind).toBe('error');
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await openProject({ localId: byName('A').id, projectId: 'srv1' })).toBe(true);
    expect(message()?.text).toMatch(/copy on this device/);
  });
});

describe('storage that fails', () => {
  const failing = (inner: KV) => {
    const box = { broken: true };
    setStorage({ ...inner, write: (...a) => (box.broken ? Promise.reject(new DOMException('full', 'QuotaExceededError')) : inner.write(...a)) });
    return box;
  };

  it('says so, tries again, and keeps what it could not', async () => {
    const box = failing(kv);
    s().setRoomWidthMM(3000);
    expect(await keep()).toBe(false);
    expect(useLocalStore.getState().status).toBe('failed');
    await saveProject();
    expect(message()).toMatchObject({ kind: 'error' });
    box.broken = false;
    // Nothing changed since: the same content is still written.
    expect(await keep()).toBe(true);
    expect(useLocalStore.getState().status).toBe('local');
    expect(list()).toHaveLength(1);
  });

  it('asks before leaving a project it could not keep', async () => {
    await made('A', 3000);
    await made('B', 5000);
    failing(kv);
    s().setRoomWidthMM(5100);
    const opening = openProject({ localId: byName('A').id });
    await vi.waitFor(() => expect(useProjects.getState().leaving).not.toBeNull());
    useProjects.getState().leaving!(false);
    expect(await opening).toBe(false);
    expect(s().room.width).toBe(5100);
    const again = openProject({ localId: byName('A').id });
    await vi.waitFor(() => expect(useProjects.getState().leaving).not.toBeNull());
    useProjects.getState().leaving!(true);
    expect(await again).toBe(true);
    expect(s().room.width).toBe(3000);
  });
});

it('keeps both versions when another tab changed the same project', async () => {
  await made('A', 3000);
  const id = byName('A').id;
  // The other tab: its own write, with its own rev.
  const rec = (await kv.get(`project:${id}`)) as any;
  const meta = (await kv.get(`meta:${id}`)) as any;
  await kv.write([[`project:${id}`, { ...rec, rev: 'other', payload: { ...rec.payload, room: { ...rec.payload.room, width: 9000 } } }], [`meta:${id}`, { ...meta, rev: 'other' }]]);
  s().setRoomWidthMM(3100);
  await keep();
  expect(s().projectName).toBe('A 2');
  await keep();
  await reload();
  expect(names()).toEqual(['A', 'A 2']);
  expect(s().room.width).toBe(3100);
  await openProject({ localId: id });
  expect(s().room.width).toBe(9000);
});

it('puts everything back when a project cannot be opened half way through', async () => {
  await made('A', 3000);
  useProposalStore.getState().patch({ notes: 'mine' });
  await keep();
  const before = payloadKey(projectPayload());
  const bad = { ...structuredClone(projectPayload()), name: 'Bad', room: { width: 1, height: 1, unit: 'm', shape: { boundary: { vertices: [null, null, null] } } } } as any;
  expect(await openImported(bad)).toBe(false);
  expect(payloadKey(projectPayload())).toBe(before);
  expect(names()).toEqual(['A']);
});
