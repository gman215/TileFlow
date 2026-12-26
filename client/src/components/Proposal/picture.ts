/**
 * 022 AC-1.4, 1.6 — the pictures an option carries: the floor in its Finish
 * look, drawn flat on a 2D canvas, and up to two wall runs in 3D (020's
 * off-screen renderer). Both are small JPEG data URLs, so a proposal with
 * three options stays well under the share cap.
 *
 * The floor picture is for a client: tiles in their colours with the grout
 * between, the room outline — no cut letters, start lines or set-out mark
 * (AC-3.3). Browser-only.
 */
import { curbPoint, resolveRun, toLayoutRoom, type AlignmentMode, type DerivedFloors, type LayoutResult, type OptimizationWeights, type Plan, type Polygon, type Room, type RunLayout, type StairFlight, type TileConfig, type Vec2, type WallRun } from '@tileflow/geometry';
import { settingsOf } from '../../store/planHelpers';
import { laidWith } from '../../utils/order';
import { finishKey, nicheLooks, regionLooks, resolveFinish, type FinishState, type ResolvedFinish } from '../../utils/finish';
import { stairLayout } from '../../store/stairs';
import { stairLooks } from '../Stairs/looks';
import { hasWebGL } from '../../utils/webgl';
import { loadImage } from '../../hooks/useTextureImages';
import { MAX_PICTURE_CHARS } from './types';
import { sheenOf } from '../../utils/prefs3d';
import type { FloorPictureInput } from '../../three/thumbnail';

export interface PictureState {
  plan: Plan | null;
  derived: DerivedFloors | null;
  layout: LayoutResult | null;
  room: Room;
  tileConfig: TileConfig;
  roomLayouts: Record<string, LayoutResult>;
  roomOrigins: Record<string, Vec2>;
  wallRuns: WallRun[];
  runLayouts: Record<string, RunLayout>;
  /** 042 */
  stairs?: StairFlight[];
  finishes: FinishState;
  /** 024 AC-7.3 — the floor a 3D floor picture shows, and the single room's settings */
  activeRoomId?: string | null;
  alignment?: AlignmentMode;
  weights?: OptimizationWeights;
  /** 029 R4 — a walls-only job has no floor picture */
  floorOff?: boolean;
}

interface Floor {
  outline: Polygon;
  holes: Polygon[];
  layout: LayoutResult;
  origin: Vec2;
  look: ResolvedFinish;
  /** The border, rug and frame, each in its own tile's look */
  regions: { layout: LayoutResult; look: ResolvedFinish }[];
  /** 039 — the top of a tiled curb, seen from above */
  curb?: { outline: Polygon; tiles: { polygon: Polygon; dark: boolean }[]; look: ResolvedFinish };
}

const rect = (w: number, h: number): Polygon => ({ vertices: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] });

function curbOf(l: LayoutResult, look: (t: TileConfig) => ResolvedFinish): Pick<Floor, 'curb'> {
  const c = l.curb;
  if (!c) return {};
  const [y0, y1] = [c.height, c.height + c.width];
  const at = (p: Vec2): Vec2 => {
    const { x, y } = curbPoint(c, p.x, p.y);
    return { x, y };
  };
  return {
    curb: {
      outline: { vertices: [{ x: 0, y: y0 }, { x: c.length, y: y0 }, { x: c.length, y: y1 }, { x: 0, y: y1 }].map(at) },
      tiles: c.result.tiles.flatMap((t) =>
        (t.pieces.length ? t.pieces : [t.clipped]).filter((p) => p.vertices.every((v) => v.y >= y0 - 0.01 && v.y <= y1 + 0.01)).map((p) => ({ polygon: { vertices: p.vertices.map(at) }, dark: t.variant === 1 }))
      ),
      look: look(c.tileConfig),
    },
  };
}

function floorsOf(s: PictureState): Floor[] {
  const look = (t: TileConfig) => resolveFinish(s.finishes, finishKey(t, 'floor'));
  const regions = (l: LayoutResult) => (l.regions ?? []).map((r) => ({ layout: r.result, look: look(r.tileConfig) }));
  if (!s.plan) {
    if (!s.layout || s.floorOff) return [];
    return [{ outline: s.room.shape?.boundary ?? rect(s.room.width, s.room.height), holes: s.room.shape?.holes ?? [], layout: s.layout, origin: { x: 0, y: 0 }, look: look(s.tileConfig), regions: regions(s.layout), ...curbOf(s.layout, look) }];
  }
  const out: Floor[] = [];
  for (const r of s.plan.rooms) {
    const d = s.derived?.rooms.get(r.id);
    const layout = s.roomLayouts[r.id];
    const lr = d ? toLayoutRoom(d, r) : null;
    if (!lr || !layout) continue;
    out.push({
      outline: lr.room.shape?.boundary ?? rect(lr.room.width, lr.room.height),
      holes: lr.room.shape?.holes ?? [],
      layout,
      origin: s.roomOrigins[r.id] ?? lr.origin,
      look: look(settingsOf(s.plan, r).tileConfig),
      regions: regions(layout),
      ...curbOf(layout, look),
    });
  }
  return out;
}

