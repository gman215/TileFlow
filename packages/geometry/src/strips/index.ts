/**
 * 045 — the strips that finish a tiled floor at its doorways. Metal ones are
 * cut from stock lengths, each doorway in one piece; a stone threshold is
 * bought by the piece.
 */
import type { Opening, Plan, Vec2 } from '../types';
import { assemblyMap, faceOffsets, nodeMap } from '../plan/walls';

export type StripKind = 'flat' | 'reducer' | 't-bar' | 'stone';
export const STRIP_KINDS: StripKind[] = ['flat', 'reducer', 't-bar', 'stone'];

/** One doorway's. On a plan it is a door's, and as wide as that door unless it has a length of its own. */
export interface DoorStrip {
  id: string;
  kind: StripKind;
  /** mm; left out only with an `openingId` */
  length?: number;
  openingId?: string;
}

/** Metal profiles are sold in 2.5 m (8 ft 2 1/2 in). */
export const STRIP_STOCK = 2500;
/** What a saw cut takes, mm */
const KERF = 3;

/** The strips that still have their doorway, with their lengths. */
export function stripsOf(strips: DoorStrip[], plan: Pick<Plan, 'openings'> | null): (DoorStrip & { length: number })[] {
  return strips.flatMap((s) => {
    if (s.openingId === undefined) return s.length ? [{ ...s, length: s.length }] : [];
    const o = plan?.openings.find((x) => x.id === s.openingId && x.kind !== 'window');
    return o ? [{ ...s, length: s.length ?? o.roughWidth }] : [];
  });
}

export interface StripNeed {
  kind: StripKind;
  /** Stock lengths, or for stone the pieces of this length */
  qty: number;
  /** What one is, mm: the stock, or for stone the doorway */
  size: number;
  /** The doorways', longest first, mm */
  lengths: number[];
  /** A doorway is wider than the stock, so its strip has a joint */
  joined: boolean;
}

/** How many stock lengths the pieces come from, none of them joined: longest first, each in the first length with room. */
export function stockFor(pieces: number[], stock: number): number {
  const left: number[] = [];
  let whole = 0;
  for (const p of [...pieces].sort((a, b) => b - a)) {
    whole += Math.floor((p + 1e-6) / stock);
    const rest = p - Math.floor((p + 1e-6) / stock) * stock;
    if (rest <= 1e-3) continue;
    const i = left.findIndex((l) => l >= rest - 1e-6);
    if (i < 0) left.push(stock - rest - KERF);
    else left[i] -= rest + KERF;
  }
  return whole + left.length;
}

export function stripNeeds(strips: { kind: StripKind; length: number }[]): StripNeed[] {
  return STRIP_KINDS.flatMap((kind): StripNeed[] => {
    const lengths = strips.filter((s) => s.kind === kind).map((s) => s.length).sort((a, b) => b - a);
    if (!lengths.length) return [];
    if (kind !== 'stone') return [{ kind, qty: stockFor(lengths, STRIP_STOCK), size: STRIP_STOCK, lengths, joined: lengths[0] > STRIP_STOCK + 1e-6 }];
    const sizes = [...new Set(lengths.map(Math.round))];
    return sizes.map((size) => {
      const same = lengths.filter((l) => Math.round(l) === size);
      return { kind, qty: same.length, size: same[0], lengths: same, joined: false };
    });
  });
}

/** Where a door's strip lies, plan space: across the opening, on the line its two floors meet at (`doorwayStrips`). */
export function stripLine(plan: Plan, o: Opening): [Vec2, Vec2] | null {
  const wall = plan.walls.find((w) => w.id === o.wallId);
  const assembly = wall && assemblyMap(plan).get(wall.assemblyId);
  const nodes = nodeMap(plan);
  const a = wall && nodes.get(wall.a)?.position;
  const b = wall && nodes.get(wall.b)?.position;
  const len = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
  if (!wall || !assembly || !a || !b || len < 1e-9) return null;
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const f = faceOffsets(wall, assembly, 'finish');
  const side = o.side ?? 'left';
  const far = side === 'left' ? 'right' : 'left';
  const how = o.floorTransition ?? 'centerline';
  const off = how === 'centerline' ? (f.left + f.right) / 2 : how === 'through' ? f[far] : f[side];
  const at = (s: number): Vec2 => ({ x: a.x + u.x * s - u.y * off, y: a.y + u.y * s + u.x * off });
  return [at(o.center - o.roughWidth / 2), at(o.center + o.roughWidth / 2)];
}
