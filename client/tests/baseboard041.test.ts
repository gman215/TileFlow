import { writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { BEFORE, everything, reset, setUp } from './helpers041';
import before from './fixtures/before041.json';

// 041 — a row of tile along the bottom of a room's walls.

afterAll(reset);

describe('a floor without a baseboard is what it was (written down at dacaddb, before 041)', () => {
  const now = (name: string) => (setUp(name), everything());
  if (process.env.WRITE_041) writeFileSync(new URL('./fixtures/before041.json', import.meta.url), `${JSON.stringify(Object.fromEntries(Object.keys(BEFORE).map((n) => [n, now(n)])), null, 1)}\n`);
  it.each(Object.keys(BEFORE))('%s', (name) => {
    expect(now(name)).toEqual((before as Record<string, unknown>)[name]);
  });
});
