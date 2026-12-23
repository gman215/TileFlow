import { create } from 'zustand';
import { newId } from '@tileflow/geometry';
import { api, ApiError, NoBackendError, type ProjectDTO } from '../api/client';
import { applyProject, projectPayload, type LoadableProject, type ProjectPayload } from '../hooks/useProjectActions';
import { openView, rememberView } from './lastView';
import { moveTicks, removeTicks } from '../components/Job/ticks';
import { useGuideStore } from '../store/guideStore';
import { useOrderStore } from '../store/orderStore';
import { useProposalStore } from '../store/proposalStore';
import { useTileFlowStore } from '../store/tileFlowStore';
import {
  asPending,
  asSynced,
  detached,
  isNetworkFailure,
  metaKey,
  metaOf,
  newRecord,
  parseMeta,
  parseRecord,
  payloadKey,
  projectKey,
  RECORD_KEY,
  shouldSync,
  statusOf,
  storage,
  useLocalStore,
  type LocalRecord,
  type ProjectMeta,
} from './localProject';

/**
 * 030 — the projects on this device, and the one that is open.
 *
 * Every change goes to the open project's own entry (018's autosave, one entry
 * per project), so leaving a project only has to finish that write. Which
 * project is open is this tab's memory (`session`), never read back from
 * storage: another tab may have written there.
 */

export const DEFAULT_NAME = 'Untitled Project';

export interface Message {
  kind: 'ok' | 'error';
  text: string;
}

interface ProjectsState {
  dialogOpen: boolean;
  setDialogOpen: (open: boolean) => void;
  /** The list on this device, last changed first. */
  devices: ProjectMeta[];
  /** Whether anything answers `/api/projects`; not remembered between visits. */
  server: 'unknown' | 'yes' | 'none';
  saving: boolean;
  /** A project is being opened, imported or started. */
  switching: boolean;
  message: Message | null;
  /** Asked when the open project cannot be kept (AC-3.1). */
  leaving: ((goOn: boolean) => void) | null;
}

export const useProjects = create<ProjectsState>((set) => ({
  dialogOpen: false,
  setDialogOpen: (dialogOpen) => set({ dialogOpen }),
  devices: [],
  server: 'unknown',
  saving: false,
  switching: false,
  message: null,
  leaving: null,
}));

const say = (kind: Message['kind'], text: string) => useProjects.setState({ message: { kind, text } });
export const dismissMessage = () => useProjects.setState({ message: null });

export const NOT_KEPT = 'This browser is not keeping your work: its storage is full or blocked.';

// ─── The open project ────────────────────────────────────────────────────────

let session: LocalRecord | null = null;
/** Counts projects put on screen: a write queued for an earlier one must not follow the next. */
let epoch = 0;
/** What the open project was when it was put there, while nothing of the user's is in it. */
let fresh: { content: string; name: string } | null = null;
/** The payload the app starts with: what "New project" opens. */
let starting: ProjectPayload | null = null;
/** The `rev` this tab last saw of each project (AC-3.6). */
const revs = new Map<string, string | null>();
/** The last write asked for, so the same thing is not written twice. */
let last: { want: string; done: Promise<boolean> } | null = null;
/** `current` could not be read at the start: look again before writing over it. */
let unread = false;

let queue: Promise<unknown> = Promise.resolve();
/** Storage work runs one at a time, in the order it was asked for. */
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

/** A payload without what a look around changes: the name, the units, "count the floor" (029 R4). */
function contentKey(p: ProjectPayload): string {
  const { floor: _floor, ...ordering } = p.ordering;
  return payloadKey({ ...p, name: '', room: { ...p.room, unit: '' }, ordering });
}

const byDate = (a: ProjectMeta, b: ProjectMeta) => b.savedAt - a.savedAt;
const setMeta = (m: ProjectMeta) => useProjects.setState((s) => ({ devices: [m, ...s.devices.filter((d) => d.id !== m.id)].sort(byDate) }));

/** "Bathroom", then "Bathroom 2", … — no two projects on this device share a name by accident. */
export function freeName(base: string, exceptId: string | null = null): string {
  const names = new Set(useProjects.getState().devices.filter((d) => d.id !== exceptId).map((d) => d.name));
  const name = base.trim() || DEFAULT_NAME;
  if (!names.has(name)) return name;
  for (let n = 2; ; n++) if (!names.has(`${name} ${n}`)) return `${name} ${n}`;
}

