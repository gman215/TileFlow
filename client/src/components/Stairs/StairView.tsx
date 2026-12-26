import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Group, Layer, Line, Rect, Stage, Text } from 'react-konva';
import type { StairFlight, StairLayout } from '@tileflow/geometry';
import { stairLayout } from '../../store/stairs';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { selectActiveStair } from '../../store/tileTarget';
import { useTextureImages } from '../../hooks/useTextureImages';
import { hasWebGL } from '../../utils/webgl';
import PartBoundary, { lazyPart } from '../Shell/PartBoundary';
import { useStairLooks } from './looks';
import { FACE_NAME, stairCount, stairLength, stairSummary } from '../../utils/stairText';
import type { MeasurementSystem } from '../../utils/measurements';
import { finishPaint, MAX_TEXTURED_TILES, patternProps, TEXTURE_MIN_PX } from '../Canvas/tilePaint';
import UndoRedo from '../Canvas/UndoRedo';
import { placeFaces, stairCutList, stairProfile } from './stairNet';

// The wall view's palette, so a step reads like a wall.
const BG = '#1B1A18';
const PANEL_FILL = '#26241F';
const FULL = '#8FB3D9';
const CUT = '#E0A074';
const FULL_DARK = '#4E7299';
const CUT_DARK = '#B0703F';
const TILE_EDGE = '#3A3A36';
const LABEL = 'rgba(255,255,255,0.8)';
const MUTED = 'rgba(255,255,255,0.5)';
const BODY = '#3B3833';
const NOSE = '#34D399';

// Its own chunk, with three.js, fetched the first time 3D is opened (020).
const Stairs3D = lazyPart(() => import('../../three/Stairs3D'));

