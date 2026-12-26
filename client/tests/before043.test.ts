import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import before from './fixtures/before043.json';
import type { System } from './helpers038';
import { wallCases, wallFigures } from './helpers043';

// 043 — walls with level tops are what they were: figures written down at be79d56.
// The benches' sealant and tape were put right since: the corner walls' feet they cover no longer count.
const all = (['imperial', 'metric'] as System[]).flatMap((sys) => wallCases(sys).map(([name, run]): [string, () => unknown] => [`${sys}: ${name}`, () => JSON.parse(JSON.stringify(wallFigures(run, sys)))]));

describe('walls without a sloped top or a cap (written down at be79d56, before 043)', () => {
  if (process.env.WRITE_043) writeFileSync(new URL('./fixtures/before043.json', import.meta.url), `${JSON.stringify(Object.fromEntries(all.map(([name, now]) => [name, now()])), null, 1)}\n`);
  it.each(all)('%s', (name, now) => {
    expect(now()).toEqual((before as Record<string, unknown>)[name]);
  });
});
