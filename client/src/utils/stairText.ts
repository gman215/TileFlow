/**
 * 042 — a flight of stairs in plain words: its sizes, what is unusual about
 * them, and what its cuts are like. Every number is the engine's layout.
 */
import { tileFaceArea, type StairFace, type StairFlight, type StairLayout, type StairNote } from '@tileflow/geometry';
import { formatWaste, formatWithUnit, type FieldDisplay, type MeasurementSystem } from './measurements';
import type { Tone } from './guide';

export const stairDisplay = (system: MeasurementSystem): FieldDisplay =>
  system === 'imperial' ? { unit: 'inches', imperialFormat: 'fraction-inches' } : { unit: 'mm', imperialFormat: 'decimal' };
export const stairLength = (mm: number, system: MeasurementSystem) => formatWithUnit(mm, stairDisplay(system));
/** A long run of trim or sealant. */
export const stairFeet = (mm: number, system: MeasurementSystem) => formatWithUnit(mm, system === 'imperial' ? { unit: 'feet', imperialFormat: 'feet-inches' } : { unit: 'm', imperialFormat: 'decimal' });

const n = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
export const stairCount = (l: Pick<StairLayout, 'risers' | 'treads'>) => `${n(l.risers, 'riser')}, ${n(l.treads, 'tread')}`;

export const FACE_NAME: Record<StairFace['id'], string> = { tread: 'Tread', riser: 'Riser', first: 'Bottom riser' };
/** "Tread · 36 in × 11 in deep · × 12" */
export const faceText = (x: Pick<StairFace, 'id' | 'width' | 'height' | 'times'>, system: MeasurementSystem) =>
  `${FACE_NAME[x.id]} · ${stairLength(x.width, system)} × ${stairLength(x.height, system)} ${x.id === 'tread' ? 'deep' : 'high'} · × ${x.times}`;

/** Why the two counts are what they are. */
export const topText = (f: Pick<StairFlight, 'top' | 'risers'>, l: Pick<StairLayout, 'treads'>) =>
  f.top === 'floor'
    ? `The top step is the upper floor, so there is one tread fewer than risers: ${n(f.risers, 'riser')}, ${n(l.treads, 'tread')}. That floor’s own tile is counted with its room.`
    : `The top step is tiled with the flight, so there are as many treads as risers: ${f.risers} of each.`;

/** Steps that are unusual: a remark, never a ruling. */
export function noteText(x: StairNote, system: MeasurementSystem): string {
  const f = (mm: number) => stairLength(Math.abs(mm), system);
  switch (x.id) {
    case 'uneven':
      return `The bottom riser is ${f(x.by)} ${x.by > 0 ? 'higher' : 'lower'} than the others. People trip on steps that differ.`;
    case 'steep':
      return `A riser of ${f(x.mm)} is higher than on most stairs.`;
    case 'low':
      return `A riser of ${f(x.mm)} is lower than on most stairs.`;
    case 'short-run':
      return `A run of ${f(x.mm)} is shorter than on most stairs.`;
    case 'overhang':
      return `An overhang of ${f(x.mm)} is more than most: tile that stands out needs support right to its edge.`;
    case 'no-riser':
      return `A riser of ${f(x.mm)} leaves almost no height for a riser tile under the tread’s tile. Check the two sizes.`;
  }
}
export const CODE_TEXT = 'The app does not check building rules. Look up the ones for your area, and for slip resistance, before you build.';

/** Waste over all of the flight's tile, percent. */
export function stairWaste(f: StairFlight, l: StairLayout): number {
  let used = 0;
  let laid = 0;
  for (const [r, tile] of [[l.tread, f.tileConfig], [l.riser, f.riserTile ?? f.tileConfig]] as const) {
    if (!r) continue;
    used += (r.fullTileCount + r.cutTileCount) * tileFaceArea(tile);
    laid += r.totalTileArea;
  }
  return used > 0 && [l.tread, l.riser].some((r) => r && r.cutTileCount > 0) ? Math.max(0, 1 - laid / used) * 100 : 0;
}