const tickId = (rec: LocalRecord) => rec.projectId ?? rec.localId ?? `unsaved:${rec.payload.name}`;

/** Write one record (and `current`, when it is the open one). False when another tab got there first. */
async function put(rec: LocalRecord & { localId: string }, isOpen: boolean, sameContent = false): Promise<LocalRecord | null> {
  const seen = revs.get(rec.localId) ?? null;
  const next = { ...rec, untouched: false, rev: sameContent ? seen : newId('r') };
  const meta = metaOf(next);
  const ok = await storage().write(
    [[projectKey(rec.localId), next], [metaKey(rec.localId), meta], ...(isOpen ? [[RECORD_KEY, next] as [string, unknown]] : [])],
    [],
    // Gone (deleted in another tab) is no conflict: this tab still has it, and keeps it.
    { key: metaKey(rec.localId), ok: (m) => m === undefined || (parseMeta(m)?.rev ?? null) === seen }
  );
  if (!ok) return null;
  revs.set(rec.localId, next.rev);
  setMeta(meta);
  return next;
}

/** A stored project that is in no list yet (018's one copy) gets its entry, without being opened. */
async function adopt(rec: LocalRecord): Promise<void> {
  if (rec.untouched || rec.localId) return;
  for (const id of [FIRST_ID, newId('local')]) {
    const there = parseRecord(await storage().get(projectKey(id)));
    if (there && payloadKey(there.payload) === payloadKey(rec.payload)) return;
    if (there) continue;
    revs.delete(id);
    if (await put({ ...rec, localId: id }, false)) return;
  }
}

/** The id 018's copy is listed under: fixed, so two tabs starting together list it once. */
const FIRST_ID = 'first';

async function writeOpen(captured: LocalRecord, at: number): Promise<boolean> {
  try {
    if (unread) {
      const old = parseRecord(await storage().get(RECORD_KEY));
      if (old) await adopt(old);
      unread = false;
    }
    // Still the same project: what is written is its latest state.
    const open = at === epoch && session !== null;
    const rec = open ? session! : captured;
    if (!rec.localId) {
      if (open) await storage().write([[RECORD_KEY, { ...rec, untouched: true, given: fresh?.name ?? null }]]);
    } else if (!(await put({ ...rec, localId: rec.localId }, open))) {
      // Another tab changed this project: this tab's version becomes its own (AC-3.6).
      const name = freeName(rec.payload.name);
      const fork = { ...detached(rec), localId: newId('local'), payload: { ...rec.payload, name } };
      revs.delete(fork.localId);
      if (open && at === epoch) {
        session = fork;
        useTileFlowStore.setState({ projectId: null, projectName: name });
        useLocalStore.setState({ localId: fork.localId });
      }
      await put(fork, open);
      say('ok', `This project was also changed in another tab. Both are kept: this one is now “${name}”.`);
    }
    if (at === epoch) useLocalStore.setState({ status: statusOf(session) });
    return true;
  } catch {
    if (at === epoch) useLocalStore.setState({ status: 'failed' });
    return false;
  }
}

/**
 * Keep the open project on this device, as it is now. The payload is taken at
 * the call, so whatever is put on screen next cannot change it. `list` puts an
 * untouched one in the list too (Save, Save a copy).
 */
export function keep(list = false): Promise<boolean> {
  let payload = projectPayload();
  if (list && !payload.name.trim()) {
    useTileFlowStore.setState({ projectName: DEFAULT_NAME });
    payload = projectPayload();
  }
  const key = payloadKey(payload);
  if (fresh && (list || contentKey(payload) !== fresh.content)) {
    fresh = null;
    const from = session ? tickId(session) : `unsaved:${payload.name}`;
    session = { ...(session ?? newRecord(payload, Date.now())), payload, localId: newId('local'), untouched: false };
    moveTicks(from, tickId(session));
    useLocalStore.setState({ localId: session.localId });
  }
  // Before the way out below: looking somewhere else is no change to write (033).
  rememberView(session?.localId ?? null);
  const want = `${epoch}|${session?.localId ?? ''}|${key}`;
  if (last?.want === want) return last.done;
  const prev = session ?? newRecord(payload, Date.now());
  session = { ...prev, payload, savedAt: payloadKey(prev.payload) === key ? prev.savedAt : Date.now() };
  const [captured, at] = [session, epoch];
  const done = enqueue(() => writeOpen(captured, at));
  const mine = { want, done };
  last = mine;
  // A write that failed is not done: the next change, or the next look, tries again.
  void done.then((ok) => {
    if (!ok && last === mine) last = null;
  });
  return done;
}

