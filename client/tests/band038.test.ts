import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import before from './fixtures/before038.json';
import { cases, everything, type System } from './helpers038';

// 038 — one accent band round a wall run.

describe('a run without a band is what it was (written down at 8593525, before 038)', () => {
  const all = (['imperial', 'metric'] as System[]).flatMap((system) => cases(system).map(([name, run]) => [`${system}: ${name}`, () => JSON.parse(JSON.stringify(everything(run, system)))] as const));
  if (process.env.WRITE_038) writeFileSync(new URL('./fixtures/before038.json', import.meta.url), `${JSON.stringify(Object.fromEntries(all.map(([n, f]) => [n, f()])), null, 1)}\n`);
  it.each(all)('%s', (name, now) => {
    expect(now()).toEqual((before as Record<string, unknown>)[name]);
  });
});
