import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 036 R1 — the worker's own code, run against a small stand-in for the browser's
 * caches and a host that has one version's files at a time.
 */
const template = fs.readFileSync(path.resolve(__dirname, '../src/offline/sw.template.js'), 'utf8');
const ORIGIN = 'https://app.test';

let stores: Map<string, Map<string, string>>;
let host: Record<string, string>;
let asked: string[];

const pathOf = (r: string | { url: string }) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).pathname;
const fetchHost = async (r: string | { url: string }) => {
  asked.push(pathOf(r));
  if (!(pathOf(r) in host)) return { ok: false, text: 'NOT_FOUND' };
  return { ok: true, text: host[pathOf(r)] };
};
const caches = {
  has: async (k: string) => stores.has(k),
  delete: async (k: string) => stores.delete(k),
  keys: async () => [...stores.keys()],
  open: async (k: string) => {
    if (!stores.has(k)) stores.set(k, new Map());
    return {
      addAll: async (list: string[]) => {
        const got = await Promise.all(list.map(fetchHost));
        if (got.some((r) => !r.ok)) throw new TypeError('a file is missing');
        list.forEach((f, i) => stores.get(k)!.set(f, got[i].text));
      },
    };
  },
  match: async (r: string | { url: string }, o: { cacheName: string }) => {
    const text = stores.get(o.cacheName)?.get(pathOf(r));
    return text === undefined ? undefined : { ok: true, text };
  },
};

const files = (v: string): Record<string, string> => ({ '/': `page ${v}`, '/index.html': `page ${v}`, [`/assets/App-${v}.js`]: `app ${v}`, [`/assets/Floor3D-${v}.js`]: `3d ${v}`, '/icons/icon.svg': `icon ${v}` });

function worker(v: string) {
  const on: Record<string, (e: any) => void> = {};
  const self: any = { location: { origin: ORIGIN }, addEventListener: (t: string, f: any) => (on[t] = f), skipWaiting: vi.fn(async () => {}), clients: { claim: vi.fn(async () => {}) } };
  const code = template.replace('self.__VERSION__', JSON.stringify(v)).replace('self.__PRECACHE__', JSON.stringify(Object.keys(files(v))));
  new Function('self', 'caches', 'fetch', code)(self, caches, fetchHost);
  const run = async (type: string) => {
    let done: Promise<unknown> = Promise.resolve();
    on[type]({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  return {
    install: () => run('install'),
    activate: () => run('activate'),
    get: async (url: string, mode = 'cors', method = 'GET') => {
      let answer: any = 'left to the network';
      on.fetch({ request: { url: new URL(url, ORIGIN).href, mode, method }, respondWith: (p: Promise<unknown>) => (answer = p) });
      return ((await answer) as { text?: string })?.text ?? answer;
    },
    version: () => new Promise((r) => on.message({ data: 'version', ports: [{ postMessage: r }] })),
  };
}

async function deploy(v: string) {
  host = files(v);
  const w = worker(v);
  await w.install();
  await w.activate();
  return w;
}
const shells = () => [...stores.keys()].filter((k) => k.startsWith('tileflow-shell-')).map((k) => k.slice(15));

beforeEach(() => {
  stores = new Map([['tileflow-fonts', new Map()]]);
  asked = [];
});

describe('service worker', () => {
  it('serves an older tab its own lazy files after a deploy, without asking the host', async () => {
    await deploy('a');
    const b = await deploy('b');
    asked = [];
    expect(await b.get('/assets/Floor3D-a.js')).toBe('3d a');
    expect(await b.get('/assets/Floor3D-b.js')).toBe('3d b');
    expect(asked).toEqual([]);
  });

  it('takes the page and the unhashed files from the current version only', async () => {
    await deploy('a');
    const b = await deploy('b');
    expect(await b.get('/icons/icon.svg')).toBe('icon b');
    host = {};
    stores.get('tileflow-shell-b')!.delete('/icons/icon.svg');
    expect(await b.get('/icons/icon.svg')).toBe('NOT_FOUND');
  });

  it('keeps three earlier versions, the newest ones, and no more', async () => {
    let w!: ReturnType<typeof worker>;
    for (const v of ['a', 'b', 'c', 'd', 'e', 'f']) w = await deploy(v);
    expect(shells()).toEqual(['c', 'd', 'e', 'f']);
    expect(stores.has('tileflow-fonts')).toBe(true);
    expect(await w.get('/assets/Floor3D-a.js')).toBe('NOT_FOUND');
    // Back to an older version: it is the current one, wherever its cache stands.
    await deploy('c');
    expect(shells()).toEqual(['c', 'd', 'e', 'f']);
  });

  it('leaves nothing behind when an install fails, and keeps a cache that was there', async () => {
    await deploy('a');
    host = { '/': 'page b' };
    await expect(worker('b').install()).rejects.toThrow();
    expect(shells()).toEqual(['a']);
    await expect(worker('a').install()).rejects.toThrow();
    expect(shells()).toEqual(['a']);
  });

  it('never answers for the API, or anything but a GET', async () => {
    const a = await deploy('a');
    expect(await a.get('/api/projects')).toBe('left to the network');
    expect(await a.get('/assets/App-a.js', 'cors', 'POST')).toBe('left to the network');
  });

  it('says which version it is', async () => {
    expect(await (await deploy('a')).version()).toBe('a');
  });
});