/** Change a project's bookkeeping by its id, whether it is still the open one or not. */
function patch(localId: string, change: (rec: LocalRecord) => LocalRecord): Promise<void> {
  if (session?.localId === localId) {
    const before = tickId(session);
    session = change(session);
    moveTicks(before, tickId(session));
    if (useTileFlowStore.getState().projectId !== session.projectId) useTileFlowStore.setState({ projectId: session.projectId });
    useLocalStore.setState((s) => ({ status: s.status === 'failed' ? 'failed' : statusOf(session) }));
  }
  return enqueue(async () => {
    try {
      if (session?.localId === localId) {
        await put({ ...session, localId }, true, true);
        return;
      }
      const rec = parseRecord(await storage().get(projectKey(localId)));
      if (!rec) return;
      revs.set(localId, rec.rev);
      const next = change(rec);
      moveTicks(tickId(rec), tickId(next));
      await put({ ...next, localId }, false, true);
    } catch {
      /* the project itself is safe; at worst it is sent again */
    }
  });
}

/** Put a record on screen as the open project. */
function become(rec: LocalRecord): void {
  epoch++;
  fresh = null;
  last = null;
  const payload = projectPayload();
  const wasSynced = statusOf(rec) === 'synced';
  // Opening normalises a little (plan upgrade, pruned order settings): what is
  // open now is the record, so a synced record stays synced.
  session = { ...rec, payload, syncedKey: wasSynced ? payloadKey(payload) : rec.syncedKey };
  useTileFlowStore.setState({ projectId: session.projectId });
  useLocalStore.setState({ localId: session.localId, status: statusOf(session) });
}

/**
 * An entry was opened as it is stored: only `current` needs to say so. Writing
 * the entry again would look like a change to a tab that has it open too.
 */
function noteOpen(): Promise<boolean> {
  const rec = session!;
  const done = enqueue(() => storage().write([[RECORD_KEY, { ...rec, rev: revs.get(rec.localId!) ?? null }]])).catch(() => false);
  const mine = { want: `${epoch}|${rec.localId}|${payloadKey(rec.payload)}`, done };
  last = mine;
  void done.then((ok) => {
    if (!ok && last === mine) last = null;
  });
  return done;
}

/** Put something nobody has worked on yet on screen: the starting room, an example. */
function becomeFresh(given?: string | null): void {
  epoch++;
  last = null;
  const payload = projectPayload();
  session = { ...newRecord(payload, Date.now()), untouched: true };
  fresh = { content: contentKey(payload), name: given ?? payload.name };
  useLocalStore.setState({ localId: null, status: 'local' });
}

/**
 * Open a project through the one loader (018 D12). It sets a single room step
 * by step, so if it refuses or throws, everything goes back as it was (AC-4.2).
 * `localId`: whose last view to show (033); without it, the one its work is in.
 */
export function swapIn(project: LoadableProject, localId?: string | null): { ok: true } | { ok: false; message: string } {
  const before = [useTileFlowStore.getState(), useOrderStore.getState(), useProposalStore.getState()] as const;
  let result: ReturnType<typeof applyProject>;
  try {
    result = applyProject(project);
  } catch {
    result = { ok: false, message: 'This project could not be opened.' };
  }
  if (result.ok) {
    // What belonged to the project that was open.
    useTileFlowStore.setState({ selectedWallId: null, selectedNodeId: null, selectedWall: null, draft: null, editMode: false, anchorPicking: false, lastBrief: null });
    useProposalStore.getState().setEstimateLines(null);
    openView(localId);
    return result;
  }
  useTileFlowStore.setState(before[0], true);
  useOrderStore.setState(before[1], true);
  useProposalStore.setState(before[2], true);
  return result;
}

