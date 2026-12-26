import { deriveFloors, roomBase, stairTileCount, toLayoutRoom, type CurbTile, type Room, type RoomBase, type RoomMix, type StairFlight, type TileConfig } from '@tileflow/geometry';
import { settingsOf } from '../store/planHelpers';
import type { ProjectPayload } from '../hooks/useProjectActions';
// The server's own rules, not a copy: a copy would silently strip the next field
// added to a project. The module depends on zod alone (030 design, Import).
import { CreateProjectSchema } from '../../../server/src/validation';

/**
 * The most tiles a file's project may come to, all surfaces together: about 1 in
 * mosaic over 700 ft². Drawing is what limits it — 100 000 hold a slow machine up
 * for some 40 s, but the project can still be deleted after a reload; 200 000 took
 * the page down.
 */
export const MAX_TILES = 100_000;

type Checked = { ok: true; payload: ProjectPayload } | { ok: false; reason: string };

const extent = (v: { x: number; y: number }[]) => {
  const xs = v.map((p) => p.x);
  const ys = v.map((p) => p.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

/** What the schema cannot say: that indexes and ids point at something, once, and that the tiles can be laid. */
function problem(p: ProjectPayload): string | null {
  const unique = (what: string, ids: string[]) => (new Set(ids).size === ids.length ? null : `two ${what} share an id`);
  let total = 0;
  const count = (mm2: number, t: { width: number; height: number }) => {
    total += mm2 / (t.width * t.height);
  };

  const countMix = (w: number, h: number, mix: Pick<RoomMix, 'border' | 'inlay'> | null | undefined) => {
    if (mix?.inlay) count(mix.inlay.width * mix.inlay.height, mix.inlay.tile);
    // A band round the edge, near enough: an L's outline is its box's.
    if (mix?.border) count(2 * (w + h) * mix.border.rows * mix.border.height, mix.border);
  };

  // 041 — a piece at a time along every wall it is on.
  const countBase = (base: RoomBase | null | undefined, floor: Pick<TileConfig, 'width' | 'height'>) => {
    if (!base) return;
    const long = base.rings.flatMap((r) => r.edges).reduce((sum, e) => sum + Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y), 0);
    count(long, { width: base.source === 'own' && base.tile ? base.tile.width : Math.max(floor.width, floor.height), height: 1 });
  };

  const shape = p.room.shape;
  const corners = shape?.boundary.vertices.length ?? 4;
  const inRoom = (wall: number | undefined) => wall === undefined || wall < corners;
  const anchor = (a: { kind: string; hole?: number; edge?: number } | null | undefined, holes: { vertices: unknown[] }[]) =>
    !a || a.hole === undefined || (a.hole < holes.length && (a.edge === undefined || a.edge < holes[a.hole].vertices.length));
  const sh = p.room.shower;
  const baseboard = p.plan ? undefined : p.mix?.baseboard;
  if (!inRoom(shape?.referenceWall) || (sh?.drain.kind === 'linear' && !inRoom(sh.drain.wall)) || !inRoom(sh?.curb?.wall) || [...(baseboard?.skip ?? []), ...(baseboard?.openings ?? []).map((g) => g.wall)].some((w) => !inRoom(w))) return 'the room refers to a wall it does not have';
  if (!anchor(shape?.anchor as Parameters<typeof anchor>[0], shape?.holes ?? [])) return 'the room refers to a cut-out it does not have';

  // 039 — a tiled curb: its top and both faces, at most the way round.
  const countCurb = (r: { curbTile?: CurbTile; shower?: { curb: { height: number } | null } | null }, w: number, h: number, field: { width: number; height: number }) => {
    if (r.curbTile?.on && r.shower?.curb) count(Math.min(r.curbTile.length ?? Infinity, w + h) * (r.curbTile.width + 2 * r.shower.curb.height), r.curbTile.tile ?? field);
  };
  const plan = p.plan;
  const { w, h } = shape ? extent(shape.boundary.vertices) : { w: p.room.width, h: p.room.height };
  if (!plan) {
    count(w * h, p.tileConfig);
    countMix(w, h, p.mix);
    countBase(roomBase(p.room as Room, baseboard), p.tileConfig);
    countCurb(p.room, w, h, p.tileConfig);
  }
  let found: string | null = null;
  if (plan) {
    found =
      unique('corners', plan.nodes.map((n) => n.id)) ??
      unique('walls', plan.walls.map((w) => w.id)) ??
      unique('rooms', plan.rooms.map((r) => r.id)) ??
      unique('openings', plan.openings.map((o) => o.id)) ??
      unique('groups', plan.groups.map((g) => g.id));
    for (const r of plan.rooms) {
      if (!anchor(r.anchor as Parameters<typeof anchor>[0], r.holes)) found ??= 'a room refers to a cut-out it does not have';
    }
    // By each room's own floor: small mosaic in one bathroom of a large house is fine.
    if (!found) {
      const floors = deriveFloors(plan);
      for (const r of plan.rooms) {
        const d = floors.rooms.get(r.id);
        const laid = d && toLayoutRoom(d, r);
        if (!laid) continue;
        count(laid.room.width * laid.room.height, settingsOf(plan, r).tileConfig);
        countMix(laid.room.width, laid.room.height, r.mix); // 031
        countBase(laid.room.base, settingsOf(plan, r).tileConfig);
        if (laid.room.shower) countCurb(r, laid.room.width, laid.room.height, settingsOf(plan, r).tileConfig);
      }
    }
  }
  const runs = p.walls ?? [];
  found ??= unique('wall runs', runs.map((r) => r.id));
  for (const r of runs) {
    found ??= unique('walls', r.panels.map((x) => x.id)) ?? unique('wall features', r.panels.flatMap((x) => x.features.map((f) => f.id)));
    count(r.panels.reduce((sum, x) => sum + x.width * x.height, 0), r.tileConfig);
    // 038 — an accent band round the walls.
    if (r.band?.on) count(r.panels.reduce((sum, x) => sum + x.width, 0) * r.band.rows * r.band.tile.height, r.band.tile);
    // 039 — a bench: its top, front and two ends.
    for (const x of r.panels) {
      const b = x.bench;
      const w = Math.min(b?.width ?? x.width, x.width);
      if (b?.on) count(w * b.depth + (w + 2 * b.depth) * b.height, b.tile ?? r.tileConfig);
    }
    // 043 — a half wall's cap.
    for (const x of r.panels) if (x.cap?.on) count(x.width * x.cap.depth, x.cap.tile ?? r.tileConfig);
    // 032 — a niche's back and returns, and both faces of each shelf.
    for (const f of r.panels.flatMap((x) => x.features)) {
      const n = f.interior;
      if (n?.tiled) count(f.width * f.height + 2 * (f.width + f.height) * n.depth + 2 * (n.shelves?.length ?? 0) * f.width * n.depth, n.tile ?? r.tileConfig);
    }
  }
  // 042 — flights of stairs, every step of them.
  const flights: StairFlight[] = p.mix?.stairs ?? [];
  found ??= unique('stairs', [...runs, ...flights].map((f) => f.id));
  found ??= unique('doorway strips', (p.mix?.strips ?? []).map((s) => s.id));
  for (const f of flights) total += stairTileCount(f);
  return found ?? (total > MAX_TILES ? 'it has too many tiles to lay out' : null);
}

export function checkProject(raw: unknown): Checked {
  const r = CreateProjectSchema.safeParse(raw);
  if (!r.success) {
    const { path, message } = r.error.issues[0];
    return { ok: false, reason: `${path.join('.') || 'project'}: ${message}` };
  }
  const payload = r.data as unknown as ProjectPayload;
  let reason: string | null;
  try {
    reason = problem(payload);
  } catch {
    reason = 'its walls cannot be worked out';
  }
  return reason ? { ok: false, reason } : { ok: true, payload };
}
