import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { useStatsCollapsed } from '../src/components/Controls/statsCard';
import { ShellContext } from '../src/components/Shell/ShellContext';

// 045 — the figures card: one line on a phone until tapped, elsewhere as it was left.
let toggle: () => void;
function Card() {
  const [collapsed, t] = useStatsCollapsed();
  toggle = t;
  return <i>{collapsed ? 'line' : 'card'}</i>;
}
const show = (mode: 'phone' | 'tablet' | 'desktop') => renderToString(<ShellContext.Provider value={{ mode, toolsSlot: null }}><Card /></ShellContext.Provider>).replace(/<[^>]*>/g, '');
const store = (saved: Record<string, string>) => vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => void (saved[k] = v) });
afterEach(() => vi.unstubAllGlobals());

it('a phone starts with one line, whatever was saved; a tap opens the three cards and saves nothing', () => {
  const saved: Record<string, string> = { 'tileflow.statsCollapsed': '0' };
  store(saved);
  expect(show('phone')).toBe('line');
  toggle();
  expect(show('phone')).toBe('card');
  toggle();
  expect(show('phone')).toBe('line');
  expect(saved).toEqual({ 'tileflow.statsCollapsed': '0' });
});
it('a tablet and a computer start open, and keep what was chosen', () => {
  const saved: Record<string, string> = {};
  store(saved);
  for (const mode of ['tablet', 'desktop'] as const) expect(show(mode)).toBe('card');
  toggle();
  expect(saved).toEqual({ 'tileflow.statsCollapsed': '1' });
  expect(show('desktop')).toBe('line');
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('private'); } });
  expect(show('desktop')).toBe('card');
});