// ─── The start of a visit ────────────────────────────────────────────────────

async function readList(): Promise<void> {
  try {
    const metas = (await storage().list('meta:')).map(parseMeta).filter((m): m is ProjectMeta => m !== null);
    useProjects.setState({ devices: metas.sort(byDate) });
  } catch {
    /* no storage: the list is empty, and the badge says so at the first write */
  }
}
/** Read the list again: another tab may have changed it. */
export const refreshList = () => enqueue(readList);

async function start(): Promise<void> {
  starting = structuredClone(projectPayload());
  becomeFresh();
  // The starting room is not worth keeping until something is done to it (018).
  last = { want: `${epoch}||${payloadKey(projectPayload())}`, done: Promise.resolve(true) };
  useLocalStore.setState({ status: 'none' });
  await readList();
  let raw: unknown;
  try {
    raw = await storage().get(RECORD_KEY);
  } catch {
    unread = true;
    return;
  }
  const stored = parseRecord(raw);
  if (!stored) {
    // Something this version cannot read: set aside, never written over.
    if (raw !== undefined) await storage().write([[`unread:${Date.now()}`, raw]]).catch(() => (unread = true));
    return;
  }
  // The entry is written with `current` and may have been changed since by another tab: it is the later one.
  const id = stored.localId ?? (stored.untouched ? null : FIRST_ID);
  const entry = id ? parseRecord(await storage().get(projectKey(id)).catch(() => undefined)) : null;
  const known = entry && (stored.localId || payloadKey(entry.payload) === payloadKey(stored.payload));
  const rec: LocalRecord = known ? { ...entry, localId: id } : { ...stored, localId: stored.localId ?? (entry && id ? newId('local') : id) };
  if (!swapIn({ ...rec.payload, id: rec.projectId }, rec.localId).ok) {
    // A newer version's project: it stays in the list for that version to open.
    if (!known) await adopt(stored).catch(() => (unread = true));
    return;
  }
  if (rec.localId) revs.set(rec.localId, known ? entry.rev : null);
  if (stored.untouched) becomeFresh(stored.given);
  else become(rec);
  if (!stored.localId && session?.localId && !session.projectId) moveTicks(`unsaved:${session.payload.name}`, tickId(session));
  useLocalStore.setState({ restored: true });
  await (known ? noteOpen() : keep());
}

let started: Promise<void> | null = null;
/** Open what was open last time. Once per page, however often React mounts the app. */
export const startProjects = (): Promise<void> => (started ??= start().catch(() => undefined));

/** Tests: a new page load. */
export function forgetPage(): void {
  session = null;
  fresh = null;
  last = null;
  starting = null;
  started = null;
  unread = false;
  epoch++;
  revs.clear();
  queue = Promise.resolve();
  useProjects.setState({ dialogOpen: false, devices: [], server: 'unknown', saving: false, switching: false, message: null, leaving: null });
  useLocalStore.setState({ status: 'none', localId: null, restored: false });
}

// ─── Save, and sending what waited ───────────────────────────────────────────

const GONE = 'This project was deleted on the server. It is still kept on this device; press Save to put it back.';
const serverError = (err: unknown) => `${(err instanceof Error ? err.message : 'something went wrong').replace(/\.$/, '')}.`;