function encode(canvas: HTMLCanvasElement): string | null {
  for (const q of [0.82, 0.7, 0.55]) {
    const url = canvas.toDataURL('image/jpeg', q);
    if (url.startsWith('data:image/jpeg') && url.length <= MAX_PICTURE_CHARS) return url;
  }
  return null;
}

/** The floor(s) in the Finish look, ≤ `maxPx` on the long side; null when nothing is tiled. */
export function planPicture(s: PictureState, maxPx = 900): string | null {
  const floors = floorsOf(s);
  if (floors.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const f of floors) {
    for (const v of [...f.outline.vertices, ...(f.curb?.outline.vertices ?? [])]) {
      minX = Math.min(minX, v.x + f.origin.x);
      minY = Math.min(minY, v.y + f.origin.y);
      maxX = Math.max(maxX, v.x + f.origin.x);
      maxY = Math.max(maxY, v.y + f.origin.y);
    }
  }
  const w = maxX - minX, h = maxY - minY;
  if (!(w > 0 && h > 0)) return null;
  const margin = Math.max(w, h) * 0.04;
  const k = maxPx / (Math.max(w, h) + 2 * margin);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round((w + 2 * margin) * k));
  canvas.height = Math.max(1, Math.round((h + 2 * margin) * k));
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, canvas.width, canvas.height);
  const path = (p: Polygon, o: Vec2) => {
    g.beginPath();
    p.vertices.forEach((v, i) => {
      const x = (v.x + o.x - minX + margin) * k;
      const y = (v.y + o.y - minY + margin) * k;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
  };
  for (const f of floors) {
    // The grout colour under everything; the joints show through between tiles.
    path(f.outline, f.origin);
    g.fillStyle = f.look.grout;
    g.fill();
    const joint = Math.max(0.5, Math.min(2, k * 3));
    for (const { layout, look } of [{ layout: f.layout, look: f.look }, ...f.regions]) {
      for (const t of layout.tiles) {
        if (t.isOutside) continue;
        for (const piece of t.pieces?.length ? t.pieces : [t.clipped]) {
          path(piece, f.origin);
          g.fillStyle = t.variant === 1 ? look.dark.color : look.light.color;
          g.fill();
          g.lineWidth = joint;
          g.strokeStyle = look.grout;
          g.stroke();
        }
      }
    }
    if (f.curb) {
      path(f.curb.outline, f.origin);
      g.fillStyle = f.curb.look.grout;
      g.fill();
      for (const t of f.curb.tiles) {
        path(t.polygon, f.origin);
        g.fillStyle = t.dark ? f.curb.look.dark.color : f.curb.look.light.color;
        g.fill();
        g.lineWidth = joint;
        g.strokeStyle = f.curb.look.grout;
        g.stroke();
      }
      path(f.curb.outline, f.origin);
      g.lineWidth = 1.5;
      g.strokeStyle = '#1C1917';
      g.stroke();
    }
    for (const hole of f.holes) {
      path(hole, f.origin);
      g.fillStyle = '#FFFFFF';
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = '#57534E';
      g.stroke();
    }
    path(f.outline, f.origin);
    g.lineWidth = 2.5;
    g.strokeStyle = '#1C1917';
    g.stroke();
  }
  return encode(canvas);
}

/** A PNG data URL (the 3D renderer's) as a smaller JPEG on white. */
async function toJpeg(url: string, maxPx: number): Promise<string | null> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const k = Math.min(1, maxPx / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * k);
  canvas.height = Math.round(img.height * k);
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  return encode(canvas);
}

/**
 * Up to two 3D pictures, in the Finish look: wall runs first, with the linked
 * room's floor; a flight of stairs (042), which always has one; then, in a slot left over, the active floor room standing in
 * its walls (024 AC-7.3, named "<room> floor"). None without WebGL — the
 * option keeps its plan picture and nothing is reported as wrong (AC-1.6).
 */
