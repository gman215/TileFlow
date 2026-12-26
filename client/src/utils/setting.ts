/**
 * 040 — what the store knows that a captured surface does not: corners, edges,
 * showers, and the board already in a plan's walls. And what the job looks like
 * it needs, for the panel to suggest. The engine does the counting.
 */
import { floorPlace, isLargeTile, NEEDS_GEOMETRY, placeId, resolveRun, runPlace, stairPlace, toLayoutRoom, type Exposure, type JobSetting, type PatternType, type Room, type SettingKey, type SettingPlace } from '@tileflow/geometry';
import { SINGLE_ROOM } from '../store/orderStore';
import { settingsOf } from '../store/planHelpers';
import { stairLayout } from '../store/stairs';
import { closerJoints, exposureFor } from '../store/showerPrefs';
import type { CaptureState } from '../components/Proposal/capture';
import type { OptionSurface } from '../components/Proposal/types';

type State = CaptureState & { room: Room };

export const needsPlaces = (s: JobSetting | undefined) => NEEDS_GEOMETRY.some((k) => s?.[k]);

/** The rooms and runs as they are laid now. `exposure` is 016's, so the joints are the ones it shows. */
export function settingPlaces(s: State, exposure: Exposure | null): SettingPlace[] {
  const out: SettingPlace[] = [];
  if (s.plan) {
    for (const r of s.plan.rooms) {
      const d = s.derived?.rooms.get(r.id);
      const lr = d && toLayoutRoom(d, r);
      if (lr && s.roomLayouts[r.id]) out.push(floorPlace(r.id, lr.room, s.roomLayouts[r.id], settingsOf(s.plan, r).tileConfig, exposureFor(exposure, closerJoints(lr.room))));
    }
  } else if (!s.floorOff && s.layout) out.push(floorPlace(SINGLE_ROOM, s.room, s.layout, s.tileConfig, exposureFor(exposure, closerJoints(s.room))));
  for (const run of s.wallRuns) {
    const layout = s.runLayouts[run.id];
    if (layout?.total) out.push(runPlace(resolveRun(run, s.plan, s.derived).run, layout, s.plan, s.derived));
  }
  for (const f of s.stairs ?? []) out.push(stairPlace(f, stairLayout(f)));
  return out;
}

export interface SettingChoice {
  id: string;
  name: string;
  kind: 'floor' | 'wall';
  /** Looks wet: a sloped shower floor, a wall of that room, or a run called a shower or a tub */
  wet: boolean;
  /** A sloped shower floor, tiled on its mud bed */
  sloped: boolean;
  /** 042 — a flight of stairs: its treads and risers */
  stairs?: true;
}

/** The job's rooms and runs, to tick. */
export function settingChoices(surfaces: Pick<OptionSurface, 'id' | 'kind' | 'name'>[], s: Pick<State, 'plan' | 'room' | 'wallRuns' | 'stairs'>): SettingChoice[] {
  const sloped = (id: string) => Boolean(s.plan ? s.plan.rooms.find((r) => r.id === id)?.shower : id === SINGLE_ROOM && s.room.shower);
  const out = new Map<string, SettingChoice>();
  for (const x of surfaces) {
    const id = placeId(x.id);
    if (out.has(id)) continue;
    const run = s.wallRuns.find((r) => r.id === id);
    const flight = s.stairs?.find((f) => f.id === id);
    const name = run?.name ?? flight?.name ?? s.plan?.rooms.find((r) => r.id === id)?.name ?? (x.id === id ? x.name.replace(/ — field$/, '') : 'Floor');
    const wet = sloped(id) || Boolean(run && (/shower|tub|bath|steam|wet/i.test(run.name) || run.panels.some((p) => p.source && sloped(p.source.roomId))));
    out.set(id, { id, name, kind: run ? 'wall' : x.kind, wet, sloped: sloped(id), ...(flight ? { stairs: true as const } : {}) });
  }
  return [...out.values()];
}

/** What an item starts with when it is turned on: shown ticked, for the user to change. */
export function startSetting(key: SettingKey, choices: SettingChoice[]): JobSetting[SettingKey] {
  const ids = (of: (c: SettingChoice) => boolean) => choices.filter(of).map((c) => c.id);
  switch (key) {
    case 'board':
      return { places: ids((c) => !c.sloped), sheet: 'small' };
    case 'membrane':
      return { places: ids((c) => c.wet), kind: 'liquid' };
    case 'primer':
      return { places: ids(() => true) };
    case 'sealant':
      return { places: ids((c) => c.kind === 'wall' || c.sloped || Boolean(c.stairs)) };
    case 'trim':
      return { stock: 'short' };
    default:
      return {};
  }
}

/** Why the job looks like it needs an item that is off. Never in the list or the order. */
export function settingReason(key: SettingKey, choices: SettingChoice[], surfaces: OptionSurface[]): string | null {
  const names = (list: SettingChoice[]) => list.map((c) => c.name).join(', ');
  const wet = choices.filter((c) => c.wet);
  if (key === 'membrane' && wet.length) return `${names(wet)} ${wet.length > 1 ? 'look' : 'looks'} like a wet area`;
  if (key === 'clips' && surfaces.some((s) => !s.sheets && isLargeTile({ ...s.tile, pattern: s.tile.pattern as PatternType }))) return 'large tile, over 15 in (380 mm) on a side';
  if (key === 'sealant' && choices.some((c) => c.kind === 'wall' || c.sloped || c.stairs)) return 'corners and wall-to-floor joints take sealant, not grout';
  if (key === 'trim' && surfaces.some((s) => (s.trimMm ?? 0) > 0)) return choices.some((c) => c.stairs) ? (choices.some((c) => c.kind === 'wall' && !c.stairs) ? 'the walls and stairs have finished edges' : 'the edge of every step is finished') : 'the walls have finished edges';
  return null;
}