/** "Side cuts 5 7/8 in" for a set-out's picture. */
export function sideText(l: StairLayout, system: MeasurementSystem): { tone: Tone; text: string } {
  const faces = l.faces.filter((x) => x.id !== 'first');
  const cut = faces.filter((x) => x.side !== null);
  if (!cut.length) return { tone: 'good', text: 'No cuts at the sides' };
  const thin = cut.some((x) => x.thinSide);
  return { tone: thin ? 'warn' : 'good', text: `${thin ? 'Thin side cuts, ' : 'Side cuts '}${stairLength(Math.min(...cut.map((x) => x.side!)), system)}` };
}

export interface StairRow {
  id: 'waste' | 'side' | 'back' | 'foot' | 'line' | 'note';
  tone: Tone;
  text: string;
}
export function stairRows(f: StairFlight, l: StairLayout, system: MeasurementSystem): StairRow[] {
  const mm = (x: number) => stairLength(x, system);
  const waste = stairWaste(f, l);
  const rows: StairRow[] = [
    { id: 'waste', tone: waste <= 10 ? 'good' : 'warn', text: `Waste ${formatWaste(waste)}${waste <= 10 ? ' — normal' : ' — steps are narrow, so more is cut than on a floor'}` },
  ];
  const side = sideText(l, system);
  rows.push({ id: 'side', tone: side.tone, text: side.tone === 'good' ? side.text : `${side.text}: less than a third of a tile` });
  const tread = l.faces.find((x) => x.id === 'tread');
  if (tread) {
    rows.push({
      id: 'back',
      tone: tread.thinEnd ? 'warn' : 'good',
      text: tread.end === null ? 'Treads are whole tiles from nose to back' : tread.thinEnd ? `A thin strip, ${mm(tread.end)}, at the back of each tread` : tread.height < tread.tileConfig.height ? `Treads: one tile deep, cut at the back to ${mm(tread.end)}` : `Treads: the tile’s own edge at the nose, the last piece at the back ${mm(tread.end)} deep`,
    });
  }
  for (const r of l.faces.filter((x) => x.kind === 'riser')) {
    const what = r.id === 'first' ? 'The bottom riser' : 'Risers';
    rows.push({
      id: 'foot',
      tone: r.thinEnd ? 'warn' : 'good',
      text: r.end === null ? `${what}: whole tiles top to foot` : r.thinEnd ? `A thin strip, ${mm(r.end)}, at the foot of ${r.id === 'first' ? 'the bottom riser' : 'each riser'}` : r.height < r.tileConfig.height ? `${what}: one tile high, cut at the foot to ${mm(r.end)}` : `${what}: the tile’s own edge at the top, the lowest piece ${mm(r.end)} high`,
    });
  }
  if (l.lined !== null) rows.push({ id: 'line', tone: l.lined ? 'good' : 'warn', text: l.lined ? 'The joints run on from tread to riser' : 'The joints on treads and risers do not line up: the tiles, joints or patterns differ' });
  for (const x of l.notes) rows.push({ id: 'note', tone: 'warn', text: noteText(x, system) });
  return rows;
}
export const stairHeadline = (rows: StairRow[]): { tone: Tone; text: string } => {
  const thin = rows.filter((r) => ['side', 'back', 'foot'].includes(r.id) && r.tone !== 'good').length;
  if (thin) return { tone: 'warn', text: 'Thin pieces on every step' };
  return rows.some((r) => r.id === 'note') ? { tone: 'warn', text: 'The cuts are good; look at the steps' } : { tone: 'good', text: 'Good to go' };
};

/** The flight in one breath, for the drawing's label and the AI. */
export function stairSummary(f: StairFlight, l: StairLayout, system: MeasurementSystem): string {
  const mm = (x: number) => stairLength(x, system);
  const what = l.tread && l.riser ? 'treads and risers' : l.tread ? 'treads only' : 'risers only';
  return `${stairCount(l)}, ${mm(f.width)} wide, ${mm(f.rise)} risers${f.firstRise !== undefined ? ` (the bottom one ${mm(f.firstRise)})` : ''}, ${mm(f.run)} run with ${mm(f.nosing)} overhang, ${mm(l.total)} up in all; ${what} tiled`;
}
