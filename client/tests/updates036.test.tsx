import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { LOOK_EVERY_MS, useUpdates, versionOf, watchUpdates, workerFailed } from '../src/offline/updates';
import { canReload, countAttempt, isLoadError, lazyPart, partMessage } from '../src/components/Shell/PartBoundary';
import { finishPage } from '../vite.config';

const worker = (version: string | null) => ({ postMessage: (_m: unknown, [port]: any) => version !== null && port.postMessage(version) }) as unknown as ServiceWorker;
const settled = () => new Promise((r) => setTimeout(r, 30));

describe('is the installed version newer than this tab (036 R4)', () => {
  let on: Record<string, () => void>;
  let sw: { controller: ServiceWorker | null; addEventListener: (t: string, f: () => void) => void };
  let doc: { visibilityState: string; addEventListener: (t: string, f: () => void) => void };
  const takesOver = async (w: ServiceWorker) => {
    sw.controller = w;
    on.controllerchange();
    await settled();
  };
  beforeEach(() => {
    on = {};
    sw = { controller: null, addEventListener: (t, f) => (on[t] = f) };
    doc = { visibilityState: 'visible', addEventListener: (t, f) => (on[t] = f) };
    vi.stubGlobal('document', doc);
    useUpdates.setState({ ready: null, dismissed: null, workerFailed: false });
  });
  afterEach(() => vi.unstubAllGlobals());
  const watch = (mine: string, look = () => {}, now?: () => number) => watchUpdates(sw as never, mine, look, now);

  it('not on a first visit: the worker that arrives is this tab’s own version', async () => {
    watch('a');
    await takesOver(worker('a'));
    expect(useUpdates.getState().ready).toBeNull();
  });

  it('not for the page that brought the update: its first worker is the older one', async () => {
    sw.controller = worker('a');
    watch('b');
    on.visibilitychange();
    await settled();
    expect(useUpdates.getState().ready).toBeNull();
    await takesOver(worker('b'));
    expect(useUpdates.getState().ready).toBeNull();
  });

  it('in a tab that was open before, and again no longer after a roll back', async () => {
    sw.controller = worker('a');
    watch('a');
    await takesOver(worker('b'));
    expect(useUpdates.getState().ready).toBe('b');
    await takesOver(worker('a'));
    expect(useUpdates.getState().ready).toBeNull();
  });

  it('says nothing for a worker that does not answer', async () => {
    vi.useFakeTimers();
    const v = versionOf(worker(null));
    await vi.advanceTimersByTimeAsync(5000);
    vi.useRealTimers();
    expect(await v).toBeNull();
  });

  it('looks for a new version when the tab is shown again, not more than every half hour', () => {
    let t = 0;
    const look = vi.fn();
    watch('a', look, () => t);
    on.visibilitychange();
    expect(look).not.toHaveBeenCalled();
    t = LOOK_EVERY_MS;
    on.visibilitychange();
    on.visibilitychange();
    expect(look).toHaveBeenCalledTimes(1);
    t *= 2;
    doc.visibilityState = 'hidden';
    on.visibilitychange();
    expect(look).toHaveBeenCalledTimes(1);
  });

  it('a worker script that did not load is told from an error inside one', () => {
    workerFailed({ message: 'x is not a function' } as ErrorEvent);
    expect(useUpdates.getState().workerFailed).toBe(false);
    workerFailed({} as Event);
    expect(useUpdates.getState().workerFailed).toBe(true);
  });
});

describe('a part that fails (036 R3)', () => {
  it('knows a missing file in each browser’s words', () => {
    for (const m of ['Failed to fetch dynamically imported module: https://x/assets/a.js', 'error loading dynamically imported module', 'Importing a module script failed.', 'Unable to preload CSS for /assets/a.css']) expect(isLoadError(new TypeError(m))).toBe(true);
    expect(isLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isLoadError(null)).toBe(false);
  });

  it('advises a reload only where a reload helps', () => {
    const gone = new TypeError('Failed to fetch dynamically imported module');
    expect(partMessage('The 3D view', gone, true)).toMatch(/could not be loaded. Reload/);
    expect(partMessage('The 3D view', gone, false)).toMatch(/offline. Try again/);
    expect(partMessage('The 3D view', new Error('x'), true)).toMatch(/stopped working. The rest/);
    vi.stubGlobal('navigator', { onLine: false, serviceWorker: { controller: null } });
    expect(canReload()).toBe(false);
    vi.stubGlobal('navigator', { onLine: false, serviceWorker: { controller: {} } });
    expect(canReload()).toBe(true);
    vi.unstubAllGlobals();
  });

  it('asks for a file again after "Try again", and never by itself', async () => {
    const load = vi.fn(async () => Promise.reject(new TypeError('gone')));
    const Part = lazyPart(load);
    const render = () => {
      try {
        renderToString(<React.Suspense fallback="…"><Part /></React.Suspense>);
      } catch {
        /* React's server renderer throws what the part threw */
      }
      return settled();
    };
    await render();
    await render();
    await render();
    expect(load).toHaveBeenCalledTimes(1);
    countAttempt();
    await render();
    await render();
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('the built page (036 R2)', () => {
  const html = '<head>\n    <meta name="tileflow-build" content="" />\n    <script type="module" src="/assets/index-1.js"></script>\n    <link rel="stylesheet" crossorigin href="/assets/index-1.css">\n  </head>\n<body><div id="boot"></div>\n<div id="root"></div></body>';
  it('says its version and puts the stylesheet after the loading text', () => {
    const page = finishPage(html, 'abc');
    expect(page).toContain('content="abc"');
    expect(page.indexOf('index-1.css')).toBeGreaterThan(page.indexOf('id="boot"'));
    expect(page.match(/index-1\.css/g)).toHaveLength(1);
  });
  it('fails the build rather than ship a page it did not recognise', () => {
    expect(() => finishPage('<head></head>', 'abc')).toThrow();
  });
});