/** 042 — the open flight: from the side, and one step's faces with every tile. */
export default function StairView() {
  const f = useTileFlowStore(selectActiveStair);
  const system = useTileFlowStore((s) => s.system);
  const look = useTileFlowStore((s) => s.look);
  const setLook = useTileFlowStore((s) => s.setLook);
  const stairView = useTileFlowStore((s) => s.stairView);
  const setStairView = useTileFlowStore((s) => s.setStairView);
  const webgl = useMemo(hasWebGL, []);
  const show3d = stairView === '3d' && webgl;
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver((e) => setSize({ width: e[0].contentRect.width, height: e[0].contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The floor's canvas is not mounted: help and the sidebar, as the wall view does.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) || el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '?') useTileFlowStore.getState().setHelpOpen(true);
      else if (e.key === '[') useTileFlowStore.getState().toggleSidebar();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!f) return null;
  const l = stairLayout(f);
  return (
    <div className="absolute inset-0 flex flex-col" style={{ background: BG }} data-testid="stair-view">
      <div className="flex flex-wrap items-center gap-x-3 px-4 py-2 text-white">
        <span className="text-[13px] font-medium">{f.name}</span>
        <span className="text-[11px] text-white/55">{stairCount(l)}</span>
        <div className="ml-auto flex items-center gap-1">
          <UndoRedo />
          <div className="flex items-center gap-1" role="group" aria-label="Look" data-testid="stair-look-switch">
            {(['cuts', 'finish'] as const).map((v) => (
              <button key={v} onClick={() => setLook(v)} aria-pressed={look === v} className={`rounded-full px-2.5 py-0.5 text-[11px] coarse:min-h-12 coarse:px-3.5 ${look === v ? 'bg-white text-ink' : 'text-white/70 hover:bg-white/10'}`}>
                {v === 'cuts' ? 'Cuts' : 'Finish'}
              </button>
            ))}
          </div>
          <span className="mx-1 h-4 w-px bg-white/15" />
          <div className="flex items-center gap-1" role="group" aria-label="Stairs view" data-testid="stair-view-switch">
            {(['flat', '3d'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setStairView(v)}
                disabled={v === '3d' && !webgl}
                aria-pressed={(v === '3d') === show3d}
                title={v === '3d' && !webgl ? "3D isn't available in this browser — WebGL is off or not supported." : undefined}
                className={`rounded-full px-2.5 py-0.5 text-[11px] disabled:cursor-not-allowed disabled:opacity-40 coarse:min-h-12 coarse:px-3.5 ${(v === '3d') === show3d ? 'bg-white text-ink' : 'text-white/70 hover:bg-white/10'}`}
              >
                {v === 'flat' ? 'Flat' : '3D'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="sr-only">{`${f.name}: ${stairSummary(f, l, system)}.`}</p>
      <div ref={boxRef} className="relative min-h-0 flex-1">
        {show3d && (
          <PartBoundary what="The 3D view" onClose={() => setStairView('flat')} closeLabel="Flat view" dark>
            <Suspense fallback={<p className="p-4 text-[12px] text-white/60" data-testid="loading-3d">Loading 3D…</p>}>
              {/* On a phone the figures card is as wide as the view: the flight stands above it. */}
              <div className="absolute inset-x-0 top-0" style={{ bottom: size.width < 480 ? Math.min(250, size.height * 0.5) : 0 }}>
                <Stairs3D f={f} l={l} />
              </div>
            </Suspense>
          </PartBoundary>
        )}
        {!show3d && size.width > 0 && <Drawing f={f} l={l} system={system} size={size} finish={look === 'finish'} />}
      </div>
      <p className="ml-auto hidden max-w-[52%] px-4 py-1.5 text-right text-[10px] sm:block text-white/45">{show3d ? 'Drag to turn, scroll to zoom, right-drag to pan.' : 'Every step is the same, so one is drawn: its tread folded up from the nose, its riser below. Change the sizes in the panel.'}</p>
    </div>
  );
}

function Drawing({ f, l, system, size, finish }: { f: StairFlight; l: StairLayout; system: MeasurementSystem; size: { width: number; height: number }; finish: boolean }) {
  const wide = size.width > 620 && size.width > size.height * 0.9;
  // The figures card stands at the bottom left.
  const card = Math.min(230, size.height * 0.45);
  const side = wide ? { x: 0, y: 0, w: size.width * 0.42, h: size.height - card } : { x: 0, y: 0, w: size.width, h: (size.height - card) * 0.45 };
  const step = wide ? { x: size.width * 0.42, y: 0, w: size.width * 0.58, h: size.height } : { x: 0, y: side.h, w: size.width, h: size.height - card - side.h };
  return (
    <Stage width={size.width} height={size.height}>
      <Layer listening={false}>
        <Side f={f} l={l} system={system} box={side} />
        <Step f={f} l={l} system={system} box={step} finish={finish} />
      </Layer>
    </Stage>
  );
}

interface Box { x: number; y: number; w: number; h: number }
const FONT = 11;

function Side({ f, l, system, box }: { f: StairFlight; l: StairLayout; system: MeasurementSystem; box: Box }) {
  const p = useMemo(() => stairProfile(f, l), [f, l]);
  const [padX, padY] = [30, 34];
  const k = Math.min((box.w - 2 * padX - 40) / p.width, (box.h - 2 * padY) / p.height);
  if (k <= 0) return null;
  const x0 = box.x + (box.w - p.width * k) / 2 - 10;
  const y0 = box.y + (box.h + p.height * k) / 2;
  const X = (x: number) => x0 + x * k;
  const Y = (y: number) => y0 - y * k;
  const bar = (r: { x: number; y: number; w: number; h: number }, key: string, on: boolean) => <Rect key={key} x={X(r.x)} y={Y(r.y + r.h)} width={Math.max(1.5, r.w * k)} height={Math.max(1.5, r.h * k)} fill={on ? FULL : MUTED} />;
  return (
    <Group>
      <Line points={p.body.flatMap((v) => [X(v.x), Y(Math.max(0, v.y))])} closed fill={BODY} />
      <Line points={[X(0) - 22, Y(0), X(p.width) + 8, Y(0)]} stroke={MUTED} strokeWidth={1.5} />
      {p.risers.map((r, i) => bar(r, `r${i}`, f.faces))}
      {p.treads.map((r, i) => bar(r, `t${i}`, f.treads))}
      {p.upper && bar(p.upper, 'up', false)}
      {p.upper && <Text x={X(p.upper.x) - 90} y={Y(p.height) - 16} width={150} align="center" text="upper floor" fontSize={FONT - 1} fill={MUTED} />}
      <Line points={[X(p.width) + 14, Y(0), X(p.width) + 14, Y(p.height)]} stroke={MUTED} strokeWidth={1} />
      <Text x={X(p.width) + 18} y={Y(p.height / 2) - 6} width={90} text={`↕ ${stairLength(l.total, system)}`} fontSize={FONT} fill={LABEL} />
      <Text x={box.x} y={Y(0) + 8} width={box.w} align="center" text={`From the side · each step ${stairLength(f.rise, system)} up, ${stairLength(f.run, system)} on`} fontSize={FONT} fill={LABEL} />
    </Group>
  );
}

function Step({ f, l, system, box, finish }: { f: StairFlight; l: StairLayout; system: MeasurementSystem; box: Box; finish: boolean }) {
  const looks = useStairLooks(f, finish);
  const treadImages = useTextureImages(looks.tread ? [looks.tread.light.image, looks.tread.dark.image] : []);
  const riserImages = useTextureImages(looks.riser ? [looks.riser.light.image, looks.riser.dark.image] : []);
  const cuts = useMemo(() => stairCutList(l, system), [l, system]);
  const placed = useMemo(() => placeFaces(l, 0), [l]);
  const extra = l.faces.length > 2 || (l.faces.length === 2 && l.faces[0].kind === 'riser') ? 26 : 0;
  const last = placed[placed.length - 1];
  const height = last.at.y + last.face.height;
  const [padX, padY] = [58, 34];
  const k = Math.min((box.w - 2 * padX) / f.width, (box.h - 2 * padY - extra) / height);
  if (k <= 0) return null;
  const x0 = box.x + (box.w - f.width * k) / 2;
  const top = box.y + (box.h - height * k - extra) / 2;
  const count = l.faces.reduce((a, x) => a + x.result.tiles.length, 0);
  return (
    <Group>
      <Text x={x0 - 40} y={top - 20} width={f.width * k + 80} align="center" text={stairLength(f.width, system)} fontSize={FONT} fill={LABEL} />
      {placed.map(({ face, at }) => {
        const y0 = top + at.y * k + (face.id === 'first' ? extra : 0);
        const tread = face.kind === 'tread';
        const look = tread ? looks.tread : looks.riser;
        const tile = face.tileConfig;
        const paint = look ? finishPaint(look, tread ? treadImages : riserImages, Math.min(tile.width, tile.height) * k >= TEXTURE_MIN_PX && count <= MAX_TEXTURED_TILES) : null;
        const letters = finish ? [] : cuts.filter((g) => g.face === face.id);
        return (
          <Group key={face.id}>
            <Rect x={x0} y={y0} width={face.width * k} height={face.height * k} fill={paint ? paint.grout : PANEL_FILL} />
            {face.result.tiles.flatMap((t) => {
              const own = paint ? (t.variant === 1 ? paint.dark : paint.light) : null;
              return (t.pieces.length ? t.pieces : [t.clipped]).map((piece, i) => (
                <Line
                  key={`${t.id}-${i}`}
                  points={piece.vertices.flatMap((v) => [x0 + v.x * k, y0 + v.y * k])}
                  closed
                  fill={own ? own.color : t.isFull ? (t.variant === 1 ? FULL_DARK : FULL) : t.variant === 1 ? CUT_DARK : CUT}
                  {...(own?.image ? patternProps(t.original, own.image, k, x0, y0) : {})}
                  stroke={own ? undefined : TILE_EDGE}
                  strokeWidth={0.5}
                  strokeEnabled={!own}
                  perfectDrawEnabled={false}
                />
              ));
            })}
            {letters.flatMap((g) =>
              g.pieces.map((p) => {
                const fs = Math.min(p.labelSize * k * 0.6, 16);
                return fs < 8 ? null : <Text key={`${p.tileId}-${p.piece}`} x={x0 + p.labelAt.x * k - 20} y={y0 + p.labelAt.y * k - fs / 2} width={40} align="center" text={g.label} fontSize={fs} fontStyle="bold" fill="#3B1D0A" />;
              })
            )}
            {/* The nose: the tread's own edge over the riser's */}
            <Line points={tread ? [x0, y0 + face.height * k, x0 + face.width * k, y0 + face.height * k] : [x0, y0, x0 + face.width * k, y0]} stroke={NOSE} strokeWidth={2.5} />
            <Text x={x0 - 58} y={y0 + (face.height * k) / 2 - FONT - 2} width={52} align="right" text={`${FACE_NAME[face.id].replace('Bottom riser', 'Bottom')}\n× ${face.times}`} fontSize={FONT} fill={LABEL} />
            <Text x={x0 + face.width * k + 6} y={y0 + (face.height * k) / 2 - 6} width={52} text={stairLength(face.height, system)} fontSize={FONT} fill={LABEL} />
          </Group>
        );
      })}
    </Group>
  );
}
