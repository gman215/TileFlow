import React from 'react';
import type { BenchCutList, BenchLayout, CapLayout, CurbLayout, LayoutResult, Vec2 } from '@tileflow/geometry';
import type { RegionCutList } from '../hooks/useCutList';
import type { ResolvedFinish } from '../utils/finish';
import { sheetTileFill } from './Print/sheetLook';

/** 039 — a bench or a curb folded out flat: its laid faces, their outlines and the letters of its cuts, one frame, mm. */
export interface Net {
  laid: { at: Vec2; result: LayoutResult }[];
  /** `side` — where the name stands: beside the face it names, or in it */
  faces: { id: string; name: string; x: number; y: number; width: number; height: number; side: 'top' | 'bottom' | 'left' }[];
  letters: { key: string; label: string; at: Vec2; size: number }[];
}

/** The front in the middle, the top over it and the ends beside it. */
export function benchNet(b: BenchLayout, cuts: BenchCutList | undefined, fmt: (mm: number) => string): Net {
  const at = (id: string): Vec2 => (id === 'top' ? { x: 0, y: -b.depth } : id === 'left' ? { x: -b.depth, y: 0 } : id === 'right' ? { x: b.box.width, y: 0 } : { x: 0, y: 0 });
  const size = (id: string, w: number, h: number) => (id === 'top' ? `Top · ${fmt(h)} deep` : id === 'front' ? `Front · ${fmt(w)} × ${fmt(h)}` : id === 'left' ? 'Left end' : 'Right end');
  return {
    laid: b.faces.map((f) => ({ at: at(f.id), result: f.result })),
    faces: b.faces.map((f) => ({ id: f.id, name: size(f.id, f.width, f.height), ...at(f.id), width: f.width, height: f.height, side: f.id === 'top' ? 'top' : 'bottom' })),
    letters: (cuts?.groups ?? []).flatMap((g) =>
      g.pieces.filter((p) => p.panelId === b.panelId).map((p) => ({ key: `${p.faceId}:${p.tileId}:${p.piece}`, label: g.label, at: { x: p.labelAt.x + at(p.faceId).x, y: p.labelAt.y + at(p.faceId).y }, size: p.labelSize }))
    ),
  };
}

/** 043 — a cap from above, its front edge at the bottom. */
export function capNet(c: CapLayout, cuts: BenchCutList | undefined, fmt: (mm: number) => string): Net {
  return {
    laid: [{ at: { x: 0, y: 0 }, result: c.result }],
    faces: [{ id: 'cap', name: `Front edge · ${fmt(c.width)} × ${fmt(c.depth)} deep`, x: 0, y: 0, width: c.width, height: c.depth, side: 'bottom' }],
    letters: (cuts?.groups ?? []).flatMap((g) => g.pieces.filter((p) => p.panelId === c.panelId).map((p) => ({ key: `${p.tileId}:${p.piece}`, label: g.label, at: p.labelAt, size: p.labelSize }))),
  };
}

/** The outside face, the top and the inside face, as seen from inside the shower. */
export function curbNet(c: CurbLayout, cuts: RegionCutList | undefined, fmt: (mm: number) => string): Net {
  const names = { outside: 'Outside', top: 'Top', inside: 'Inside' };
  return {
    laid: [{ at: { x: 0, y: 0 }, result: c.result }],
    faces: c.faces.map((f) => ({ id: f.id, name: `${names[f.id]} ${fmt(f.height)}`, x: 0, y: f.y, width: f.width, height: f.height, side: 'left' })),
    letters: (cuts?.groups ?? []).flatMap((g) => g.pieces.map((p) => ({ key: `${p.tileId}:${p.piece}`, label: g.label, at: p.labelAt, size: p.labelSize }))),
  };
}

/** The drawing, as large as its box (mm on paper, or the width it is given on screen). */
export default function Unfolded({ net, look = null, looks, box, label }: { net: Net; look?: ResolvedFinish | null; /** One for each of `net.laid`, where they differ (042) */ looks?: ResolvedFinish[]; box?: { w: number; h: number }; label: string }) {
  const x0 = Math.min(...net.faces.map((f) => f.x));
  const x1 = Math.max(...net.faces.map((f) => f.x + f.width));
  const y0 = Math.min(...net.faces.map((f) => f.y));
  const y1 = Math.max(...net.faces.map((f) => f.y + f.height));
  // Text the same size on paper whatever the shape: a curb is many times as long as it is high.
  const onScreen = !box;
  const fs = box ? Math.max((x1 - x0) / (box.w / 3.2), (y1 - y0) / (box.h / 3.2)) : (x1 - x0) / 26;
  const named = net.faces.some((f) => f.side === 'left');
  const left = named ? fs * 8.5 : fs;
  const pad = fs * 1.8;
  const vbW = x1 - x0 + left + fs;
  const vbH = y1 - y0 + 2 * pad;
  const k = box ? Math.min(box.w / vbW, box.h / vbH) : 0;
  const hair = fs / 14;
  return (
    <svg viewBox={`${x0 - left} ${y0 - pad} ${vbW} ${vbH}`} {...(onScreen ? { width: '100%', style: { display: 'block', maxHeight: 220 } } : { width: `${vbW * k}mm`, height: `${vbH * k}mm` })} role="img" aria-label={label}>
      {net.faces.map((f, i) => (
        <rect key={`b${f.id}`} x={f.x} y={f.y} width={f.width} height={f.height} fill={look ? (looks?.[i] ?? look).grout : '#fafaf9'} />
      ))}
      {net.laid.flatMap(({ at, result }, i) =>
        result.tiles.flatMap((t) =>
          (t.pieces?.length ? t.pieces : [t.clipped]).map((p, j) => (
            <polygon
              key={`${i}:${t.id}:${j}`}
              points={p.vertices.map((v) => `${v.x + at.x},${v.y + at.y}`).join(' ')}
              fill={look ? sheetTileFill(looks?.[i] ?? look, t.variant) : t.variant === 1 ? (t.isFull ? '#a8a29e' : '#d6a26f') : t.isFull ? '#f5f5f4' : '#fde7c8'}
              stroke={look ? (looks?.[i] ?? look).grout : '#a8a29e'}
              strokeWidth={hair}
            />
          ))
        )
      )}
      {net.faces.map((f) => (
        <rect key={`o${f.id}`} x={f.x} y={f.y} width={f.width} height={f.height} fill="none" stroke="#1c1917" strokeWidth={hair * 2.5} />
      ))}
      {!onScreen &&
        net.letters.map((l) => {
          const size = Math.min(l.size * 0.6, fs);
          return (
            <text key={l.key} x={l.at.x} y={l.at.y} fontSize={size} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill="#7c2d12" {...(look ? { stroke: '#fff', strokeWidth: size * 0.25, paintOrder: 'stroke' as const } : {})}>
              {l.label}
            </text>
          );
        })}
      {net.faces.map((f) => (
        <text
          key={`n${f.id}`}
          x={f.side === 'left' ? f.x - fs * 0.5 : f.x + f.width / 2}
          y={f.side === 'left' ? f.y + f.height / 2 : f.side === 'top' ? f.y - fs * 0.6 : f.y + f.height + fs * 1.1}
          fontSize={fs * 0.9}
          textAnchor={f.side === 'left' ? 'end' : 'middle'}
          dominantBaseline={f.side === 'left' ? 'central' : undefined}
          fill="#44403c"
        >
          {f.name}
        </text>
      ))}
    </svg>
  );
}
