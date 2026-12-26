/**
 * 019 — a tile's look: its colour or photo, the checkerboard's second tile,
 * and the grout colour.
 *
 * A look is a fact about the tile product, like 012's box size, so it lives
 * beside the layout and never in `TileConfig`: a colour change must not
 * recompute a layout (the worker is keyed on the config) and a photo must
 * never ride along to an AI route (Constitution VII). Pure; the browser-only
 * photo handling is in `finishImage.ts`.
 */

import type { LayoutResult, PatternType, RunLayout } from '@tileflow/geometry';
import { productKey } from './boxes';

/** One product's look. Colours are '#rrggbb'; textures are ids into `FinishState.textures`. */
export interface TileFinish {
  /** The tile (a checkerboard's light tiles) */
  color: string;
  texture?: string;
  /** A checkerboard's dark tiles */
  color2?: string;
  texture2?: string;
  grout?: string;
}

export interface FinishState {
  /** By `finishKey`: the product key on a floor, `w:` + it on a wall */
  tiles: Record<string, TileFinish>;
  /** id → 'data:image/jpeg;base64,…', stored once however many products use it (AC-5.4) */
  textures: Record<string, string>;
}

export const EMPTY_FINISHES: FinishState = { tiles: {}, textures: {} };

/** 020's Finish tiles and the mid-grey grout swatch, so a project with nothing chosen looks as 3D Finish always did (AC-1.6). */
export const DEFAULT_FINISH = { color: '#F2EFE9', color2: '#5F6368', grout: '#8E8C88' } as const;

/** Common tile colours — a start, not a catalogue; the picker does the rest (AC-1.1). */
export const TILE_PALETTE: { name: string; hex: string }[] = [
  { name: 'Bright white', hex: '#FAFAF7' },
  { name: 'Warm white', hex: '#F2EFE9' },
  { name: 'Cream', hex: '#EDE3CF' },
  { name: 'Beige', hex: '#D8C7A8' },
  { name: 'Greige', hex: '#B9B1A3' },
  { name: 'Light grey', hex: '#C8C8C4' },
  { name: 'Mid grey', hex: '#8D8D89' },
  { name: 'Charcoal', hex: '#474744' },
  { name: 'Black', hex: '#1F1F1F' },
  { name: 'Terracotta', hex: '#B5603E' },
  { name: 'Sage', hex: '#9BA88C' },
  { name: 'Navy', hex: '#2E3C5A' },
  { name: 'Oak', hex: '#A57A50' },
];

export const MID_GREY_GROUT = '#8E8C88';
export const DARK_GROUT = '#3B3A38';
export const LIGHT_GROUT = '#ECEAE5';

const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHex = (s: unknown): s is string => typeof s === 'string' && HEX.test(s);

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('').toUpperCase();

/** `a` moved `t` of the way toward `b`. */
export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

/** WCAG relative luminance, 0 (black) … 1 (white). */
export function hexLuminance(hex: string): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = rgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * The three quick grout choices retail visualizers offer (AC-2.1): a grout that
 * disappears into the tile, a neutral one, and one that outlines every tile.
 */
export function groutSwatches(tileHex: string): { match: string; mid: string; contrast: string } {
  return {
    match: mixHex(tileHex, '#000000', 0.18),
    mid: MID_GREY_GROUT,
    contrast: hexLuminance(tileHex) > 0.4 ? DARK_GROUT : LIGHT_GROUT,
  };
}

export type Surface = 'floor' | 'wall';

/** A look's key: the product (012) and the surface it is on (AC-1.5). */
export function finishKey(tile: { width: number; height: number; pattern?: PatternType }, surface: Surface): string {
  const k = productKey(tile);
  return surface === 'wall' ? `w:${k}` : k;
}

export interface ResolvedLook {
  color: string;
  /** A data URL, when a photo is chosen */
  image?: string;
}
export interface ResolvedFinish {
  light: ResolvedLook;
  dark: ResolvedLook;
  grout: string;
}

/** The look to draw for a key, with defaults filled in (AC-1.6). */
export function resolveFinish(state: FinishState, key: string): ResolvedFinish {
  const f = state.tiles[key];
  const img = (id?: string) => (id ? state.textures[id] : undefined);
  return {
    light: { color: f?.color ?? DEFAULT_FINISH.color, ...(img(f?.texture) ? { image: img(f?.texture) } : {}) },
    dark: { color: f?.color2 ?? DEFAULT_FINISH.color2, ...(img(f?.texture2) ? { image: img(f?.texture2) } : {}) },
    grout: f?.grout ?? DEFAULT_FINISH.grout,
  };
}

