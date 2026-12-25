import { writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { layoutRun, DEFAULT_OPTIMIZATION_CONFIG as C } from '@tileflow/geometry';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import before from './fixtures/before039.json';
import { everything, type System } from './helpers038';
import { bandRuns, floorFigures, floors, layFloor, savedDesign } from './helpers039';

// 039 — a job with no bench and no tiled curb is what it was: figures written down at dacaddb.
const initial = store.getState();
beforeEach(() => store.setState(initial, true));
afterEach(() => store.setState(initial, true));

const all = (['imperial', 'metric'] as System[]).flatMap((sys) => [
  ...floors.map(([name, make]): [string, () => unknown] => [
    `${sys}: ${name}`,
    () => {
      make(sys);
      layFloor();
      return { ...floorFigures(sys), saved: savedDesign() };
    },
  ]),
  ...bandRuns(sys).map(([name, run]): [string, () => unknown] => [`${sys}: ${name}`, () => ({ ...everything(run, sys), band: layoutRun(run, C).band!.total })]),
]);

describe('without a bench or a tiled curb (written down at dacaddb, before 039)', () => {
  if (process.env.WRITE_039) {
    const out: Record<string, unknown> = {};
    for (const [name, now] of all) {
      store.setState(initial, true);
      out[name] = now();
    }
    store.setState(initial, true);
    writeFileSync(new URL('./fixtures/before039.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
  }
  it.each(all)('%s', (name, now) => {
    expect(JSON.parse(JSON.stringify(now()))).toEqual((before as Record<string, unknown>)[name]);
  });
});
