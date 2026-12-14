/**
 * 022 — how a proposal words its figures. Store-free (the public page uses it).
 */
import { formatArea, formatWithUnit, groutDisplay, tileDisplay, type MeasurementSystem } from '../../utils/measurements';
import type { ClientSurface } from './types';

/** The pattern names the tile step uses, kept here so the public page needs nothing of the planner. */
export const PATTERN_NAMES: Record<string, string> = {
  grid: 'Grid',
  checkerboard: 'Checkerboard',
  'offset-1/2': '½ offset (brick)',
  'offset-1/3': '⅓ offset',
  'offset-1/4': '¼ offset',
  herringbone: 'Herringbone',
  basketweave: 'Basketweave',
  'diagonal-45': '45° diagonal',
  hexagon: 'Hexagon',
  chevron: 'Chevron',
  windmill: 'Windmill (pinwheel)',
  versailles: 'Versailles (French pattern)',
  'random-plank': 'Random plank',
};

export const patternName = (p: string) => PATTERN_NAMES[p] ?? p;

/** "30 × 60 cm", "12 × 24 in", "20 cm hexagon". */
export function tileSize(t: ClientSurface['tile'], system: MeasurementSystem): string {
  const d = tileDisplay(system);
  if (t.pattern === 'versailles') return `Versailles set from ${formatWithUnit(t.width, d)}`;
  return t.pattern === 'hexagon' ? `${formatWithUnit(t.width, d)} hexagon` : `${formatWithUnit(t.width, d)} × ${formatWithUnit(t.height, d)}`;
}

export const groutWidth = (mm: number, system: MeasurementSystem) => formatWithUnit(mm, groutDisplay(system));

export const area = (mm2: number, system: MeasurementSystem) => formatArea(mm2, system);

/** "12 Jan 2027" from "2027-01-12", in the reader's locale, without a time-zone shift. */
export function dateText(iso: string | null): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export const dateTimeText = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
