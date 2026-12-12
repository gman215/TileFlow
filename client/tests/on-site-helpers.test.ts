import { describe, expect, it } from 'vitest';
import {
  groutDisplay,
  parseDisplayToMM,
  parseFieldInput,
  roomDisplay,
  tileDisplay,
  formatDisplayFromMM,
} from '../src/utils/measurements';
import { keypadKey, type KeypadKey } from '../src/utils/keypad';
import { pinchStep } from '../src/utils/gestures';
import { sheetStops, snapSheet } from '../src/utils/sheet';

// 018 — the pure helpers behind the keypad, the meter, pinch and the sheet.

const IN = 25.4;
const FT = 304.8;

describe('parseFieldInput (D8)', () => {
  const displays = [
    roomDisplay('imperial'),
    roomDisplay('metric'),
    tileDisplay('imperial'),
    tileDisplay('metric'),
    groutDisplay('imperial'),
    groutDisplay('metric'),
  ];
  const inputs = ['12 ft 6 in', '9 2', '9 2 3/4', "10'", '23 3/4', '3/16', '4.2', '12', '0.5', '', 'abc', '30', '1/8 in', '-'];

  it('with no options is exactly parseDisplayToMM — desktop typing unchanged', () => {
    for (const d of displays) {
      for (const t of inputs) {
        expect(parseFieldInput(t, d)).toBe(parseDisplayToMM(t, d.unit, d.imperialFormat));
      }
    }
  });

  it('reads a bare number in the meter unit, for room lengths only (AC-4.2)', () => {
    const ft = roomDisplay('imperial');
    expect(parseFieldInput('3.124', ft, { meterUnit: 'm' })).toBeCloseTo(3124);
    expect(parseFieldInput('3124', ft, { meterUnit: 'mm' })).toBeCloseTo(3124);
    expect(parseFieldInput('10.25', ft, { meterUnit: 'ft' })).toBeCloseTo(10.25 * FT);
    expect(parseFieldInput('123', ft, { meterUnit: 'in' })).toBeCloseTo(123 * IN);
    expect(parseFieldInput('2.5', roomDisplay('metric'), { meterUnit: 'ft' })).toBeCloseTo(2.5 * FT);
    // Off is the default reading: a bare 12 in a feet-inches field is inches.
    expect(parseFieldInput('12', ft, { meterUnit: 'off' })).toBeCloseTo(12 * IN);
    // Tile and grout sizes are not measured with a laser.
    expect(parseFieldInput('12', tileDisplay('imperial'), { meterUnit: 'm' })).toBeCloseTo(12 * IN);
    expect(parseFieldInput('3', groutDisplay('metric'), { meterUnit: 'm' })).toBeCloseTo(3);
  });

  it('leaves anything with a unit or a fraction to the normal parser', () => {
    const ft = roomDisplay('imperial');
    expect(parseFieldInput('9 ft 2 3/4 in', ft, { meterUnit: 'm' })).toBeCloseTo(110.75 * IN);
    expect(parseFieldInput('3/4', ft, { meterUnit: 'm' })).toBeCloseTo(0.75 * IN);
  });

  it('accepts a metric suffix in a metric field (the keypad\'s m / cm / mm keys)', () => {
    const m = roomDisplay('metric');
    expect(parseFieldInput('245 cm', m)).toBeCloseTo(2450);
    expect(parseFieldInput('2.45 m', m)).toBeCloseTo(2450);
    expect(parseFieldInput('2450 mm', m)).toBeCloseTo(2450);
    expect(parseFieldInput('30 mm', tileDisplay('metric'))).toBeCloseTo(30);
    // Not in an imperial field: that is not something a tiler types.
    expect(parseFieldInput('245 cm', roomDisplay('imperial'))).toBeNull();
  });

  it('rounds to 1/16 in (or 1/8, 1/32) and to the millimetre (AC-3.4)', () => {
    const ft = roomDisplay('imperial');
    // 3.124 m = 122.99 in → 123 in
    const mm = parseFieldInput('3.124', ft, { meterUnit: 'm', roundTo: 16 })!;
    expect((mm / IN) * 16).toBeCloseTo(Math.round((mm / IN) * 16), 9);
    expect(formatDisplayFromMM(mm, ft.unit, ft.imperialFormat)).toBe('10 ft 3 in');
    const eighth = parseFieldInput('100.07', ft, { meterUnit: 'in', roundTo: 8 })!;
    expect(eighth / IN).toBeCloseTo(100.125);
    const t32 = parseFieldInput('100.04', ft, { meterUnit: 'in', roundTo: 32 })!;
    expect(t32 / IN).toBeCloseTo(100.03125);
    expect(parseFieldInput('2.4567', roomDisplay('metric'), { roundTo: 16 })).toBe(2457);
    expect(parseFieldInput('nonsense', ft, { roundTo: 16 })).toBeNull();
  });
});