export async function wallPictures(s: PictureState, maxRuns = 2): Promise<{ name: string; url: string }[]> {
  const laidRuns = s.wallRuns.filter((r) => s.runLayouts[r.id]);
  const stairs = (s.stairs ?? []).slice(0, Math.max(1, maxRuns - laidRuns.length));
  const runs = laidRuns.slice(0, maxRuns - stairs.length);
  const floor = runs.length + stairs.length < maxRuns ? floorPictureInput(s) : null;
  if ((runs.length === 0 && stairs.length === 0 && !floor) || !hasWebGL()) return [];
  let m: typeof import('../../three/thumbnail');
  try {
    m = await import('../../three/thumbnail');
  } catch {
    return [];
  }
  const palette = async (f: ResolvedFinish) => {
    const img = async (u?: string) => (u ? await loadImage(u).catch(() => undefined) : undefined);
    return { light: { color: f.light.color, image: await img(f.light.image) }, dark: { color: f.dark.color, image: await img(f.dark.image) }, grout: f.grout };
  };
  const out: { name: string; url: string }[] = [];
  for (const r of runs) {
    try {
      const run = resolveRun(r, s.plan, s.derived).run;
      const roomId = run.panels.find((p) => p.source)?.source?.roomId ?? null;
      const roomLayout = roomId ? s.roomLayouts[roomId] : undefined;
      const roomOrigin = roomId ? s.roomOrigins[roomId] : undefined;
      const planRoom = roomId && s.plan ? s.plan.rooms.find((x) => x.id === roomId) : undefined;
      const wall = await palette(resolveFinish(s.finishes, finishKey(run.tileConfig, 'wall')));
      const floor = planRoom && s.plan ? await palette(resolveFinish(s.finishes, finishKey(settingsOf(s.plan, planRoom).tileConfig, 'floor'))) : wall;
      const niches = new Map(await Promise.all([...nicheLooks(s.runLayouts[r.id], s.finishes)].map(async ([k, f]) => [k, await palette(f)] as const)));
      const regions = new Map(await Promise.all([...regionLooks(roomLayout, s.finishes)].map(async ([k, f]) => [k, await palette(f)] as const)));
      const png = m.renderThumbnail(
        run,
        s.runLayouts[r.id],
        s.plan,
        s.derived,
        roomLayout && roomOrigin ? { layout: roomLayout, origin: roomOrigin } : null,
        { width: 900, height: 600 },
        { mode: 'finish', wall, floor, niches, regions }
      );
      const url = png ? await toJpeg(png, 900) : null;
      if (url) out.push({ name: r.name, url });
    } catch {
      /* the option stands without this picture */
    }
  }
  for (const f of stairs) {
    try {
      const look = stairLooks(f, s.finishes);
      const { renderStairThumbnail } = await import('../../three/stairs');
      const png = renderStairThumbnail(f, stairLayout(f), { tread: await palette(look.tread), riser: await palette(look.riser) });
      const url = png ? await toJpeg(png, 900) : null;
      if (url) out.push({ name: f.name, url });
    } catch {
      /* the option stands without this picture */
    }
  }
  if (floor && out.length < maxRuns) {
    try {
      const palOf = async (t: TileConfig) => ({ ...(await palette(resolveFinish(s.finishes, finishKey(t, 'floor')))), sheen: sheenOf(finishKey(t, 'floor'), 'floor') });
      const laid = floor.input.kind === 'plan' ? floor.input.roomLayouts[floor.input.roomId] : floor.input.layout;
      const regions: Record<string, Awaited<ReturnType<typeof palOf>>> = {};
      for (const r of laidWith(laid)) regions[r.id] = await palOf(r.tileConfig);
      if (laid.base) regions.base = await palOf(laid.base.tileConfig); // 041
      const png = m.renderFloorThumbnail(floor.input, await palOf(floor.tileConfig), { width: 900, height: 600 }, regions);
      const url = png ? await toJpeg(png, 900) : null;
      if (url) out.push({ name: floor.name, url });
    } catch {
      /* as above */
    }
  }
  return out;
}

/** The floor a 3D floor picture shows: the active plan room (or the first laid out), or the single room. */
export function floorPictureInput(s: PictureState): { name: string; tileConfig: TileConfig; input: FloorPictureInput } | null {
  if (s.plan) {
    if (!s.derived) return null;
    const room = s.plan.rooms.find((r) => r.id === s.activeRoomId && s.roomLayouts[r.id]) ?? s.plan.rooms.find((r) => s.roomLayouts[r.id]);
    if (!room) return null;
    return {
      name: `${room.name} floor`,
      tileConfig: settingsOf(s.plan, room).tileConfig,
      input: { kind: 'plan', plan: s.plan, derived: s.derived, roomLayouts: s.roomLayouts, roomOrigins: s.roomOrigins, roomId: room.id },
    };
  }
  // 029 R4 — nobody is laying it.
  if (s.floorOff || !s.layout || !s.alignment || !s.weights) return null;
  return {
    name: 'Floor',
    tileConfig: s.tileConfig,
    input: { kind: 'room', room: s.room, layout: s.layout, tileConfig: s.tileConfig, settings: { alignment: s.alignment, weights: s.weights } },
  };
}
