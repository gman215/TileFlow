import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FINISH,
  EMPTY_FINISHES,
  MAX_TEXTURE_CHARS,
  TILE_PALETTE,
  averageHex,
  finishKey,
  finishesPayload,
  groutSwatches,
  hexLuminance,
  resolveFinish,
  setFinishIn,
  textureId,
  validFinishes,
} from '../src/utils/finish';

// 019 — a tile's look (R1, R2, R5).

const photo = (seed: string) => `data:image/jpeg;base64,${btoa(seed).replace(/=+$/, '')}AAAA`;

describe('grout swatches (AC-2.1)', () => {
  it('matches a shade darker, mids in grey, and contrasts against the tile', () => {
    const white = groutSwatches('#F2EFE9');
    expect(hexLuminance(white.match)).toBeLessThan(hexLuminance('#F2EFE9'));
    expect(hexLuminance(white.match)).toBeGreaterThan(0.4);
    expect(hexLuminance(white.contrast)).toBeLessThan(0.1);
    const black = groutSwatches('#1F1F1F');
    expect(hexLuminance(black.contrast)).toBeGreaterThan(0.7);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(white.mid.slice(i, i + 2), 16));
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(12);
  });
});

describe('keys (AC-1.5)', () => {
  it('tells a floor from a wall of the same product, and ignores which way the tile is turned', () => {
    const t = { width: 304.8, height: 609.6 };
    expect(finishKey(t, 'floor')).toBe('304.8x609.6');
    expect(finishKey(t, 'wall')).toBe('w:304.8x609.6');
    expect(finishKey({ width: 609.6, height: 304.8 }, 'floor')).toBe(finishKey(t, 'floor'));
    expect(finishKey({ width: 200, height: 200, pattern: 'hexagon' }, 'wall')).toBe('w:hex200');
  });
});

describe('resolveFinish (AC-1.6)', () => {
  it('fills a missing look with the defaults', () => {
    const r = resolveFinish(EMPTY_FINISHES, '300x300');
    expect(r).toEqual({ light: { color: DEFAULT_FINISH.color }, dark: { color: DEFAULT_FINISH.color2 }, grout: DEFAULT_FINISH.grout });
  });
  it('resolves a photo id to its data URL', () => {
    const s = setFinishIn(EMPTY_FINISHES, '300x300', { color: '#112233', texture: photo('a') });
    const r = resolveFinish(s, '300x300');
    expect(r.light).toEqual({ color: '#112233', image: photo('a') });
    expect(r.grout).toBe(DEFAULT_FINISH.grout);
  });
});

describe('setFinishIn (AC-5.4)', () => {
  it('stores one photo once however many products use it, and prunes it when none does', () => {
    let s = setFinishIn(EMPTY_FINISHES, '300x300', { texture: photo('marble') });
    s = setFinishIn(s, 'w:300x300', { texture: photo('marble') });
    expect(Object.keys(s.textures)).toEqual([textureId(photo('marble'))]);
    expect(s.tiles['300x300'].texture).toBe(s.tiles['w:300x300'].texture);
    s = setFinishIn(s, '300x300', { texture: null });
    expect(Object.keys(s.textures)).toHaveLength(1);
    s = setFinishIn(s, 'w:300x300', null);
    expect(s.textures).toEqual({});
    expect(s.tiles['w:300x300']).toBeUndefined();
  });
  it('never mutates and ignores a malformed colour', () => {
    const before = setFinishIn(EMPTY_FINISHES, '300x300', { color: '#abcdef' });
    const after = setFinishIn(before, '300x300', { color: 'red', grout: '#000000' });
    expect(before.tiles['300x300']).toEqual({ color: '#ABCDEF' });
    expect(after.tiles['300x300']).toEqual({ color: '#ABCDEF', grout: '#000000' });
  });
  it('hashes the same photo to the same id', () => {
    expect(textureId(photo('x'))).toBe(textureId(photo('x')));
    expect(textureId(photo('x'))).not.toBe(textureId(photo('y')));
    expect(textureId(photo('x'))).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('averageHex', () => {
  it('averages the opaque pixels only', () => {
    expect(averageHex([255, 0, 0, 255, 0, 0, 255, 255, 9, 9, 9, 0])).toBe('#800080');
    expect(averageHex([])).toBe(DEFAULT_FINISH.color);
  });
});

describe('validFinishes (AC-5.2, 5.3)', () => {
  it('keeps a good payload', () => {
    const s = setFinishIn(setFinishIn(EMPTY_FINISHES, '300x600', { color: '#AABBCC', grout: '#111111', texture: photo('p') }), 'w:hex200', { color2: '#000000' });
    expect(validFinishes(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
  it('drops bad keys, colours, non-JPEG and oversize photos, and dangling photo ids', () => {
    const big = 'data:image/jpeg;base64,' + 'A'.repeat(MAX_TEXTURE_CHARS);
    const raw = {
      tiles: {
        '300x300': { color: '#FFFFFF', texture: 'aaaaaaaa', texture2: 'bbbbbbbb', grout: 'grey' },
        'floor:300': { color: '#FFFFFF' },
        '600x600': { color: 'white' },
      },
      textures: { aaaaaaaa: 'data:image/png;base64,AAAA', bbbbbbbb: big, cccccccc: photo('ok') },
    };
    expect(validFinishes(raw)).toEqual({ tiles: { '300x300': { color: '#FFFFFF' } }, textures: {} });
    expect(validFinishes(null)).toEqual(EMPTY_FINISHES);
    expect(validFinishes('nope')).toEqual(EMPTY_FINISHES);
  });
  it('saves nothing for an untouched project', () => {
    expect(finishesPayload(EMPTY_FINISHES)).toBeNull();
  });
});

describe('palette (AC-1.1)', () => {
  it('has about a dozen distinct colours', () => {
    expect(TILE_PALETTE.length).toBeGreaterThanOrEqual(10);
    expect(new Set(TILE_PALETTE.map((c) => c.hex)).size).toBe(TILE_PALETTE.length);
  });
});