describe('keypadKey (AC-3.2, AC-3.3)', () => {
  const press = (keys: KeypadKey[], system: 'imperial' | 'metric' = 'imperial', start = '') =>
    keys.reduce((t, k) => keypadKey(t, k, system), start);

  it('builds feet, inches and a fraction the parser reads', () => {
    const t = press(['9', 'ft', '2', '3/4', 'in']);
    expect(t).toBe('9 ft 2 3/4 in');
    expect(parseFieldInput(t, roomDisplay('imperial'))).toBeCloseTo(110.75 * IN);
    expect(press(['2', '3', '3/4'])).toBe('23 3/4');
    expect(press(['1', '0', 'ft'])).toBe('10 ft');
    expect(press(['7/8'])).toBe('7/8');
  });

  it('refuses keys that would make an unreadable length', () => {
    expect(press(['9', 'ft', 'ft'])).toBe('9 ft');
    expect(press(['9', 'ft', '2', 'in', '5'])).toBe('9 ft 2 in');
    expect(press(['ft'])).toBe('');
    expect(press(['9', 'ft', 'in'])).toBe('9 ft');
    expect(press(['2', '.', '5', '.'])).toBe('2.5');
    expect(press(['2', '.', '5', '1/2'])).toBe('2.5');
    expect(press(['2', '1/2', '3'])).toBe('2 1/2');
    expect(press(['2', '1/4', '3/4'])).toBe('2 3/4'); // a second fraction replaces the first
    expect(press(['m'])).toBe('');
  });

  it('backspace removes a unit or fraction whole, else a digit; clear empties', () => {
    expect(press(['9', 'ft', '2', '3/4', 'back'])).toBe('9 ft 2');
    expect(press(['9', 'ft', 'back'])).toBe('9');
    expect(press(['1', '2', 'back'])).toBe('1');
    expect(press(['1', 'back'])).toBe('');
    expect(press(['back'])).toBe('');
    expect(press(['9', 'ft', 'clear'])).toBe('');
  });

  it('metric: digits, one point, and a unit that can be switched', () => {
    expect(press(['2', '.', '4', '5'], 'metric')).toBe('2.45');
    expect(press(['2', '4', '5', 'cm'], 'metric')).toBe('245 cm');
    expect(press(['2', '4', '5', 'cm', 'mm'], 'metric')).toBe('245 mm');
    expect(press(['2', '4', 'cm', '5'], 'metric')).toBe('24 cm');
    expect(press(['.', '5'], 'metric')).toBe('0.5');
    expect(press(['0', '7'], 'metric')).toBe('7');
    expect(press(['9', 'ft'], 'metric')).toBe('9');
    expect(parseFieldInput(press(['2', '4', '5', 'cm'], 'metric'), roomDisplay('metric'))).toBeCloseTo(2450);
  });
});

describe('pinchStep (AC-2.1)', () => {
  const view = { x: 100, y: 50, scale: 0.5 };
  const limits = { min: 0.01, max: 5 };

  it('zooms about the midpoint: the drawing under it stays under it', () => {
    const prev: [any, any] = [{ x: 150, y: 200 }, { x: 250, y: 200 }];
    const next: [any, any] = [{ x: 100, y: 200 }, { x: 300, y: 200 }];
    const v = pinchStep(prev, next, view, limits);
    expect(v.scale).toBeCloseTo(1);
    const world = { x: (200 - view.x) / view.scale, y: (200 - view.y) / view.scale };
    expect(world.x * v.scale + v.x).toBeCloseTo(200);
    expect(world.y * v.scale + v.y).toBeCloseTo(200);
  });

  it('pans by the midpoint\'s movement when the fingers keep their spread', () => {
    const v = pinchStep([{ x: 0, y: 0 }, { x: 100, y: 0 }], [{ x: 30, y: 40 }, { x: 130, y: 40 }], view, limits);
    expect(v).toEqual({ scale: 0.5, x: 130, y: 90 });
  });

  it('clamps to the zoom limits, still anchored at the midpoint', () => {
    const v = pinchStep([{ x: 0, y: 0 }, { x: 10, y: 0 }], [{ x: 0, y: 0 }, { x: 1000, y: 0 }], view, limits);
    expect(v.scale).toBe(5);
    const w = (5 - view.x) / view.scale;
    expect(w * v.scale + v.x).toBeCloseTo(500);
  });

  it('ignores a degenerate spread (fingers on the same point)', () => {
    const v = pinchStep([{ x: 5, y: 5 }, { x: 5, y: 5 }], [{ x: 5, y: 5 }, { x: 50, y: 5 }], view, limits);
    expect(v.scale).toBe(0.5);
  });
});

describe('snapSheet (AC-1.3)', () => {
  const stops = sheetStops(800); // 0, 240, 720

  it('rests at the nearest stop', () => {
    expect(stops).toEqual([0, 240, 720]);
    expect(snapSheet(100, 0, stops)).toBe(0);
    expect(snapSheet(130, 0, stops)).toBe(1);
    expect(snapSheet(500, 0, stops)).toBe(2);
  });

  it('a fling goes one stop in its direction', () => {
    expect(snapSheet(250, 1, stops)).toBe(2);
    expect(snapSheet(250, -1, stops)).toBe(1);
    expect(snapSheet(240, -1, stops)).toBe(0);
    expect(snapSheet(700, -1, stops)).toBe(1);
    expect(snapSheet(720, 2, stops)).toBe(2);
    expect(snapSheet(0, -2, stops)).toBe(0);
  });
});

describe('site settings (AC-4.1)', async () => {
  const { readSiteSettings } = await import('../src/store/siteStore');
  it('defaults to meter off, 1/16, sun off; keeps only well-formed values', () => {
    expect(readSiteSettings(null)).toEqual({ meterUnit: 'off', roundTo: 16, sun: false, installHintDismissed: false });
    expect(readSiteSettings('not json')).toEqual(readSiteSettings(null));
    expect(readSiteSettings(JSON.stringify({ meterUnit: 'm', roundTo: 8, sun: true }))).toMatchObject({ meterUnit: 'm', roundTo: 8, sun: true });
    expect(readSiteSettings(JSON.stringify({ meterUnit: 'yards', roundTo: 7, sun: 'yes' }))).toEqual(readSiteSettings(null));
  });
});
