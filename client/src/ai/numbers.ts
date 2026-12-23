/**
 * 037 AC-2.3 — a net under Constitution I: every number in a brief should have
 * been in what the brief was written from. It finds a figure the model made up;
 * it cannot see a right figure used for the wrong thing. Pure.
 */

/** "3", "2.1", "1/8", "594": thousands separators off, so 1,234 is 1234. */
function numbersIn(text: string): string[] {
  return (text.replace(/(\d),(?=\d{3}(?!\d))/g, '$1').match(/\d+(?:[./]\d+)?/g) ?? []).map((n) => (/^\d+\.\d+$/.test(n) ? String(Number(n)) : n));
}

/** Not figures: a list's "1.", a tile's 2:1 and the pattern called 45° diagonal. */
const plain = (text: string) => text.replace(/^\s*\d+[.)]\s/gm, '').replace(/\b2\s?:\s?1\b/g, '').replace(/\b45\s?°/g, '');

/** The numbers in `text` that are in none of the `source` strings, once each. */
export function unsourcedNumbers(text: string, source: unknown): string[] {
  const known = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === 'string') numbersIn(v).forEach((n) => known.add(n));
    else if (typeof v === 'number') known.add(String(v));
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(source);
  return [...new Set(numbersIn(plain(text)))].filter((n) => !known.has(n));
}