export async function saveProject(): Promise<void> {
  if (useProjects.getState().saving) return;
  useProjects.setState({ saving: true, message: null });
  try {
    await startProjects();
    const [keeping, asked, at] = [keep(true), session!, epoch];
    const kept = await keeping;
    // From here on, by id: the user may open another project before the answer comes.
    const { localId, projectId, payload } = at === epoch ? session! : asked;
    const onDevice = (tail: string) => (kept ? say('ok', `Saved on this device. ${tail}`) : say('error', `${NOT_KEPT} Export the project to a file.`));
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new TypeError('offline');
      const saved = projectId ? await api.updateProject(projectId, payload) : await api.createProject(payload);
      useProjects.setState({ server: 'yes' });
      await patch(localId!, (r) => asSynced(r, saved.id, payloadKey(payload)));
      say('ok', 'Saved on the server.');
    } catch (err) {
      if (err instanceof NoBackendError) {
        useProjects.setState({ server: 'none' });
        onDevice('This site has no server, so it is only in this browser. Export it to a file to back it up or move it.');
      } else if (isNetworkFailure(err)) {
        await patch(localId!, asPending);
        onDevice(projectId ? 'You are offline: it is sent to the server when you are back online.' : 'The server could not be reached. Press Save again when you are back online to put it there too.');
      } else if (err instanceof ApiError && err.gone) {
        await patch(localId!, detached);
        say('error', GONE);
      } else {
        // 036 — sent as it came: a server that cannot read it either says no, rather than losing it.
        const newer = useProposalStore.getState().unread !== null ? ' Its proposal needs a newer version of TileFlow: reload the page, then save again.' : '';
        say('error', `Not saved on the server: ${serverError(err)}${newer}${kept ? ' It is kept on this device.' : ` ${NOT_KEPT}`}`);
      }
    }
  } finally {
    useProjects.setState({ saving: false });
  }
}

let sending = false;
/** Send every project whose Save had no network (018 AC-5.6), open or not. */
export async function sendWaiting(): Promise<void> {
  if (sending || !started) return;
  sending = true;
  try {
    await started;
    for (const m of useProjects.getState().devices.filter((d) => d.status === 'pending')) {
      if (session?.localId === m.id) await keep();
      const rec = session?.localId === m.id ? session : parseRecord(await storage().get(projectKey(m.id)));
      if (!shouldSync(rec, navigator.onLine)) continue;
      const sent = payloadKey(rec!.payload);
      try {
        await api.updateProject(rec!.projectId!, rec!.payload);
        await patch(m.id, (r) => asSynced(r, rec!.projectId!, sent));
      } catch (err) {
        if (err instanceof NoBackendError || isNetworkFailure(err)) return; // still waiting
        if (err instanceof ApiError && err.gone) {
          await patch(m.id, detached);
          say('error', `“${m.name}”: ${GONE}`);
          continue;
        }
        // Sending the same thing again would be refused again; a server fault may pass.
        if (err instanceof ApiError && err.status < 500) await patch(m.id, (r) => ({ ...r, pending: false }));
        say('error', `“${m.name}” could not be sent to the server: ${serverError(err)} It is kept on this device.`);
      }
    }
  } catch {
    /* storage could not be read: they stay waiting */
  } finally {
    sending = false;
  }
}

// ─── Opening something else ──────────────────────────────────────────────────

/** Whether the open project is safe to leave; asks when it is not (AC-3.1). */
async function mayLeave(write: (list: boolean) => Promise<boolean> = keep): Promise<boolean> {
  // A project only named is the user's too. (`startNew` takes a name typed over the starting room along instead.)
  const named = fresh !== null && useTileFlowStore.getState().projectName !== fresh.name;
  if ((await write(named)) || fresh || statusOf(session) === 'synced') return true;
  const goOn = await new Promise<boolean>((resolve) => useProjects.setState({ leaving: resolve }));
  useProjects.setState({ leaving: null });
  return goOn;
}

/** Storage that does not answer counts as a write that failed: nobody should wait for it for ever. */
const inTime = (p: Promise<boolean>): Promise<boolean> => Promise.race([p, new Promise<boolean>((r) => setTimeout(() => r(false), 8000))]);

/** 036 — write the open project now. True only when it really is on this device. */
export async function keepNow(): Promise<boolean> {
  try {
    if (!(await inTime(startProjects().then(() => keep())))) return false;
    const { status } = useLocalStore.getState();
    return status !== 'none' && status !== 'failed';
  } catch {
    return false;
  }
}

/** 036 — before a reload: what is typed is entered and written. Asks if it could not be (AC-3.1's question). */
export async function readyToReload(): Promise<boolean> {
  // A field enters its value when it is left.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  return mayLeave((list) => inTime(startProjects().then(() => keep(list))));
}

/** One at a time: a second tap while a project is opening does nothing. */
async function switching(job: () => Promise<boolean>): Promise<boolean> {
  if (useProjects.getState().switching) return false;
  useProjects.setState({ switching: true, message: null });
  try {
    await startProjects();
    return await job();
  } finally {
    useProjects.setState({ switching: false });
  }
}

