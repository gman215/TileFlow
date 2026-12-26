import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Rect, Line, Text, Group, Circle } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { Polygon, WallFeature } from '@tileflow/geometry';
import { bandOutline, clipPolygon, endHeights, highestOver, lineAt, panelOutline, rectToPolygon, spanAbove, bandOpenings, runSurfaces, isPlanFeature } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useResolvedActiveRun } from '../../store/tileTarget';
import { formatWithUnit } from '../../utils/measurements';
import { snapGridMM } from '../../utils/snapping';
import { wallDisplay, FEATURE_NAMES } from '../Controls/WallRunPanel';
import { hasWebGL } from '../../utils/webgl';
import { finishKey, resolveFinish } from '../../utils/finish';
import { useTextureImages } from '../../hooks/useTextureImages';
import UndoRedo from './UndoRedo';
import PartBoundary, { lazyPart } from '../Shell/PartBoundary';
import { finishPaint, patternProps, MAX_TEXTURED_TILES, TEXTURE_MIN_PX } from './tilePaint';

// 020 — three.js and the 3D view are their own chunk, fetched the first time 3D is opened (AC-1.3).
const WallRun3D = lazyPart(() => import('../../three/WallRun3D'));

// The floor canvas's palette (TileCanvas), so a wall reads like a floor.
const BG = '#1B1A18';
const PANEL_FILL = '#26241F';
const FULL = '#8FB3D9';
const CUT = '#E0A074';
const FULL_DARK = '#4E7299';
const CUT_DARK = '#B0703F';
const TILE_EDGE = '#3A3A36';
const LABEL = 'rgba(255,255,255,0.75)';
const MUTED = 'rgba(255,255,255,0.45)';
const FEATURE = '#F59E0B';
const BAD = '#F87171';
const LEDGER = '#34D399';
const BAND = '#E9D5FF';
const BENCH = '#5EEAD4';
const PAD = 64;

/** 043 — clips a group to an outline given as flat points. */
const outlineClip = (p: number[]) => (ctx: { beginPath(): void; moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; closePath(): void }) => {
  ctx.beginPath();
  for (let i = 0; i < p.length; i += 2) (i ? ctx.lineTo : ctx.moveTo).call(ctx, p[i], p[i + 1]);
  ctx.closePath();
};

/**
 * The open wall run as an unfolded elevation (014 AC-1.5): walls side by side
 * as you face them, corners dashed, tiles in the floor's full / cut colours,
 * features that drag and snap, the ledger line, and each wall's size.
 *
 * Run engine space is already y-down with the run's top at 0 (`runSurfaces`),
 * so it maps to the screen with one scale and offset and no flip.
 */
