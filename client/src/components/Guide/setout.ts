import type { AlignmentMode, LayoutAnchor, Polygon, Room, SetOutOption, Side, TileConfig, Vec2 } from '@tileflow/geometry';
import { pointInPolygon, wallSides, wallsOf } from '@tileflow/geometry';

/**
 * 023 R3 — the set-out cards. Each is a *variant*: an alignment and an anchor,
 * applied to this room and laid out by the engine for its picture. Pure, so
 * which cards exist, which one is current and which fix is offered are tested
 * without a canvas.
 */
export type CardKind = 'least' | 'centre-tile' | 'centre-joint' | 'wall' | 'cutout' | 'current' | 'turn';

export interface SetOutVariant {
  id: string;
  kind: CardKind;
  alignment: AlignmentMode;
  anchor: LayoutAnchor | null;
  /** Wall cards: the wall's index on the outline and its side name, when it has one */
  wall?: { index: number; side?: Side };
  /** Cut-out cards: the hole's index in the layout room */
  hole?: number;
  /** The turn fix: the tile laid the other way */
  turned?: boolean;
}

function outlineOf(room: Room): Polygon {
  if (room.shape) return room.shape.boundary;
  const { width: w, height: h } = room;
  return { vertices: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }] };
}

function area(p: Polygon): number {
  const v = p.vertices;
  let s = 0;
  for (let i = 0; i < v.length; i++) {
    const j = (i + 1) % v.length;
    s += v[i].x * v[j].y - v[j].x * v[i].y;
  }
  return Math.abs(s / 2);
}

/**
 * The point a wall card anchors on: the wall's midpoint, moved into the room
 * by half a joint (at least 0.5 mm). A joint centred there runs along the wall,
 * so full tiles start at it, and across its middle, so the side walls' cuts
 * match. In by half a joint keeps the point on the floor and leaves no strip of
 * tile between the joint and the wall (design D4).
 */
export function wallAnchorPoint(boundary: Polygon, index: number, grout: number): Vec2 | null {
  const v = boundary.vertices;
  const a = v[index];
  const b = v[(index + 1) % v.length];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 1) return null;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
  const inset = Math.max(grout / 2, 0.5);
  for (const sgn of [1, -1]) {
    const p = { x: mid.x + sgn * n.x * inset, y: mid.y + sgn * n.y * inset };
    if (pointInPolygon(p, boundary)) return p;
  }
  return null;
}

/** Whether the layout is square to the room's axes (no reference wall turning it). */
function squareFrame(room: Room): boolean {
  const ref = room.shape?.referenceWall;
  if (ref == null || !room.shape) return true;
  const w = wallsOf(room.shape.boundary)[ref];
  if (!w) return true;
  const q = Math.PI / 2;
  const folded = (((w.angle + Math.PI / 4) % q) + q) % q - Math.PI / 4;
  return Math.abs(folded) < 1e-6;
}

export const MAX_CUTOUT_CARDS = 2;

/**
 * The cards for this room. Cut-outs from number `until` on are benches (039): theirs is no card.
 * `islands` — in a floor plan, the free-standing walls
 * the layout room lists first among its holes (not offered as features).
 */
export function setOutVariants(room: Room, tile: TileConfig, islands = 0, until = Infinity): SetOutVariant[] {
  const out: SetOutVariant[] = [
    { id: 'least', kind: 'least', alignment: 'optimize', anchor: null },
    { id: 'centre-tile', kind: 'centre-tile', alignment: 'center-tile', anchor: null },
    { id: 'centre-joint', kind: 'centre-joint', alignment: 'center-grout', anchor: null },
  ];
  // Full tiles from a wall: only walls square to the layout, or the joint
  // would not run along them.
  if (squareFrame(room)) {
    const boundary = outlineOf(room);
    const sides = wallSides(boundary);
    const v = boundary.vertices;
    v.forEach((a, i) => {
      const b = v[(i + 1) % v.length];
      if (Math.abs(a.x - b.x) > 1e-6 && Math.abs(a.y - b.y) > 1e-6) return;
      const at = wallAnchorPoint(boundary, i, tile.grout);
      if (!at) return;
      const side = sides[i];
      out.push({
        id: `wall-${i}`,
        kind: 'wall',
        alignment: 'center-grout',
        anchor: { kind: 'point', at },
        wall: side ? { index: i, side } : { index: i },
      });
    });
  }
  // Features: the biggest cut-outs the user drew.
  const holes = (room.shape?.holes ?? [])
    .map((h, i) => ({ i, a: area(h) }))
    .filter((h) => h.i >= islands && h.i < until)
    .sort((x, y) => y.a - x.a)
    .slice(0, MAX_CUTOUT_CARDS)
    .sort((x, y) => x.i - y.i);
  for (const h of holes) {
    out.push({ id: `cutout-${h.i}`, kind: 'cutout', alignment: 'center-tile', anchor: { kind: 'hole-centre', hole: h.i }, hole: h.i });
  }
  return out;
}