/** Read a project of the list. */
async function readProject(localId: string): Promise<LocalRecord | null> {
  if (session?.localId === localId) {
    void keep();
    return session;
  }
  try {
    await queue;
    return parseRecord(await storage().get(projectKey(localId)));
  } catch {
    return null;
  }
}

async function openDevice(localId: string, note = ''): Promise<boolean> {
  if (session?.localId === localId) return true;
  const rec = await readProject(localId);
  if (!rec) {
    await refreshList();
    say('error', 'This project could not be read from this device.');
    return false;
  }
  if (!(await mayLeave())) return false;
  void keep();
  const r = swapIn({ ...rec.payload, id: rec.projectId }, localId);
  if (!r.ok) {
    say('error', r.message);
    return false;
  }
  revs.set(localId, rec.rev);
  become({ ...rec, localId, untouched: false });
  await noteOpen();
  say('ok', `Opened “${rec.payload.name}”.${note}`);
  return true;
}

async function openFromServer(projectId: string): Promise<boolean> {
  const p: ProjectDTO = await api.getProject(projectId);
  useProjects.setState({ server: 'yes' });
  if (!(await mayLeave())) return false;
  void keep();
  const r = swapIn(p, useProjects.getState().devices.find((d) => d.projectId === projectId)?.id);
  if (!r.ok) {
    say('error', r.message);
    return false;
  }
  // Read now, not as listed: another tab may have saved it since.
  await refreshList();
  const here = useProjects.getState().devices.find((d) => d.projectId === projectId);
  // Changes the server does not have stay, as a project of their own (AC-2.5).
  const apart = here && here.status !== 'synced' ? here : null;
  const localId = here && !apart ? here.id : newId('local');
  if (here && !apart) revs.set(here.id, here.rev);
  const payload = projectPayload();
  become({ ...newRecord(payload, Date.parse(p.updatedAt) || Date.now()), localId, projectId, syncedKey: payloadKey(payload) });
  if (apart) {
    const name = freeName(`${apart.name} (this device)`);
    await patch(apart.id, (rec) => ({ ...detached(rec), payload: { ...rec.payload, name } }));
    say('ok', `Opened the server’s version. The one with your changes is kept as “${name}”.`);
  } else say('ok', `Opened “${p.name}” from the server.`);
  await keep();
  return true;
}

/** Open a row of the list: by its device id, its server id, or both. */
export function openProject(row: { localId?: string; projectId?: string; serverVersion?: boolean }): Promise<boolean> {
  return switching(async () => {
    const { localId, projectId, serverVersion } = row;
    const here = useProjects.getState().devices.find((d) => d.id === localId);
    if (localId && (!projectId || (here?.status !== 'synced' && !serverVersion))) return openDevice(localId);
    try {
      return await openFromServer(projectId!);
    } catch (err) {
      const gone = err instanceof ApiError && err.gone;
      if (localId && !serverVersion && (gone || err instanceof NoBackendError || isNetworkFailure(err))) {
        if (gone) await patch(localId, detached);
        return openDevice(localId, gone ? ' It was deleted on the server; this is the copy on this device.' : ' The server could not be reached; this is the copy on this device.');
      }
      say('error', isNetworkFailure(err) ? 'The server could not be reached. Check your connection and try again.' : `Could not open it from the server: ${serverError(err)}`);
      return false;
    }
  });
}

/**
 * Put something new on screen: `action` is the store's own (an example, an
 * empty plan). It gets its own identity — before 030 it kept the open
 * project's, and the next Save wrote it over that project (AC-3.2).
 */
export function startNew(name: string, action: () => void): Promise<boolean> {
  return switching(async () => {
    // A name typed over the starting room, before choosing how to start, is for what is being started.
    const typed = useTileFlowStore.getState().projectName;
    const carried = fresh?.name === DEFAULT_NAME && typed.trim() !== '' && typed !== DEFAULT_NAME ? typed : null;
    if (!carried && !(await mayLeave())) return false;
    void keep();
    const title = carried ?? freeName(name);
    action();
    useTileFlowStore.setState({ projectId: null, projectName: title, lastBrief: null });
    useProposalStore.getState().setEstimateLines(null);
    becomeFresh();
    void keep();
    return true;
  });
}