export default function WallRunView() {
  // As laid: linked panels take their width and openings from the plan (R5).
  const resolved = useResolvedActiveRun();
  const run = resolved?.run;
  const layout = useTileFlowStore((s) => (run ? s.runLayouts[run.id] : undefined));
  const system = useTileFlowStore((s) => s.system);
  const updateFeature = useTileFlowStore((s) => s.updateFeature);
  const beginDrag = useTileFlowStore((s) => s.beginVertexDrag);
  const endDrag = useTileFlowStore((s) => s.endVertexDrag);

  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver((e) => setSize({ width: e[0].contentRect.width, height: e[0].contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The floor canvas is not mounted here, so the keys that are not about the
  // floor are handled again: help and the sidebar (010 R5). Undo is the stage's (033).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const st = useTileFlowStore.getState();
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '?') st.setHelpOpen(true);
        else if (e.key === '[') st.toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // A drag is measured from where it started, so slow moves smaller than the snap grid still count.
  const drag = useRef({ x: 0, y: 0, px: 0, py: 0, dx: 0, dy: 0 });

  const wallView = useTileFlowStore((s) => s.wallView);
  const setWallView = useTileFlowStore((s) => s.setWallView);
  const webgl = useMemo(hasWebGL, []);
  const show3d = wallView === '3d' && webgl;

  const surfaces = useMemo(() => (run ? runSurfaces(run) : null), [run]);
  // 019 R3 — the run's own look (a wall surface, AC-1.5), photos decoded once.
  const look = useTileFlowStore((s) => s.look);
  const setLook = useTileFlowStore((s) => s.setLook);
  const finishes = useTileFlowStore((s) => s.finishes);
  const resolvedLook = useMemo(
    () => (run && look === 'finish' ? resolveFinish(finishes, finishKey(run.tileConfig, 'wall')) : null),
    [run, look, finishes]
  );
  const images = useTextureImages(resolvedLook ? [resolvedLook.light.image, resolvedLook.dark.image] : []);
  // 032 — niches in a tile of their own have their own look.
  const nicheLooks = useMemo(
    () => new Map(look === 'finish' ? (layout?.interiors ?? []).filter((n) => n.ownTile).map((n) => [n.featureId, resolveFinish(finishes, finishKey(n.tileConfig, 'wall'))]) : []),
    [layout, look, finishes]
  );
  const bandLook = useMemo(() => (layout?.band && look === 'finish' ? resolveFinish(finishes, finishKey(layout.band.tileConfig, 'wall')) : null), [layout, look, finishes]);
  const bandImages = useTextureImages(bandLook ? [bandLook.light.image, bandLook.dark.image] : []);
  // 039 — benches in a tile of their own, as niches.
  const benchLooks = useMemo(
    () => new Map(look === 'finish' ? (layout?.benches ?? []).filter((b) => b.ownTile).map((b) => [b.panelId, resolveFinish(finishes, finishKey(b.tileConfig, 'wall'))]) : []),
    [layout, look, finishes]
  );
  if (!run || !surfaces) return null;

  const d = wallDisplay(system);
  const fmt = (mm: number) => formatWithUnit(mm, d);
  const W = surfaces.width;
  const H = surfaces.height;
  const scale = Math.max(0.01, Math.min((size.width - 2 * PAD) / Math.max(W, 1), (size.height - 2 * PAD) / Math.max(H, 1)));
  const ox = (size.width - W * scale) / 2;
  const oy = (size.height - H * scale) / 2;
  const X = (x: number) => ox + x * scale;
  const Y = (y: number) => oy + y * scale;
  const pts = (p: Polygon, dx: number, dy: number) => p.vertices.flatMap((v) => [X(v.x + dx), Y(v.y + dy)]);
  const issueIds = new Set((layout?.issues ?? []).map((i) => i.featureId).filter(Boolean));
  const gridMM = snapGridMM(system);
  const font = 11;
  const ledger = run.startHeight;
  const sloped = surfaces.panels.some((p) => p.top);
  const capOf = (id: string) => {
    const c = layout?.caps?.find((x) => x.panelId === id);
    return c ? ` · cap ${fmt(c.depth)} deep` : '';
  };
  const tileCount = layout?.panels.reduce((n, lp) => n + lp.result.tiles.length, 0) ?? 0;
  const paint = resolvedLook
    ? finishPaint(resolvedLook, images, Math.min(run.tileConfig.width, run.tileConfig.height) * scale >= TEXTURE_MIN_PX && tileCount <= MAX_TEXTURED_TILES)
    : null;

  return (
    <div className="absolute inset-0 flex flex-col" style={{ background: BG }} data-testid="wall-run-view">
      <div className="flex items-center gap-3 px-4 py-2 text-white">
        <span className="text-[13px] font-medium">{run.name}</span>
        <span className="text-[11px] text-white/55">
          {run.panels.length} wall{run.panels.length > 1 ? 's' : ''} · {fmt(W)} {show3d ? 'round the corners' : 'unfolded'}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <UndoRedo />
          {/* 019 R3 — the same Cuts / Finish switch as the floor (3D has its own chips) */}
          {!show3d && (
            <div className="flex items-center gap-1" role="group" aria-label="Look" data-testid="wall-look-switch">
              {(['cuts', 'finish'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setLook(v)}
                  aria-pressed={look === v}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] coarse:min-h-12 coarse:px-3.5 ${look === v ? 'bg-white text-ink' : 'text-white/70 hover:bg-white/10'}`}
                >
                  {v === 'cuts' ? 'Cuts' : 'Finish'}
                </button>
              ))}
              <span className="mx-1 h-4 w-px bg-white/15" />
            </div>
          )}
          {/* 020 AC-1.1, 1.4 — Flat or 3D; 3D says why when the browser cannot draw it. */}
          <div className="flex items-center gap-1" role="group" aria-label="Wall view">
            {(['flat', '3d'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setWallView(v)}
                disabled={v === '3d' && !webgl}
                title={v === '3d' && !webgl ? "3D isn't available in this browser — WebGL is off or not supported." : v === '3d' ? 'The walls standing as they will be' : 'Unfolded, every wall face on — exact dimensions'}
                className={`rounded-full px-2.5 py-0.5 text-[11px] coarse:min-h-12 coarse:px-3.5 disabled:cursor-not-allowed disabled:opacity-40 ${
                  (v === '3d' ? show3d : !show3d) ? 'bg-white text-ink' : 'text-white/70 hover:bg-white/10'
                }`}
              >
                {v === 'flat' ? 'Flat' : '3D'}
              </button>
            ))}
          </div>
        </div>
      </div>
      {wallView === '3d' && !webgl && (
        <p className="px-4 pb-1 text-[11px] text-amber-300" data-testid="no-webgl">
          3D isn't available in this browser, so the walls are shown flat.
        </p>
      )}
      <div ref={boxRef} className="relative flex-1">
        {show3d ? (
          layout ? (
            <PartBoundary what="The 3D view" onClose={() => useTileFlowStore.getState().setWallView('flat')} closeLabel="Flat view" dark><Suspense fallback={<p className="p-4 text-[12px] text-white/60" data-testid="loading-3d">Loading 3D…</p>}>
              <WallRun3D run={run} layout={layout} />
            </Suspense></PartBoundary>
          ) : (
            <p className="p-4 text-[12px] text-white/60">Laying out the walls…</p>
          )
        ) : size.width > 0 && (
          <Stage width={size.width} height={size.height}>
            <Layer>
              {surfaces.panels.map((p) => p.top ? (
                <Line key={`bg-${p.panelId}`} points={pts(panelOutline(p), p.origin.x, p.origin.y)} closed fill={paint ? paint.grout : PANEL_FILL} listening={false} />
              ) : (
                <Rect key={`bg-${p.panelId}`} x={X(p.origin.x)} y={Y(p.origin.y)} width={p.width * scale} height={p.height * scale} fill={paint ? paint.grout : PANEL_FILL} listening={false} />
              ))}

              {/* Tiles: every piece, in the panel's place along the run */}
              {layout?.panels.map((lp) => {
                const s = surfaces.panels.find((q) => q.panelId === lp.panelId);
                if (!s) return null;
                return lp.result.tiles.map((t) => {
                  // 019 — Finish: the run's colour or photo (in the tile's frame), grout showing between.
                  const lookPaint = paint ? (t.variant === 1 ? paint.dark : paint.light) : null;
                  const pattern = lookPaint?.image ? patternProps(t.original, lookPaint.image, scale, X(s.origin.x), Y(s.origin.y)) : undefined;
                  return (t.pieces.length ? t.pieces : [t.clipped]).map((piece, k) => (
                    <Line
                      key={`${lp.panelId}-${t.id}-${k}`}
                      points={pts(piece, s.origin.x, s.origin.y)}
                      closed
                      fill={lookPaint ? lookPaint.color : t.isFull ? (t.variant === 1 ? FULL_DARK : FULL) : t.variant === 1 ? CUT_DARK : CUT}
                      {...pattern}
                      stroke={lookPaint ? undefined : TILE_EDGE}
                      strokeWidth={lookPaint ? 0 : 0.5}
                      strokeEnabled={!lookPaint}
                      listening={false}
                      perfectDrawEnabled={false}
                    />
                  ));
                });
              })}

              {/* 038 — the accent band, outlined so it reads as one in the cut colours too */}
              {layout?.band?.panels.map((b) => {
                const s = surfaces.panels.find((q) => q.panelId === b.panelId);
                if (!s) return null;
                const tc = layout.band!.tileConfig;
                const own = bandLook ? finishPaint(bandLook, bandImages, Math.min(tc.width, tc.height) * scale >= TEXTURE_MIN_PX && tileCount <= MAX_TEXTURED_TILES) : null;
                const [x, y] = [X(s.origin.x), Y(s.origin.y)];
                return (
                  <Group key={`band-${b.panelId}`} listening={false}>
                    <Line points={pts(bandOutline(s, b), s.origin.x, s.origin.y)} closed fill={own ? own.grout : PANEL_FILL} />
                    {b.result.tiles.flatMap((t) => {
                      const p = own ? (t.variant === 1 ? own.dark : own.light) : null;
                      return (t.pieces.length ? t.pieces : [t.clipped]).map((piece, k) => (
                        <Line
                          key={`${t.id}-${k}`}
                          points={pts(piece, s.origin.x, s.origin.y)}
                          closed
                          fill={p ? p.color : t.isFull ? (t.variant === 1 ? FULL_DARK : FULL) : t.variant === 1 ? CUT_DARK : CUT}
                          {...(p?.image ? patternProps(t.original, p.image, scale, x, y) : {})}
                          stroke={p ? undefined : TILE_EDGE}
                          strokeWidth={p ? 0 : 0.5}
                          strokeEnabled={!p}
                          perfectDrawEnabled={false}
                        />
                      ));
                    })}
                    {!own && [b.top, b.bottom].map((at, i) => {
                      // 043 — as far as the slope lets it go.
                      const on = lineAt(s, s.height - at);
                      return on && <Line key={`e${i}`} points={[x + on.x0 * scale, y + at * scale, x + on.x1 * scale, y + at * scale]} stroke={BAND} strokeWidth={1.5} />;
                    })}
                    {bandOpenings(s, b).map((r, i) => (
                      <Rect key={`o${i}`} x={x + r.x * scale} y={y + r.y * scale - 1} width={r.width * scale} height={r.height * scale + 2} fill={paint ? paint.grout : PANEL_FILL} />
                    ))}
                  </Group>
                );
              })}

              {/* 032 — a niche's back in its opening, and its shelves' front edges, as you face it */}
              {layout?.interiors?.map((n) => {
                const s = surfaces.panels.find((q) => q.panelId === n.panelId);
                if (!s) return null;
                const own = nicheLooks.get(n.featureId);
                return (
                  <Group key={`in-${n.featureId}`} listening={false}>
                    <Rect x={X(s.origin.x + n.box.x)} y={Y(s.origin.y + n.box.y)} width={n.box.width * scale} height={n.box.height * scale} fill={own ? own.grout : paint ? paint.grout : PANEL_FILL} />
                    {n.faces
                      .filter((face) => face.kind === 'back' || face.kind === 'shelf-front')
                      .flatMap((face) =>
                        face.result.tiles.flatMap((t) =>
                          t.pieces.map((piece, k) => {
                            const colour = own ? (t.variant === 1 ? own.dark.color : own.light.color) : paint ? (t.variant === 1 ? paint.dark.color : paint.light.color) : t.isFull ? (t.variant === 1 ? FULL_DARK : FULL) : t.variant === 1 ? CUT_DARK : CUT;
                            const image = own ? undefined : (t.variant === 1 ? paint?.dark : paint?.light)?.image;
                            const photo = image ? patternProps(t.original, image, scale, X(s.origin.x + face.at.x), Y(s.origin.y + face.at.y)) : {};
                            return <Line key={`${face.id}-${t.id}-${k}`} points={pts(piece, s.origin.x + face.at.x, s.origin.y + face.at.y)} closed fill={colour} stroke={paint ? undefined : TILE_EDGE} strokeWidth={0.5} strokeEnabled={!paint} perfectDrawEnabled={false} {...photo} />;
                          })
                        )
                      )}
                    {/* Set back from the wall's face: a shade darker */}
                    <Rect x={X(s.origin.x + n.box.x)} y={Y(s.origin.y + n.box.y)} width={n.box.width * scale} height={n.box.height * scale} fill="rgba(0,0,0,0.18)" />
                  </Group>
                );
              })}

              {/* 039 — a bench's front where it stands, as you face it; hatched where its end hides the next wall */}
              {/* 043 — a half wall's cap is seen edge on */}
              {layout?.caps?.map((c) => {
                const s = surfaces.panels.find((q) => q.panelId === c.panelId);
                return s && <Line key={`cap-${c.panelId}`} name="cap" listening={false} points={[X(s.origin.x + c.x), Y(s.origin.y) - 2, X(s.origin.x + Math.min(s.width, c.x + c.width)), Y(s.origin.y) - 2]} stroke={BAND} strokeWidth={4} />;
              })}
              {layout?.benches?.map((b) => {
                const s = surfaces.panels.find((q) => q.panelId === b.panelId);
                const front = b.faces.find((x) => x.id === 'front');
                if (!s || !front) return null;
                const own = benchLooks.get(b.panelId);
                const [x, y] = [s.origin.x + b.box.x, s.origin.y + b.box.y];
                const top = y + (b.slab ?? 0);
                return (
                  <Group key={`bench-${b.panelId}`} listening={false} name="bench">
                    <Rect x={X(x)} y={Y(y)} width={b.box.width * scale} height={b.box.height * scale} fill={own ? own.grout : paint ? paint.grout : PANEL_FILL} />
                    {front.result.tiles.flatMap((t) =>
                      (t.pieces.length ? t.pieces : [t.clipped]).map((piece, k) => {
                        const set = own ?? paint;
                        const p = set ? (t.variant === 1 ? set.dark : set.light) : null;
                        const image = own ? undefined : (t.variant === 1 ? paint?.dark : paint?.light)?.image;
                        return (
                          <Line
                            key={`${t.id}-${k}`}
                            points={pts(piece, x, top)}
                            closed
                            fill={p ? p.color : t.isFull ? (t.variant === 1 ? FULL_DARK : FULL) : t.variant === 1 ? CUT_DARK : CUT}
                            {...(image ? patternProps(t.original, image, scale, X(x), Y(top)) : {})}
                            stroke={p ? undefined : TILE_EDGE}
                            strokeWidth={0.5}
                            strokeEnabled={!p}
                            perfectDrawEnabled={false}
                          />
                        );
                      })
                    )}
                    {b.slab !== undefined && <Rect x={X(x)} y={Y(y)} width={b.box.width * scale} height={b.slab * scale} fill="#D6D3D1" />}
                    <Rect x={X(x)} y={Y(y)} width={b.box.width * scale} height={b.box.height * scale} stroke={BENCH} strokeWidth={2} />
                    {/* Under the wall: over the tiles it could not be read */}
                    <Text x={X(x) - 60} y={Y(H) + font + 18} width={b.box.width * scale + 120} align="center" text={`Bench · ↑ ${fmt(b.box.height)} · ${fmt(b.depth)} deep`} fontSize={font} fill={BENCH} />
                    {surfaces.panels.flatMap((q) =>
                      (q.covered ?? [])
                        .filter((r) => r.bench === b.panelId && q.panelId !== b.panelId)
                        .map((r) => {
                          const [rx, ry, rw, rh] = [X(q.origin.x + r.x), Y(q.origin.y + r.y), r.width * scale, r.height * scale];
                          return (
                            <Group key={`cov-${q.panelId}`} {...(q.top ? { clipFunc: outlineClip(pts(clipPolygon(rectToPolygon(r.x, r.y, r.width, r.height), panelOutline(q)), q.origin.x, q.origin.y)) } : { clipX: rx, clipY: ry, clipWidth: rw, clipHeight: rh })}>
                              <Rect x={rx} y={ry} width={rw} height={rh} fill={BG} opacity={0.85} />
                              {Array.from({ length: Math.ceil((rw + rh) / 9) }, (_, i) => (
                                <Line key={i} points={[rx + i * 9, ry, rx + i * 9 - rh, ry + rh]} stroke={BENCH} strokeWidth={1} opacity={0.55} />
                              ))}
                              <Rect x={rx} y={ry} width={rw} height={rh} stroke={BENCH} strokeWidth={2} dash={[5, 4]} />
                            </Group>
                          );
                        })
                    )}
                  </Group>
                );
              })}

              {/* Corners between walls */}
              {surfaces.panels.slice(1).map((p, i) => (
                <Group key={`c-${p.panelId}`} listening={false}>
                  <Line points={[X(p.x0), Y(0) - 12, X(p.x0), Y(H) + 12]} stroke={MUTED} strokeWidth={1} dash={[5, 4]} />
                  <Text
                    x={X(p.x0) - 40}
                    y={Y(H) + 14}
                    width={80}
                    align="center"
                    text={`${run.panels[i].corner === 'outside' ? 'outside' : 'inside'}${run.panels[i].continuity === 'restart' ? ' · restart' : ''}`}
                    fontSize={font - 1}
                    fill={MUTED}
                  />
                </Group>
              ))}

              {/* 038 — how high the band's bottom edge is, in the right margin */}
              {layout?.band && (
                <Text x={X(W) + 6} y={Y(H - layout.band.bottom) - font} width={PAD - 8} text={`band\n↑ ${fmt(layout.band.bottom)}`} fontSize={font - 1} fill={BAND} listening={false} />
              )}

              {/* Ledger */}
              {ledger !== undefined && ledger > 0 && (
                <Group listening={false}>
                  {surfaces.panels.map((p) => {
                    const on = spanAbove(p, ledger);
                    return on && <Line key={`l-${p.panelId}`} points={[X(p.x0 + on.x0), Y(H - ledger), X(p.x0 + on.x1), Y(H - ledger)]} stroke={LEDGER} strokeWidth={1.5} dash={[8, 4]} />;
                  })}
                  {/* Above the line, at the run's left end: readable over any tile. */}
                  <Text x={X(0) + 4} y={Y(H - ledger) - font - 4} text={`ledger ${fmt(ledger)}`} fontSize={font} fontStyle="bold" fill={LEDGER} shadowColor="#000" shadowBlur={3} shadowOpacity={0.9} />
                </Group>
              )}

              {/* Features: drag to move; red when refused */}
              {run.panels.map((panel, pi) => {
                const s = surfaces.panels[pi];
                return panel.features.map((f) => {
                  const bad = issueIds.has(f.id);
                  // Plan openings are edited in the plan; here they only show (AC-5.2).
                  const fromPlan = isPlanFeature(f.id);
                  const color = bad ? BAD : FEATURE;
                  const fh = f.round ? f.width : f.height;
                  // Elevation (y up, panel-local) → run engine space (y down).
                  const ex = s.x0 + f.x;
                  const ey = s.origin.y + (panel.height - f.y - fh);
                  return (
                    <Group
                      key={f.id}
                      draggable={!fromPlan}
                      data-feature={f.id}
                      onDragStart={(e: KonvaEventObject<DragEvent>) => {
                        const p = e.target.getStage()?.getPointerPosition() ?? { x: 0, y: 0 };
                        drag.current = { x: f.x, y: f.y, px: p.x, py: p.y, dx: 0, dy: 0 };
                        beginDrag();
                      }}
                      onDragMove={(e: KonvaEventObject<DragEvent>) => {
                        // Measured from the pointer, not the node: a layout landing
                        // mid-drag re-renders the stage, and Konva re-bases the node's
                        // own drag offset when it does — the feature jumped back.
                        const p = e.target.getStage()?.getPointerPosition();
                        e.target.position({ x: 0, y: 0 });
                        if (!p) return;
                        drag.current.dx = (p.x - drag.current.px) / scale;
                        drag.current.dy = (p.y - drag.current.py) / scale;
                        const snap = (v: number) => Math.round(v / gridMM) * gridMM;
                        const next: Partial<WallFeature> = { x: snap(drag.current.x + drag.current.dx), y: snap(drag.current.y - drag.current.dy) };
                        updateFeature(run.id, f.id, next);
                      }}
                      onDragEnd={endDrag}
                    >
                      {f.round ? (
                        <Circle x={X(ex + f.width / 2)} y={Y(ey + f.width / 2)} radius={(f.width / 2) * scale} fill="rgba(245,158,11,0.15)" stroke={color} strokeWidth={1.5} />
                      ) : (
                        <Rect x={X(ex)} y={Y(ey)} width={f.width * scale} height={fh * scale} fill={f.kind === 'window' ? 'rgba(147,197,253,0.18)' : f.interior?.tiled ? 'rgba(0,0,0,0)' : 'rgba(245,158,11,0.12)'} stroke={color} strokeWidth={1.5} dash={f.kind === 'niche' ? undefined : [6, 3]} />
                      )}
                      {/* Inside the feature: it is the one place with no tile behind it. */}
                      <Text
                        x={X(ex)}
                        y={Y(ey + fh / 2) - font / 2}
                        width={f.width * scale}
                        align="center"
                        text={f.round ? '' : fromPlan ? `${f.kind === 'window' ? 'Window' : 'Door'} · plan` : FEATURE_NAMES[f.kind]}
                        fontSize={font - 1}
                        fill={f.interior?.tiled ? '#fff' : color}
                        {...(f.interior?.tiled ? { shadowColor: '#000', shadowBlur: 3, shadowOpacity: 0.9 } : {})}
                        listening={false}
                      />
                    </Group>
                  );
                });
              })}

              {/* Each wall's width above it, height beside the first and any taller or shorter one */}
              {surfaces.panels.map((p, i) => (
                <Group key={`dim-${p.panelId}`} listening={false}>
                  <Text x={X(p.x0)} y={Y(p.origin.y) - font - 8 - (sloped ? font + 4 : 0)} width={p.width * scale} align="center" text={`Wall ${i + 1} · ${fmt(p.width)}${p.top?.kind === 'peak' ? ` · peak ${fmt(p.height)}` : ''}${capOf(p.panelId)}`} fontSize={font} fill={LABEL} />
                  {/* 043 — with a slope in the run, each wall's end heights stand over its own corners, clear of the top */}
                  {sloped && (p.top ? (['left', 'right'] as const) : (['left'] as const)).map((side) => {
                    const h = endHeights(p)[side];
                    const long = Math.min(p.width, ((fmt(h).length + 3) * font * 0.55) / scale);
                    return <Text key={side} x={X(p.x0) + 2} y={Y(H - (side === 'left' ? highestOver(p, 0, long) : highestOver(p, p.width - long, p.width))) - font - 3} width={p.width * scale - 4} align={side} text={`↕ ${fmt(h)}`} fontSize={font - 1} fill={LABEL} />;
                  })}
                  {/* Heights in the left margin, level with each wall's top */}
                  {!sloped && (i === 0 || p.height !== surfaces.panels[i - 1].height) && (
                    <Text x={X(0) - PAD + 2} y={Y(p.origin.y) - font / 2} width={PAD - 8} align="right" text={`↕ ${fmt(p.height)}`} fontSize={font - 1} fill={LABEL} />
                  )}
                </Group>
              ))}
            </Layer>
          </Stage>
        )}
      </div>
      {/* On a phone the figures sit over this line */}
      <p className="hidden px-4 py-1.5 text-[10px] text-white/40 sm:block">
        {show3d
          ? 'Drag to turn, scroll to zoom, right-drag to pan. Edit in the sidebar or the flat view.'
          : 'Walls shown unfolded, as you face them. Drag a window, niche or valve to move it.'}
      </p>
    </div>
  );
}