const close = (a: number, b: number) => Math.abs(a - b) < 0.01;

export function sameAnchor(a: LayoutAnchor | null | undefined, b: LayoutAnchor | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  if (a.kind !== b.kind) return false;
  if (a.kind === 'point' && b.kind === 'point') return close(a.at.x, b.at.x) && close(a.at.y, b.at.y);
  if (a.kind === 'hole-centre' && b.kind === 'hole-centre') return a.hole === b.hole;
  if (a.kind === 'hole-edge' && b.kind === 'hole-edge')
    return a.hole === b.hole && a.edge === b.edge && Boolean(a.fullTilesFromEdge) === Boolean(b.fullTilesFromEdge);
  return false;
}

/** The anchor a room's layout is set out from now. */
export const anchorOf = (room: Room): LayoutAnchor | null => room.shape?.anchor ?? room.anchor ?? null;

/** The card matching the room's settings, or null when they match none (an edge anchor, a picked spot). */
export function matchVariant(variants: SetOutVariant[], alignment: AlignmentMode, anchor: LayoutAnchor | null): SetOutVariant | null {
  return variants.find((v) => v.kind !== 'turn' && v.kind !== 'current' && v.alignment === alignment && sameAnchor(v.anchor, anchor)) ?? null;
}

/** The room as a card lays it out: its anchor, nothing else changed. */
export function variantRoom(room: Room, anchor: LayoutAnchor | null): Room {
  if (room.shape) {
    const { anchor: _old, ...rest } = room.shape;
    return { ...room, shape: anchor ? { ...rest, anchor } : rest };
  }
  const { anchor: _a, ...plain } = room;
  return anchor?.kind === 'point' ? { ...plain, anchor } : plain;
}

/** The tile laid the other way, for the "turn the tile" fix; null for a square or a hexagon. */
export function turnedTile(tile: TileConfig): TileConfig | null {
  if (tile.pattern === 'hexagon' || Math.abs(tile.width - tile.height) < 0.5) return null;
  return { ...tile, width: tile.height, height: tile.width };
}

/**
 * Every variant the worker lays out: the cards, the current settings when they
 * match no card, and the current settings with the tile turned.
 */
export function allVariants(room: Room, tile: TileConfig, alignment: AlignmentMode, islands = 0, until = Infinity): SetOutVariant[] {
  const cards = setOutVariants(room, tile, islands, until);
  const anchor = anchorOf(room);
  const extra: SetOutVariant[] = [];
  if (!matchVariant(cards, alignment, anchor)) extra.push({ id: 'current', kind: 'current', alignment, anchor });
  if (turnedTile(tile)) extra.push({ id: 'turn', kind: 'turn', alignment, anchor, turned: true });
  return [...cards, ...extra];
}

// ─── Fixes ────────────────────────────────────────────────────────────────────

export interface Fix {
  row: 'thin' | 'waste' | 'centred';
  variant: SetOutVariant;
  option: SetOutOption;
}

/** Waste points a fix has to save before it is worth offering. */
export const WASTE_FIX_POINTS = 2;

/**
 * One fix per problem row, only when the engine's numbers show the option is
 * better (design D7). `currentId` is the variant matching the screen.
 */