/** FNV-1a, 32 bit, as 8 hex characters — the same photo is the same id. */
export function textureId(dataUrl: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < dataUrl.length; i++) {
    h ^= dataUrl.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** A patch for one key; `texture`/`texture2` take a data URL (or null to remove). */
export interface FinishPatch {
  color?: string;
  color2?: string;
  grout?: string;
  texture?: string | null;
  texture2?: string | null;
}

/** Drop photos no product uses any more. */
function prune(state: FinishState): FinishState {
  const used = new Set<string>();
  for (const f of Object.values(state.tiles)) {
    if (f.texture) used.add(f.texture);
    if (f.texture2) used.add(f.texture2);
  }
  const textures: Record<string, string> = {};
  for (const [id, url] of Object.entries(state.textures)) if (used.has(id)) textures[id] = url;
  return { tiles: state.tiles, textures };
}

/** Apply a patch to one key (null resets the key to defaults); never mutates. */
export function setFinishIn(state: FinishState, key: string, patch: FinishPatch | null): FinishState {
  const tiles = { ...state.tiles };
  const textures = { ...state.textures };
  if (patch === null) {
    delete tiles[key];
    return prune({ tiles, textures });
  }
  const next: TileFinish = tiles[key] ? { ...tiles[key] } : { color: DEFAULT_FINISH.color };
  if (patch.color !== undefined && isHex(patch.color)) next.color = patch.color.toUpperCase();
  if (patch.color2 !== undefined && isHex(patch.color2)) next.color2 = patch.color2.toUpperCase();
  if (patch.grout !== undefined && isHex(patch.grout)) next.grout = patch.grout.toUpperCase();
  for (const slot of ['texture', 'texture2'] as const) {
    const v = patch[slot];
    if (v === undefined) continue;
    if (v === null) delete next[slot];
    else {
      const id = textureId(v);
      textures[id] = v;
      next[slot] = id;
    }
  }
  tiles[key] = next;
  return prune({ tiles, textures });
}

/** Mean colour of the opaque pixels of RGBA data (a photo's flat stand-in). */
export function averageHex(rgba: ArrayLike<number>): string {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    r += rgba[i];
    g += rgba[i + 1];
    b += rgba[i + 2];
    n++;
  }
  return n ? toHex(r / n, g / n, b / n) : DEFAULT_FINISH.color;
}

// ─── Validation (mirrors server/src/validation.ts) ────────────────────────────

export const FINISH_KEY = /^(w:)?(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/;
export const TEXTURE_ID = /^[0-9a-f]{8}$/;
export const TEXTURE_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
/** base64 characters in one stored photo, prefix included */
export const MAX_TEXTURE_CHARS = 100_000;
export const MAX_FINISH_KEYS = 50;
export const MAX_TEXTURES = 20;

/**
 * Keep only well-formed looks — a stored value is still outside input. A look
 * whose photo is missing keeps its colour and loses the photo reference.
 */
export function validFinishes(raw: unknown): FinishState {
  if (!raw || typeof raw !== 'object') return EMPTY_FINISHES;
  const r = raw as { tiles?: unknown; textures?: unknown };
  const textures: Record<string, string> = {};
  if (r.textures && typeof r.textures === 'object') {
    for (const [id, url] of Object.entries(r.textures as Record<string, unknown>)) {
      if (Object.keys(textures).length >= MAX_TEXTURES) break;
      if (TEXTURE_ID.test(id) && typeof url === 'string' && url.length <= MAX_TEXTURE_CHARS && TEXTURE_URL.test(url)) textures[id] = url;
    }
  }
  const tiles: Record<string, TileFinish> = {};
  if (r.tiles && typeof r.tiles === 'object') {
    for (const [k, v] of Object.entries(r.tiles as Record<string, unknown>)) {
      if (Object.keys(tiles).length >= MAX_FINISH_KEYS) break;
      if (!FINISH_KEY.test(k) || !v || typeof v !== 'object') continue;
      const f = v as Record<string, unknown>;
      if (!isHex(f.color)) continue;
      const out: TileFinish = { color: f.color };
      if (isHex(f.color2)) out.color2 = f.color2;
      if (isHex(f.grout)) out.grout = f.grout;
      if (typeof f.texture === 'string' && textures[f.texture]) out.texture = f.texture;
      if (typeof f.texture2 === 'string' && textures[f.texture2]) out.texture2 = f.texture2;
      tiles[k] = out;
    }
  }
  return prune({ tiles, textures });
}

/** What to save: null when nothing is chosen, so an untouched project stores nothing. */
export function finishesPayload(state: FinishState): FinishState | null {
  return Object.keys(state.tiles).length ? prune(state) : null;
}

/** 031 — the looks of a floor's border, rug, frame and curb (039), by region. */
export function regionLooks(layout: Pick<LayoutResult, 'regions' | 'curb'> | undefined, finishes: FinishState): Map<string, ResolvedFinish> {
  return new Map([...(layout?.regions ?? []), ...(layout?.curb ? [layout.curb] : [])].map((r) => [r.id, resolveFinish(finishes, finishKey(r.tileConfig, 'floor'))]));
}

/** 032 — the looks of a run's niches that have a tile of their own, of its band (038) of its benches (039) and caps (043), by finish key. */
export function nicheLooks(layout: Pick<RunLayout, 'interiors' | 'band' | 'benches' | 'caps'> | undefined, finishes: FinishState): Map<string, ResolvedFinish> {
  const out = new Map<string, ResolvedFinish>();
  for (const n of [...(layout?.interiors ?? []), ...(layout?.benches ?? []), ...(layout?.caps ?? [])]) {
    const key = finishKey(n.tileConfig, 'wall');
    if (n.ownTile) out.set(key, resolveFinish(finishes, key));
  }
  if (layout?.band) {
    const key = finishKey(layout.band.tileConfig, 'wall');
    out.set(key, resolveFinish(finishes, key));
  }
  return out;
}