function blank(): void {
  const { system } = useTileFlowStore.getState();
  if (starting) swapIn({ ...structuredClone(starting), id: null });
  useTileFlowStore.getState().setSystem(system);
  useGuideStore.getState().setStep(1);
}
export const newProject = () => startNew(DEFAULT_NAME, blank);

// ─── The list's other actions ────────────────────────────────────────────────

/** The open project goes on under a new name; the one it came from stays as it was. */
export function saveCopy(): Promise<boolean> {
  return switching(async () => {
    const from = useTileFlowStore.getState().projectName;
    if (!(await keep(true)) && !(await mayLeave())) return false;
    const name = freeName(`${from.trim() || DEFAULT_NAME} copy`);
    useTileFlowStore.setState({ projectId: null, projectName: name });
    become({ ...detached(session!), localId: newId('local') });
    const kept = await keep(true);
    if (kept) say('ok', `You are now in “${name}”. “${from}” stays as it was.`);
    else say('error', `${NOT_KEPT} Export the project to a file.`);
    return kept;
  });
}

export async function renameProject(localId: string, name: string): Promise<void> {
  const next = name.trim().slice(0, 200);
  if (!next) return;
  if (session?.localId === localId) {
    useTileFlowStore.setState({ projectName: next });
    if (!(await keep(true))) say('error', NOT_KEPT);
    return;
  }
  const ok = await enqueue(async () => {
    try {
      const rec = parseRecord(await storage().get(projectKey(localId)));
      if (!rec) return false;
      revs.set(localId, rec.rev);
      return (await put({ ...rec, localId, savedAt: Date.now(), payload: { ...rec.payload, name: next } }, false)) !== null;
    } catch {
      return false;
    }
  });
  if (!ok) {
    await refreshList();
    say('error', 'The name could not be changed on this device.');
  }
}

/** Take a project off this device. The open one gives way to a new, empty one first. */
export async function deleteProject(meta: ProjectMeta): Promise<void> {
  if (session?.localId === meta.id) {
    blank();
    useTileFlowStore.setState({ projectId: null, projectName: DEFAULT_NAME });
    becomeFresh();
    void keep();
  }
  const ok = await enqueue(async () => {
    try {
      const current = parseRecord(await storage().get(RECORD_KEY));
      await storage().write([], [projectKey(meta.id), metaKey(meta.id), ...(current?.localId === meta.id ? [RECORD_KEY] : [])]);
      return true;
    } catch {
      return false;
    }
  });
  if (!ok) {
    say('error', `“${meta.name}” could not be deleted from this device.`);
    return;
  }
  revs.delete(meta.id);
  // A server project's ticks are still its own when it is opened from there.
  if (!meta.projectId) removeTicks(meta.id);
  useProjects.setState((s) => ({ devices: s.devices.filter((d) => d.id !== meta.id) }));
  say('ok', `“${meta.name}” was deleted from this device.`);
}

// ─── A project as a file (R4) ────────────────────────────────────────────────

/** A project's payload for a file: the open one as it is now, or one of the list. */
export async function payloadFor(localId: string | null): Promise<ProjectPayload | null> {
  if (localId === null || session?.localId === localId) return projectPayload();
  return (await readProject(localId))?.payload ?? null;
}

/** Open a checked payload from a file, as a new project here (AC-4.3). */
export function openImported(payload: ProjectPayload): Promise<boolean> {
  return switching(async () => {
    if (!(await mayLeave())) return false;
    void keep();
    const name = freeName(payload.name);
    const r = swapIn({ ...payload, name, id: null });
    if (!r.ok) {
      say('error', `${r.message} Nothing was changed.`);
      return false;
    }
    become({ ...newRecord(projectPayload(), Date.now()), localId: newId('local') });
    if (await keep()) say('ok', `Imported “${name}”. It is kept on this device.`);
    else say('error', `“${name}” is open, but it is not kept. ${NOT_KEPT}`);
    return true;
  });
}

export const reportError = (text: string) => say('error', text);
