import React, { createContext, useContext, useMemo } from 'react';
import type { TileConfig } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { finishKey, resolveFinish, type ResolvedFinish, type Surface } from '../../utils/finish';

/**
 * 019 R4 — whether the set-out sheet prints its drawings in the finish look.
 * A context, so the floor and wall pages read it without threading a prop
 * through every page component.
 */
export const SheetFinishContext = createContext(false);

/** The look to print for a tile on a surface, or null when the sheet prints the cut colours. */
export function useSheetFinish(tile: Pick<TileConfig, 'width' | 'height' | 'pattern'>, surface: Surface): ResolvedFinish | null {
  const on = useContext(SheetFinishContext);
  const finishes = useTileFlowStore((s) => s.finishes);
  const key = finishKey(tile, surface);
  // Stable while nothing changes: the wall page keys its 3D thumbnail on it.
  return useMemo(() => (on ? resolveFinish(finishes, key) : null), [on, finishes, key]);
}

/** Tiles' fill on paper: the look's colour (a photo prints as its average colour). */
export const sheetTileFill = (f: ResolvedFinish, variant?: 0 | 1) => (variant === 1 ? f.dark.color : f.light.color);

const swatch = (hex: string): React.CSSProperties => ({
  display: 'inline-block',
  width: '3mm',
  height: '3mm',
  verticalAlign: '-0.5mm',
  marginRight: '1.2mm',
  border: '0.2mm solid #a8a29e',
  background: hex,
  // Print the swatch even when the browser drops backgrounds.
  WebkitPrintColorAdjust: 'exact',
  printColorAdjust: 'exact',
});

/** Settings rows naming the tile and grout colours, and the guide note (AC-4.2). */
export function FinishRows({ f, checker, Row }: { f: ResolvedFinish; checker: boolean; Row: React.ComponentType<{ k: string; v: React.ReactNode }> }) {
  const look = (l: ResolvedFinish['light']) => (
    <>
      <span style={swatch(l.color)} />
      {l.color}
      {l.image ? ' (from the tile photo)' : ''}
    </>
  );
  return (
    <>
      <Row k={checker ? 'Tile colours' : 'Tile colour'} v={checker ? <>{look(f.light)} · {look(f.dark)}</> : look(f.light)} />
      <Row
        k="Grout colour"
        v={
          <>
            <span style={swatch(f.grout)} />
            {f.grout}
            <div style={{ fontSize: '6.5pt', color: '#78716c' }}>Screen and print colours are a guide — check a real tile and grout sample.</div>
          </>
        }
      />
    </>
  );
}
