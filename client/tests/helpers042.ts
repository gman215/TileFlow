import { cutListSignature } from '../src/components/Job/ticks';
import { runJob as runData } from '../src/components/Job/useJobData';
import { laidRun, runJob } from '../src/ai/job';
import { captureStateNow } from '../src/components/Proposal/useCapture';
import { jobExtras } from '../src/hooks/useMaterials';
import { floorLeftOut } from '../src/store/floorCount';
import { useOrderStore } from '../src/store/orderStore';
import { usePriceListStore } from '../src/store/priceListStore';
import { useTileFlowStore as store } from '../src/store/tileFlowStore';
import { settingChoices, startSetting } from '../src/utils/setting';
import { materialLines } from '../src/utils/materials';
import { SETTING_KEYS } from '@tileflow/geometry';
import { BEFORE as FLOORS, everything, FT, IN, layAll, reset, s, twoRooms } from './helpers041';
import { appFigures } from './helpers037';

export { appFigures, everything, FT, IN, layAll, reset, s };

/** 042 — every kind of job there was before stairs, each part of it that is counted, and the setting materials all on. */
export const BEFORE: Record<string, () => void> = {
  ...FLOORS,
  'walls only': () => {
    s().addRun('shower');
    s().setBench(s().wallRuns[0].id, s().wallRuns[0].panels[1].id, { on: true });
    s().setBand(s().wallRuns[0].id, { on: true });
  },
  'plan and its walls': () => {
    twoRooms();
    const room = s().plan!.rooms[0].id;
    s().addRunFromPlan(room, [...new Set(s().derived!.rooms.get(room)!.edgeWalls)]);
  },
  'floor with a baseboard': () => {
    store.setState({ room: { width: 8 * FT, height: 10 * FT }, tileConfig: { width: 12 * IN, height: 24 * IN, grout: IN / 8, pattern: 'grid' } });
    s().setBaseboard({ on: true, height: 4 * IN, source: 'floor', corner: 'mitre' });
  },
};

export function setUp(name: string) {
  reset();
  BEFORE[name]();
  layAll();
}

/** Everything the job counts, as text that ids do not change. */
export function whole() {
  const st = s();
  const ids = [...(st.plan ? [...st.plan.rooms, ...st.plan.walls, ...st.plan.nodes, ...st.plan.openings, ...st.plan.groups] : []), ...st.wallRuns, ...st.wallRuns.flatMap((r) => r.panels)].map((x) => x.id);
  const { surfaces } = appFigures();
  const choices = settingChoices(surfaces, st);
  for (const k of SETTING_KEYS) useOrderStore.getState().setSetting(k, startSetting(k, choices));
  const setting = materialLines(surfaces, {}, usePriceListStore.getState().list, 'imperial', jobExtras()).map((m) => [m.name, m.qty, m.unit, m.need]);
  const runs = st.wallRuns.map((r) => {
    const laid = laidRun(r.id)!;
    const job = runData(laid.run, laid.layout, 'imperial', st.boxSizes, 10);
    return [cutListSignature(job.rows), job.regions.map((g) => cutListSignature(g.rows)), job.order, runJob(r.id)];
  });
  const out = { floorOut: floorLeftOut(st, useOrderStore.getState().floor), off: captureStateNow().floorOff, choices, setting, runs };
  return JSON.parse(ids.reduce((t, id, i) => t.split(id).join(`id${i}`), JSON.stringify({ ...out, all: everything() })));
}
