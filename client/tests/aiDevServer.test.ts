import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { aiDevServer } from '../vite.config';

// Exercise the Connect middleware without opening a port or contacting a provider.
function serve(body: ReadableStream<Uint8Array>) {
  const res = Object.assign(new PassThrough(), { setHeader: vi.fn() });
  const logError = vi.fn();
  const use = vi.fn();
  const plugin = aiDevServer();
  if (typeof plugin.configureServer !== 'function') throw new Error('Missing dev middleware');
  const server = {
    middlewares: { use },
    config: { logger: { error: logError } },
    ssrLoadModule: async () => ({ GET: () => new Response(body) }),
  };
  plugin.configureServer.call({} as never, server as never);
  const request = { method: 'GET', url: '/api/ai/health', headers: {} };
  const done = use.mock.calls[0][0](request, res, vi.fn());
  return { res, done, logError };
}

describe('local AI response streaming', () => {
  it('delivers partial text and handles a subsequent upstream failure', async () => {
    let upstream!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start(controller) { upstream = controller; } });
    const { res, done, logError } = serve(body);
    const firstChunk = once(res, 'data');
    upstream.enqueue(new TextEncoder().encode('First line'));
    const [chunk] = await firstChunk;
    expect(chunk.toString()).toBe('First line');

    upstream.error(new Error('stream interrupted'));
    await done;
    expect(res.destroyed).toBe(true);
    expect(logError).toHaveBeenCalledWith(expect.stringContaining('stream interrupted'));
  });

  it('cancels the upstream response when the browser disconnects', async () => {
    const cancel = vi.fn();
    const { res, done } = serve(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array([1])); },
      cancel,
    }));
    await once(res, 'data');
    res.destroy();
    await done;
    expect(cancel).toHaveBeenCalledOnce();
  });
});
