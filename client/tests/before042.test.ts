import { writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { BEFORE, reset, setUp, whole } from './helpers042';
import before from './fixtures/before042.json';

afterAll(reset);

// Its bench's sealant was put right since: the corner walls' feet it covers no longer count.
describe('a job without stairs is what it was (written down at be79d56, before 042)', () => {
  const now = (name: string) => (setUp(name), whole());
  if (process.env.WRITE_042) writeFileSync(new URL('./fixtures/before042.json', import.meta.url), `${JSON.stringify(Object.fromEntries(Object.keys(BEFORE).map((n) => [n, now(n)])))}\n`);
  it.each(Object.keys(BEFORE))('%s', (name) => {
    expect(now(name)).toEqual((before as Record<string, unknown>)[name]);
  });
});
