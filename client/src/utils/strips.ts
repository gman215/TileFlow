/** 045 — doorway strips in words: their names, which doors they are at, and what the job buys. */
import { STRIP_KINDS, stripNeeds, stripsOf, type DerivedFloors, type DoorStrip, type Opening, type Plan, type StripKind, type StripNeed } from '@tileflow/geometry';
import { formatWithUnit, type MeasurementSystem } from './measurements';

export const STRIP_NAMES: Record<StripKind, string> = {
  flat: 'Flat edge strip',
  reducer: 'Reducer strip',
  't-bar': 'T-bar strip',
  stone: 'Stone threshold',
};
/** Which one, by the floor on the other side. */
export const STRIP_HELP: Record<StripKind, string> = {
  flat: 'The next floor is level with the tile. It goes in the thinset, so have it before you tile. Its height is the tile’s thickness.',
  reducer: 'The next floor is lower. Most are set in the thinset, so have it before you tile.',
  't-bar': 'Both floors are level, with a gap between them that it covers. It goes in last.',
  stone: 'A stone sill across the opening, usual at a bathroom door. Buy it at least this long and cut it to fit.',
};

/** Named for a doorway's strip, as makers and shops do. */
export const isStrip = (name: string) => /\b(transitions?|thresholds?|saddles?|reducers?|t-?bars?|t-?mou?ld(ing)?s?|doorway strips?|(flat|carpet|door) (edge )?strips?)\b/i.test(name);

/** Doors are measured as tile is cut: to 1/16 in, or a mm. */
export const stripLength = (mm: number, system: MeasurementSystem) => formatWithUnit(mm, system === 'imperial' ? { unit: 'inches', imperialFormat: 'fraction-inches' } : { unit: 'mm', imperialFormat: 'decimal' });

type WithPlan = { plan: Plan | null; derived: DerivedFloors | null };

/** The rooms a door is between, by name; one that opens out of the plan has one. */
export function doorRooms({ plan, derived }: WithPlan, o: Opening): { id: string; name: string }[] {
  return (plan?.rooms ?? []).filter((r) => {
    const d = derived?.rooms.get(r.id);
    return d?.status === 'ok' && d.edgeWalls.includes(o.wallId) && touches(plan!, d.finishBoundary?.vertices ?? [], o);
  }).map(({ id, name }) => ({ id, name }));
}

/** A wall can run past several rooms: is the middle of the door along an edge of this one? */
function touches(plan: Plan, ring: { x: number; y: number }[], o: Opening): boolean {
  const w = plan.walls.find((x) => x.id === o.wallId);
  const at = (id?: string) => plan.nodes.find((n) => n.id === id)?.position;
  const [a, b] = [at(w?.a), at(w?.b)];
  if (!a || !b) return false;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const along = (p: { x: number; y: number }) => (p.x - a.x) * u.x + (p.y - a.y) * u.y;
  const off = (p: { x: number; y: number }) => Math.abs((p.x - a.x) * -u.y + (p.y - a.y) * u.x);
  const assembly = plan.assemblies.find((x) => x.id === w!.assemblyId);
  const thick = (assembly?.layers ?? []).reduce((s, l) => s + l.thickness, 0) + 1;
  return ring.some((p, i) => {
    const q = ring[(i + 1) % ring.length];
    return off(p) <= thick && off(q) <= thick && Math.min(along(p), along(q)) <= o.center && Math.max(along(p), along(q)) >= o.center;
  });
}

export const doorName = (s: WithPlan, o: Opening) => doorRooms(s, o).map((r) => r.name).join(' – ') || 'Door';

/** The strips the job buys: none for a single floor that is not counted (029), whose doorways they are. */
export const jobStrips = (s: { strips?: DoorStrip[]; plan: Plan | null; floorOff?: boolean }) => (s.floorOff && !s.plan ? [] : stripsOf(s.strips ?? [], s.plan));

/** The strips at the doors of one plan room. */
export function roomStrips(s: WithPlan & { strips: DoorStrip[] }, roomId: string) {
  return stripsOf(s.strips, s.plan).filter((x) => {
    const o = x.openingId !== undefined && s.plan?.openings.find((y) => y.id === x.openingId);
    return o && doorRooms(s, o).some((r) => r.id === roomId);
  });
}

/** Lengths in words, each width once: "3 × 32 in", "30 in" */
function each(lengths: number[], system: MeasurementSystem): string[] {
  const n = new Map<string, number>();
  for (const l of lengths) n.set(stripLength(l, system), (n.get(stripLength(l, system)) ?? 0) + 1);
  return [...n].map(([l, c]) => (c > 1 ? `${c} × ${l}` : l));
}

/** "T-bar strip 32 in; Stone threshold 2 × 30 in" */
export const stripsText = (list: { kind: StripKind; length: number }[], system: MeasurementSystem) =>
  STRIP_KINDS.filter((k) => list.some((x) => x.kind === k)).map((k) => `${STRIP_NAMES[k]} ${each(list.filter((x) => x.kind === k).map((x) => x.length), system).join(', ')}`).join('; ');

/** What a material line says of one kind. */
export function stripWords(n: StripNeed, system: MeasurementSystem) {
  if (n.kind === 'stone')
    return { name: STRIP_NAMES.stone, unit: `${n.qty === 1 ? 'piece' : 'pieces'} (${stripLength(n.size, system)})`, need: n.lengths.length > 1 ? `one for each of ${n.lengths.length} doorways` : 'one doorway', how: 'that long or longer, and cut to fit' };
  return {
    name: STRIP_NAMES[n.kind],
    unit: `${n.qty === 1 ? 'length' : 'lengths'} (${system === 'imperial' ? '8 ft 2 1/2 in' : '2.5 m'})`,
    need: each(n.lengths, system).join(' + '),
    how: n.joined ? 'a doorway is wider than one length, so its strip has a joint' : 'each doorway in one piece',
  };
}

export const stripLines = (list: { kind: StripKind; length: number }[], system: MeasurementSystem) => stripNeeds(list).map((n) => ({ qty: n.qty, ...stripWords(n, system) }));
