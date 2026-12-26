import { writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import type { SettingKey } from '@tileflow/geometry';
import { estimateJob, jobNow } from '../src/ai/job';
import { projectPayload } from '../src/hooks/useProjectActions';
import { captureSurfaces } from '../src/components/Proposal/capture';
import { captureStateNow } from '../src/components/Proposal/useCapture';
import { useOrderStore } from '../src/store/orderStore';
import { useJointPrefs } from '../src/store/showerPrefs';
import { settingChoices, startSetting } from '../src/utils/setting';
import { BEFORE, everything, reset, s, setUp } from './helpers041';
import before from './fixtures/before044.json';

// 044 — a job with no heated floor is what it was: figures written down at be79d56,
// alone, and with every one of 040's items on and the joints drawn.
const KEYS: SettingKey[] = ['board', 'membrane', 'primer', 'spacers', 'clips', 'sealant', 'trim'];

function now(name: string) {
  setUp(name);
  const alone = everything();
  const choices = settingChoices(captureSurfaces(captureStateNow(), useOrderStore.getState()).surfaces, s());
  for (const k of KEYS) useOrderStore.getState().setSetting(k, startSetting(k, choices) as never);
  useOrderStore.getState().setSetting('membrane', { places: choices.map((c) => c.id), kind: 'sheet' });
  useOrderStore.getState().setSetting('sealant', { places: choices.map((c) => c.id) });
  useJointPrefs.setState({ joints: true, exposure: null });
  const materials = jobNow().materials.map((m) => [m.name, m.qty, m.unit, m.need, m.how.replace(/ — .*/, '')]);
  const estimate = estimateJob()!.lines.map((l) => [l.item, l.quantity, l.unit]);
  useJointPrefs.setState({ joints: false, exposure: null });
  return JSON.parse(JSON.stringify({ alone, materials, estimate, savedRoom: projectPayload().room }));
}

afterAll(reset);

describe('without a heated floor (written down at be79d56, before 044)', () => {
  if (process.env.WRITE_044) writeFileSync(new URL('./fixtures/before044.json', import.meta.url), `${JSON.stringify(Object.fromEntries(Object.keys(BEFORE).map((n) => [n, now(n)])), null, 1)}\n`);
  it.each(Object.keys(BEFORE))('%s', (name) => {
    expect(now(name)).toEqual((before as Record<string, unknown>)[name]);
  });
});
