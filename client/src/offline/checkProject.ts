import type { ProjectPayload } from '../hooks/useProjectActions';
// The server's own rules, not a copy: a copy would silently strip the next field
// added to a project. The module depends on zod alone (030 design, Import).
import { CreateProjectSchema } from '../../../server/src/validation';

/** More tiles than any real floor or wall; past this a layout would hang the worker on every visit. */
export const MAX_TILES = 1_000_000;

type Checked = { ok: true; payload: ProjectPayload } | { ok: false; reason: string };

const area = (v: { x: number; y: number }[]) => {
  const xs = v.map((p) => p.x);
  const ys = v.map((p) => p.y);
  return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
};

/** What the schema cannot say: that indexes and ids point at something, once, and that the tiles can be laid. */
function problem(p: ProjectPayload): string | null {
  const unique = (what: string, ids: string[]) => (new Set(ids).size === ids.length ? null : `two ${what} share an id`);
  const tiles = (what: string, mm2: number, t: { width: number; height: number }) => (mm2 / (t.width * t.height) > MAX_TILES ? `too many tiles in ${what}` : null);

  const shape = p.room.shape;
  const corners = shape?.boundary.vertices.length ?? 4;
  const inRoom = (wall: number | undefined) => wall === undefined || wall < corners;
  const anchor = (a: { kind: string; hole?: number; edge?: number } | null | undefined, holes: { vertices: unknown[] }[]) =>
    !a || a.hole === undefined || (a.hole < holes.length && (a.edge === undefined || a.edge < holes[a.hole].vertices.length));
  const sh = p.room.shower;
  if (!inRoom(shape?.referenceWall) || (sh?.drain.kind === 'linear' && !inRoom(sh.drain.wall)) || !inRoom(sh?.curb?.wall)) return 'the room refers to a wall it does not have';
  if (!anchor(shape?.anchor as Parameters<typeof anchor>[0], shape?.holes ?? [])) return 'the room refers to a cut-out it does not have';

  const plan = p.plan;
  const box = shape ? area(shape.boundary.vertices) : p.room.width * p.room.height;
  const inlay = p.mix?.inlay;
  const border = p.mix?.border;
  let found = plan
    ? null
    : tiles('the room', box, p.tileConfig) ?? (inlay ? tiles('the rug', inlay.width * inlay.height, inlay.tile) : null) ?? (border ? tiles('the border', box, border) : null);
  if (plan) {
    const all = plan.nodes.length ? area(plan.nodes.map((n) => n.position)) : 0;
    found =
      unique('corners', plan.nodes.map((n) => n.id)) ??
      unique('walls', plan.walls.map((w) => w.id)) ??
      unique('rooms', plan.rooms.map((r) => r.id)) ??
      unique('openings', plan.openings.map((o) => o.id)) ??
      unique('groups', plan.groups.map((g) => g.id));
    for (const r of plan.rooms) {
      if (!anchor(r.anchor as Parameters<typeof anchor>[0], r.holes)) found ??= 'a room refers to a cut-out it does not have';
      found ??= tiles('a room', all, r.tileConfig);
    }
    for (const g of plan.groups) found ??= tiles('a room', all, g.tileConfig);
  }
  const runs = p.walls ?? [];
  found ??= unique('wall runs', runs.map((r) => r.id));
  for (const r of runs) {
    found ??= unique('walls', r.panels.map((x) => x.id)) ?? unique('wall features', r.panels.flatMap((x) => x.features.map((f) => f.id)));
    found ??= tiles('the walls', r.panels.reduce((sum, x) => sum + x.width * x.height, 0), r.tileConfig);
  }
  return found;
}

export function checkProject(raw: unknown): Checked {
  const r = CreateProjectSchema.safeParse(raw);
  if (!r.success) {
    const { path, message } = r.error.issues[0];
    return { ok: false, reason: `${path.join('.') || 'project'}: ${message}` };
  }
  const payload = r.data as unknown as ProjectPayload;
  const reason = problem(payload);
  return reason ? { ok: false, reason } : { ok: true, payload };
}
