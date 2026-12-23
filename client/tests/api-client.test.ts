import { afterEach, expect, it, vi } from 'vitest';
import { api, ApiError, NoBackendError } from '../src/api/client';
import { isNetworkFailure } from '../src/offline/localProject';

afterEach(() => vi.unstubAllGlobals());

const answer = (status: number, type: string, body: string) => vi.stubGlobal('fetch', async () => new Response(body, { status, headers: { 'content-type': type } }));
const list = () => api.listProjectSummaries().then(() => null, (e) => e);
const JSON_TYPE = 'application/json; charset=utf-8';

it('reads a missing backend from what a static host answers', async () => {
  for (const [status, type, body] of [
    [404, 'text/plain; charset=utf-8', 'The page could not be found\n\nNOT_FOUND'],
    [404, JSON_TYPE, '{"error":{"code":"404","message":"The page could not be found"}}'],
    [405, 'text/html', '<h1>Method Not Allowed</h1>'],
    [200, 'text/html', '<!doctype html><div id="root"></div>'],
  ] as const) {
    answer(status, type, body);
    expect(await list(), `${status} ${type}`).toBeInstanceOf(NoBackendError);
  }
});

it('keeps a real refusal an error, whatever its body', async () => {
  answer(400, JSON_TYPE, '{"error":"Validation error","details":[{"path":["room","width"],"message":"Too big"}]}');
  expect(await list()).toMatchObject({ status: 400, message: 'Validation error (room.width: Too big)' });
  answer(500, JSON_TYPE, '{"error":"Internal server error"}');
  expect(await list()).toMatchObject({ status: 500, message: 'Internal server error' });
  answer(500, 'text/plain', '');
  expect(await list()).toBeInstanceOf(ApiError);
  answer(502, 'text/html', '<html>');
  expect(await list()).toBeInstanceOf(ApiError);
  answer(200, JSON_TYPE, '{"not":"a list"}');
  expect(await list()).toBeInstanceOf(ApiError);
});

it('tells a project deleted on the server from a server that is not there', async () => {
  answer(404, JSON_TYPE, '{"error":"Project not found"}');
  const e = await api.getProject('x').catch((x) => x);
  expect(e).toMatchObject({ status: 404, gone: true });
});

it('calls only a missing network a network failure', async () => {
  expect(isNetworkFailure(new TypeError('Failed to fetch'))).toBe(true);
  expect(isNetworkFailure(new DOMException('slow', 'TimeoutError'))).toBe(true);
  vi.stubGlobal('navigator', { onLine: false });
  expect(isNetworkFailure(new ApiError('no', 500))).toBe(false);
  expect(isNetworkFailure(new NoBackendError())).toBe(false);
});
