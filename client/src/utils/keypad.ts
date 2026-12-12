import type { MeasurementSystem } from './measurements';

/**
 * 018 R3 — the length keypad as a pure reducer: (text, key) → text. The text is
 * what the field shows and what `parseFieldInput` reads, so the keypad builds
 * nothing the parser does not already understand (`9 ft 2 3/4 in`, `2.45 m`).
 * Keys that would make an unreadable string are ignored rather than accepted.
 */
export type KeypadKey =
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
  | '.'
  | 'ft' | 'in'
  | 'm' | 'cm' | 'mm'
  | 'back'
  | 'clear'
  /** A fraction of an inch, `n/d` */
  | `${number}/${number}`;

/** The fraction row: the common ones, then the odd sixteenths behind one tap. */
export const FRACTIONS_COMMON = ['1/16', '1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '7/8'] as const;
export const FRACTIONS_ODD = ['3/16', '5/16', '7/16', '9/16', '11/16', '13/16', '15/16'] as const;

const UNITS = new Set(['ft', 'in', 'm', 'cm', 'mm']);
const isNumber = (t: string | undefined) => t !== undefined && /^(\d+\.?\d*|\.\d*)$/.test(t);
const isFraction = (t: string | undefined) => t !== undefined && /^\d+\/\d+$/.test(t);

export function keypadKey(text: string, key: KeypadKey, system: MeasurementSystem): string {
  const tokens = text.trim() ? text.trim().split(/\s+/) : [];
  const last = tokens[tokens.length - 1];
  const join = (t: string[]) => t.join(' ');

  if (key === 'clear') return '';
  if (key === 'back') {
    if (!last) return '';
    // A unit or a fraction goes as a whole; a number loses its last digit.
    if (UNITS.has(last) || isFraction(last) || last.length === 1) return join(tokens.slice(0, -1));
    return join([...tokens.slice(0, -1), last.slice(0, -1)]);
  }

  const hasUnit = (u: string) => tokens.includes(u);
  const metricUnit = tokens.find((t) => t === 'm' || t === 'cm' || t === 'mm');

  if (/^\d$/.test(key)) {
    if (system === 'metric') {
      if (metricUnit) return text; // complete: a unit ends the entry
      if (isNumber(last)) return join([...tokens.slice(0, -1), last === '0' ? key : last + key]);
      return join([...tokens, key]);
    }
    if (hasUnit('in') || isFraction(last)) return text;
    if (isNumber(last)) return join([...tokens.slice(0, -1), last === '0' ? key : last + key]);
    return join([...tokens, key]); // empty, or after "ft": the inches start
  }

  if (key === '.') {
    if (system === 'imperial' && (hasUnit('in') || isFraction(last))) return text;
    if (system === 'metric' && metricUnit) return text;
    if (isNumber(last)) return last.includes('.') ? text : join([...tokens.slice(0, -1), last + '.']);
    return join([...tokens, '0.']);
  }

  if (key === 'ft') {
    if (system !== 'imperial' || hasUnit('ft') || hasUnit('in') || tokens.length !== 1 || !isNumber(last)) return text;
    return join([...tokens, 'ft']);
  }

  if (key === 'in') {
    if (system !== 'imperial' || hasUnit('in')) return text;
    if (isNumber(last) || isFraction(last)) return join([...tokens, 'in']);
    return text;
  }

  if (key === 'm' || key === 'cm' || key === 'mm') {
    if (system !== 'metric') return text;
    if (metricUnit) return join([...tokens.slice(0, -1), key]); // switch the unit
    if (isNumber(last) && last !== '.') return join([...tokens, key]);
    return text;
  }

  // A fraction of an inch.
  if (system !== 'imperial' || hasUnit('in')) return text;
  if (isFraction(last)) return join([...tokens.slice(0, -1), key]); // replace it
  if (isNumber(last) && last.includes('.')) return text; // 2.5 3/4 is not a length
  return join([...tokens, key]);
}