export function chooseFixes(currentId: string, variants: SetOutVariant[], options: Map<string, SetOutOption>): Fix[] {
  const cur = options.get(currentId);
  if (!cur) return [];
  const q = cur.quality;
  const cands = variants
    .filter((v) => v.id !== currentId && v.kind !== 'current')
    .map((v) => ({ variant: v, option: options.get(v.id) }))
    .filter((c): c is { variant: SetOutVariant; option: SetOutOption } => Boolean(c.option));
  const byWaste = (a: (typeof cands)[number], b: (typeof cands)[number]) =>
    a.option.wastePct - b.option.wastePct || (b.option.quality.smallestCut?.mm ?? Infinity) - (a.option.quality.smallestCut?.mm ?? Infinity);
  const fixes: Fix[] = [];

  if (q.thin.count > 0) {
    const best = cands.filter((c) => c.option.quality.thin.count === 0).sort(byWaste)[0];
    if (best) fixes.push({ row: 'thin', ...best });
  }
  // Less waste: fewest thin cuts first, then the lowest waste — and not at all
  // when the thin-cut fix already saves the waste (one button, not two).
  const thinFix = fixes[0];
  const savesWaste = (c: { option: SetOutOption }) => q.wastePct - c.option.wastePct >= WASTE_FIX_POINTS;
  const leaner = cands
    .filter((c) => c.option.quality.thin.count <= q.thin.count && savesWaste(c))
    .sort((a, b) => a.option.quality.thin.count - b.option.quality.thin.count || byWaste(a, b))[0];
  if (leaner && !(thinFix && savesWaste(thinFix))) fixes.push({ row: 'waste', ...leaner });
  if (q.centred && !(q.centred.x && q.centred.y)) {
    const centred = cands
      .filter((c) => c.option.quality.centred?.x && c.option.quality.centred?.y && c.option.quality.thin.count <= q.thin.count)
      .sort(byWaste)[0];
    if (centred) fixes.push({ row: 'centred', ...centred });
  }
  return fixes;
}

// ─── Words on the cards ───────────────────────────────────────────────────────

/** A card's label and its one-line why. `referenceWall` — a squaring wall moves the "centre" onto it. */
export function cardText(v: SetOutVariant, opts: { islands?: number; referenceWall?: number; current?: string } = {}): { label: string; why: string } {
  const islands = opts.islands ?? 0;
  const onWall = opts.referenceWall != null ? `wall W${opts.referenceWall + 1}` : null;
  switch (v.kind) {
    case 'least':
      // Not "least waste": the search trades waste against the smallest cut
      // (Fine-tune), and on an L with an island another card can waste less.
      // The card's own figures say which.
      return { label: 'Engine’s best fit', why: 'The engine slides the tiles to balance waste against small cuts.' };
    case 'centre-tile':
      return onWall
        ? { label: `Tile centred on ${onWall}`, why: 'A whole tile on the middle of the squaring wall.' }
        : { label: 'Centred on the room', why: 'A whole tile in the middle; the cuts match at opposite walls.' };
    case 'centre-joint':
      return onWall
        ? { label: `Joint on ${onWall}`, why: 'A grout line through the middle of the squaring wall.' }
        : { label: 'Joint down the middle', why: 'A grout line through the middle; equal cuts on both sides.' };
    case 'wall': {
      const name = v.wall?.side ? `the ${v.wall.side} wall` : `wall W${(v.wall?.index ?? 0) + 1}`;
      return { label: `Full tiles from ${name}`, why: 'Whole tiles where the eye lands first — a doorway, the long wall. The cuts go to the far wall.' };
    }
    case 'cutout':
      return {
        label: `Centred on cut-out ${(v.hole ?? 0) - islands + 1}`,
        why: 'Lines the tiles up with the tub, island or cabinet the eye goes to.',
      };
    case 'current':
      return { label: `Now: ${opts.current ?? 'your own set-out'}`, why: 'The set-out you picked yourself.' };
    case 'turn':
      return { label: 'Turn the tile', why: 'The same set-out with the tile laid the other way.' };
  }
}
