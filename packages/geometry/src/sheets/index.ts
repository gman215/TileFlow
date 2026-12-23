/**
 * 035 — small tile sold on mesh-backed sheets: how many pieces a sheet holds
 * and how many sheets a job needs. The rule and its limits are in the spec's
 * design.md. Needs are kept unrounded and rounded once, per product bought.
 */
import { tileFaceArea } from '../types';
import { jointFraction, type MaterialTile } from '../materials';

const IN = 25.4;

/** What the user said about a product's sheet. */
export interface SheetSetting {
  /** Pieces on one sheet */
  pieces: number;
  /** The sheet's size, mm; absent: worked out from the pieces */
  width?: number;
  height?: number;
  /** Sheets in a box */
  perBox?: number;
}

/** Most pieces on a sheet, and sheets in a box, that a setting takes. */
export const MAX_SHEET_PIECES = 10_000;
export const MAX_SHEETS_PER_BOX = 1_000;
/** A sheet's side, mm. */
export const SHEET_SIDE_MM = { min: 50, max: 2_000 };

/** Several sizes in one pattern: no one count of pieces makes a sheet. */
export const sheetsFit = (t: Pick<MaterialTile, 'pattern'>) => t.pattern !== 'windmill' && t.pattern !== 'versailles';

const longest = (t: MaterialTile) => (t.pattern === 'hexagon' ? t.width : Math.max(t.width, t.height));

/** Usually sold on sheets: 4 in or less (a 100 mm tile is a "4 in"). */
export const smallTile = (t: MaterialTile) => sheetsFit(t) && longest(t) <= 4 * IN + 1;

/** One piece with its share of the joint, mm². */
function cellArea(t: MaterialTile): number {
  return tileFaceArea(t) / (1 - jointFraction(t));
}

/** Laid in a pattern whose sheets are plain rows and columns. */
const ROWS: MaterialTile['pattern'][] = ['grid', 'checkerboard', 'offset-1/2', 'offset-1/3', 'offset-1/4', 'diagonal-45', 'random-plank'];

/** Pieces on a sheet of this size, to the nearest whole row and column. */
export function sheetPieces(t: MaterialTile, width: number, height: number): number {
  const n = ROWS.includes(t.pattern)
    ? Math.max(1, Math.round(width / (t.width + t.grout))) * Math.max(1, Math.round(height / (t.height + t.grout)))
    : Math.round((width * height) / cellArea(t));
  return Math.min(MAX_SHEET_PIECES, Math.max(1, n));
}

/** What one sheet covers, mm²: its size, or its pieces with their joints. */
export function sheetArea(t: MaterialTile, s: SheetSetting): number {
  return s.width && s.height ? s.width * s.height : s.pieces * cellArea(t);
}

/** A starting point to check against the product. */
export function suggestSheet(t: MaterialTile, system: 'metric' | 'imperial'): SheetSetting {
  const side = system === 'imperial' ? 12 * IN : 300;
  return { pieces: sheetPieces(t, side, side), width: side, height: side };
}

/**
 * Sheets a room or run needs of each colour, unrounded: enough to hold every
 * piece ordered and to cover the area with its overage. `areaMm2` is shared
 * between the colours by their pieces.
 */
export function sheetNeed(orders: number[], areaMm2: number, overagePct: number, pieces: number, sheetAreaMm2: number): number[] {
  const all = orders.reduce((a, n) => a + n, 0);
  return orders.map((n) => (n > 0 ? Math.max(n / pieces, (areaMm2 * (n / all) * (1 + overagePct / 100)) / sheetAreaMm2) : 0));
}

/** Rounded up; 2.0000001 is 2. */
const up = (x: number) => Math.ceil(Math.round(x * 1e6) / 1e6);

/**
 * Whole units per entry that add up to the total rounded up once: each entry
 * opens only what the ones before it have not left over.
 */
export function shareWhole(needs: number[]): number[] {
  let sum = 0;
  let given = 0;
  return needs.map((n) => {
    sum += n;
    const now = up(sum) - given;
    given += now;
    return now;
  });
}
