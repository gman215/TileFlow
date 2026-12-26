import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { wallSizeText } from '../../utils/wallText';
import { hasWebGL } from '../../utils/webgl';
import type { BandLayout, BenchLayout, NicheLayout, Polygon, RunLayout, WallRun } from '@tileflow/geometry';
import { bandOpenings, bandOutline, clipPolygon, endHeights, heightAt, highestOver, panelOutline, rectToPolygon, spanAbove, resolveRun, runSetOut, runSurfaces, isPlanFeature } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { lineName } from '../../utils/order';
import { runLines } from '../../utils/runOrder';
import { useMaterialLines } from '../../hooks/useMaterials';
import { materialNeed } from '../../utils/materials';
import { useRunBuffer } from '../../hooks/useOrder';
import { runReuse, reuseHeadline } from '../../utils/reuse';
import { boxesForOrders, productKey } from '../../utils/boxes';
import { useSheets } from '../../hooks/useSheets';
import { sheetRows } from '../../utils/sheets';
import { cutLength } from '../../hooks/useCutList';
import { formatArea, formatWithUnit, groutDisplay, tileDisplay, type MeasurementSystem } from '../../utils/measurements';
import { PATTERNS } from '../Controls/TilePanel';
import { ALIGNMENTS } from '../Controls/OptimizationPanel';
import { FEATURE_NAMES, wallDisplay } from '../Controls/WallRunPanel';
import { bandText, benchTexts, buildRunCutList, capTexts, otherOrderText, panelNames, trimText } from '../Controls/RunStatsPanel';
import { BenchPage, CapPage } from './FacesPage';
import NichePage, { useNicheLook } from './NichePage';
import { CutTable, Header, Row, th, td, mono, h3, PAD, SIDE, FIRST_PAGE_ROWS, MORE_ROWS } from './SetOutSheet';
import { sheetLetters } from './cutLetters';
import { FinishRows, sheetTileFill, useSheetFinish } from './sheetLook';
import { finishKey, nicheLooks, regionLooks, resolveFinish, type ResolvedFinish } from '../../utils/finish';
import { settingsOf } from '../../store/planHelpers';
import { loadImage } from '../../hooks/useTextureImages';

/** Height of the 3D view on the sheet, mm (020 AC-8.2) */
const THUMB_H = 44;

const pts = (p: Polygon, dx: number, dy: number) => p.vertices.map((v) => `${v.x + dx},${v.y + dy}`).join(' ');

/** The runs that have a layout, as laid (plan links resolved). */
export function useSheetRuns(): { run: WallRun; layout: RunLayout }[] {
  const runs = useTileFlowStore((s) => s.wallRuns);
  const runLayouts = useTileFlowStore((s) => s.runLayouts);
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  return useMemo(
    () =>
      runs
        .filter((r) => runLayouts[r.id])
        .map((r) => ({ run: resolveRun(r, plan, derived).run, layout: runLayouts[r.id] })),
    [runs, runLayouts, plan, derived]
  );
}

/**
 * One set-out page per wall run (014 AC-6.3): the unfolded elevation with its
 * walls dimensioned, features placed, the ledger and a plumb line per wall,
 * then the order and the cut list — every figure the engine's.
 */
export default function WallRunPage({
  run,
  layout,
  system,
  paper,
  projectName,
}: {
  run: WallRun;
  layout: RunLayout;
  system: MeasurementSystem;
  paper: { w: number; h: number };
  projectName: string;
}) {
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const roomId = run.panels.find((p) => p.source)?.source?.roomId ?? null;
  const roomLayout = useTileFlowStore((s) => (roomId ? s.roomLayouts[roomId] : undefined));
  const roomOrigin = useTileFlowStore((s) => (roomId ? s.roomOrigins[roomId] : undefined));
  // 020 AC-8.2 — a 3D view from Front, drawn when the sheet opens. The 3D code
  // is fetched only here and only with WebGL; without it the page is 014's.
  const [thumb, setThumb] = useState<string | null>(null);
  // 019 AC-4.1 — in the finish look the 3D view is drawn in it too: the run's
  // (wall) look, and the linked room's floor look.
  const look = useSheetFinish(run.tileConfig, 'wall');
  const finishes = useTileFlowStore((s) => s.finishes);
  const floorLook = useMemo(() => {
    const room = roomId && plan ? plan.rooms.find((r) => r.id === roomId) : undefined;
    return look && room && plan ? resolveFinish(finishes, finishKey(settingsOf(plan, room).tileConfig, 'floor')) : look;
  }, [look, finishes, roomId, plan]);
  useEffect(() => {
    if (!hasWebGL()) return;
    let live = true;
    // Photos decoded (once, shared with the app) before the off-screen render.
    const palette = async (f: ResolvedFinish) => {
      const img = async (u?: string) => (u ? await loadImage(u).catch(() => undefined) : undefined);
      return { light: { color: f.light.color, image: await img(f.light.image) }, dark: { color: f.dark.color, image: await img(f.dark.image) }, grout: f.grout };
    };
    const own = async () => new Map(await Promise.all([...nicheLooks(layout, finishes)].map(async ([k, f]) => [k, await palette(f)] as const)));
    const laid = async () => new Map(await Promise.all([...regionLooks(roomLayout, finishes)].map(async ([k, f]) => [k, await palette(f)] as const)));
    Promise.all([import('../../three/thumbnail'), look ? palette(look) : null, floorLook ? palette(floorLook) : null, look ? own() : undefined, look ? laid() : undefined])
      .then(([m, wall, floor, niches, regions]) => {
        const url = m.renderThumbnail(
          run,
          layout,
          plan,
          derived,
          roomLayout && roomOrigin ? { layout: roomLayout, origin: roomOrigin } : null,
          undefined,
          wall ? { mode: 'finish', wall, floor: floor ?? wall, niches, regions } : undefined
        );
        if (live) setThumb(url);
      })
      .catch(() => {
        /* the page stands without it */
      });
    return () => {
      live = false;
    };
  }, [run, layout, plan, derived, roomLayout, roomOrigin, look, floorLook, finishes]);
  const surfaces = useMemo(() => runSurfaces(run), [run]);
  const setOut = useMemo(() => runSetOut(run, layout, surfaces), [run, layout, surfaces]);
  const cuts = useMemo(() => buildRunCutList(layout, run, system), [layout, run, system]);
  const bandLetters = useMemo(() => bandLettersOf(layout, cuts, surfaces), [layout, cuts, surfaces]);
  const wd = wallDisplay(system);
  const f = (mm: number) => formatWithUnit(mm, wd);
  const tile = tileDisplay(system);
  const total = layout.total;
  const { lines: materials, several } = useMaterialLines(run.id);
  const buffer = useRunBuffer(run.id, run.tileConfig.pattern);
  // 032 — the run's tile, niche insides in it; then the niches' own tiles, and the band's (038).
  const [line, ...others] = runLines(run, layout, buffer.pct);
  const { orders: colourOrders, order } = line;
  const sheets = useSheets(run.id); // 035
  const boxSizes = sheets.boxes.order;
  const perBox = boxSizes[productKey(run.tileConfig)];
  const box = boxesForOrders(colourOrders, perBox);

  // As on a floor's page, the side column is measured and cut rows move on.
  const sideRef = useRef<HTMLDivElement>(null);
  const [firstRows, setFirstRows] = useState(FIRST_PAGE_ROWS);
  // 038 — the band's cuts stand under the walls' where there is room, else on a page of their own.
  const [bandBeside, setBandBeside] = useState(true);
  // …and where a banded run's column is still too long with no cuts left in it, so does the order.
  const [orderOver, setOrderOver] = useState(false);
  useLayoutEffect(() => {
    setFirstRows(FIRST_PAGE_ROWS);
    setBandBeside(true);
    setOrderOver(false);
  }, [layout]);
  useLayoutEffect(() => {
    const el = sideRef.current;
    if (!el || el.scrollHeight <= el.clientHeight + 1) return;
    if (cuts.band.length && bandBeside) setBandBeside(false);
    else if (firstRows > (cuts.holes.length ? -1 : 0)) setFirstRows((n) => n - 1);
    else if ((layout.band || layout.benches || layout.caps) && !orderOver) {
      // It leaves room for the cuts again.
      setOrderOver(true);
      setFirstRows(FIRST_PAGE_ROWS);
    }
  });
  // Below no rows at all, the drilled holes move on too.
  const holesOver = firstRows < 0;
  const onFirst = Math.max(0, firstRows);
  const first = cuts.groups.slice(0, onFirst);
  const rest = cuts.groups.slice(onFirst);
  /** 043 — how an angled piece is marked takes two lines */
  const fit = (groups: typeof cuts.groups, room: number) => {
    let n = 0;
    for (let used = 0; n < groups.length && (used += groups[n].slant ? 2 : 1) <= room; n++);
    return Math.max(1, n);
  };
  const more: { left: typeof cuts.groups; right: typeof cuts.groups }[] = [];
  // The holes, when they move, stand over the first column of the first of those pages.
  const leftRows = (page: number) => (holesOver && page === 0 ? Math.max(0, MORE_ROWS - cuts.holes.length - 4) : MORE_ROWS);
  for (let i = 0; i < rest.length || (holesOver && more.length === 0); ) {
    const room = leftRows(more.length);
    const a = room > 0 ? fit(rest.slice(i), room) : 0;
    const b = fit(rest.slice(i + a), MORE_ROWS);
    more.push({ left: rest.slice(i, i + a), right: rest.slice(i + a, i + a + b) });
    i += a + b;
  }

  const holes = cuts.holes.length > 0 && (
    <>
      <div style={h3}>Drilled holes</div>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={th}></th>
            <th style={th}>Wall</th>
            <th style={th}>Size</th>
            <th style={th}>Centre on the tile</th>
          </tr>
        </thead>
        <tbody>
          {cuts.holes.map((h) => (
            <tr key={h.label}>
              <td style={{ ...td, ...mono, fontWeight: 700, color: '#1d4ed8' }}>{h.label}</td>
              <td style={td}>{panelNames(run, [h.panelId]).replace('Wall ', '')}{h.band && ', band'}</td>
              <td style={{ ...td, ...mono }}>{h.round ? `⌀ ${cutLength(h.width, system)}` : `${cutLength(h.width, system)} × ${cutLength(h.height, system)}`}</td>
              <td style={{ ...td, ...mono }}>
                {cutLength(h.fromLeft, system)} ← · ↑ {cutLength(h.fromBottom, system)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );

  const orderRows = (
    <>
      <div style={h3}>Order</div>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <tbody>
          <Row k="Tiles placed" v={`${line.placed} (${line.counts.fullTileCount} full, ${line.counts.cutTileCount} cut)${line.nicheMm2 ? ', niche included' : ''}`} />
          <Row k="Order" v={<b>{order} tiles incl. {buffer.pct} %</b>} />
          {colourOrders.length > 1 && <Row k="By colour" v={colourOrders.map((n, i) => `${lineName(run.tileConfig, i)} ${n}`).join(' · ')} />}
          {sheetRows(sheets.of(run.id)).map((s) => <Row key={s.id} k={s.k} v={<><b>{s.buy}</b>{` (${s.more})`}</>} />)}
          {box && <Row k="Boxes" v={<b>{`${box.boxes} × ${perBox} = ${box.tiles} tiles`}</b>} />}
          {others.map((l) => (
            <Row key={l.id} k={`${l.name} tile`} v={<b>{otherOrderText(l, boxSizes[l.key], system, sheets.of(`${run.id}:${l.id}`))}</b>} />
          ))}
          {materials.map((m, i) => (
            <Row key={`m${i}`} k={m.short} v={materialNeed(m, several)} />
          ))}
          {total.cutTileCount > 0 && (
            <Row k="Offcuts" v={`${reuseHeadline(runReuse(layout, run.tileConfig), line.placed).replace('With offcut reuse: ', 'reused: ')} — not taken off the order`} />
          )}
        </tbody>
      </table>
    </>
  );

  const bandHead = layout.band && (
    <div style={h3}>
      Band cuts <span style={{ fontWeight: 400, color: '#78716c' }}>· {formatWithUnit(layout.band.tileConfig.width, tile)} × {formatWithUnit(layout.band.tileConfig.height, tile)}, {cuts.band.reduce((n, g) => n + g.count, 0)} pieces</span>
    </div>
  );
  /** Columns of the band's own pages, two to a page */
  const bandColumns: (typeof cuts.band)[] = [];
  for (let i = 0; i < cuts.band.length; i += bandColumns[bandColumns.length - 1].length) bandColumns.push(cuts.band.slice(i, i + fit(cuts.band.slice(i), MORE_ROWS - 2)));
  // One column of them shares the order's page, when that has one.
  const withOrder = orderOver && !bandBeside && bandColumns.length === 1;

  const pattern = PATTERNS.find((p) => p.value === run.tileConfig.pattern)?.label ?? run.tileConfig.pattern;
  const alignment = ALIGNMENTS.find((a) => a.value === run.alignment)?.label ?? run.alignment;
  const a = run.anchor;
  const featureName = (id: string) => {
    const pi = run.panels.findIndex((p) => p.features.some((q) => q.id === id));
    const fe = run.panels[pi]?.features.find((q) => q.id === id);
    return fe ? `${isPlanFeature(id) ? (fe.kind === 'window' ? 'window' : 'door') : FEATURE_NAMES[fe.kind].toLowerCase()} on wall ${pi + 1}` : 'a feature';
  };
  const from =
    run.alignment === 'optimize'
      ? 'least-waste position along the walls'
      : !a || a.kind === 'run-centre'
        ? 'the middle of the run'
        : a.kind === 'panel-centre'
          ? `the middle of wall ${run.panels.findIndex((p) => p.id === a.panelId) + 1}`
          : a.kind === 'point'
            ? `a point ${f(a.at.x)} along, ${f(a.at.y)} up`
            : a.kind === 'feature-centre'
              ? `the centre of the ${featureName(a.featureId)}`
              : `the ${a.edge} edge of the ${featureName(a.featureId)}${a.fullTilesFromEdge ? ', full tiles from it' : ''}`;

  const pageStyle: React.CSSProperties = { width: `${paper.w}mm`, height: `${paper.h}mm`, padding: `${PAD}mm`, boxSizing: 'border-box' };
  const bodyH = paper.h - 2 * PAD - 12 - 7;
  const drawW = paper.w - 2 * PAD - SIDE - 5;
  const title = `Set-out sheet — ${run.name}`;

  return (
    <>
      <section className="sheet-page" style={pageStyle} data-testid="wall-run-page">
        <Header title={title} projectName={projectName} page={`${run.name} (walls)`} />
        <div style={{ display: 'flex', gap: '5mm', height: `${bodyH}mm` }}>
          {/* The 3D view sits over the elevation, which gives up that height: the side
              column (order, cut list) is exactly as without it. */}
          <div style={{ width: `${drawW}mm`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2mm' }}>
            {thumb && (
              <img src={thumb} alt={`${run.name} in 3D`} data-testid="wall-3d-thumb" style={{ display: 'block', width: '66mm', height: `${THUMB_H}mm`, objectFit: 'contain', border: '0.2mm solid #e7e5e4' }} />
            )}
            <Elevation run={run} layout={layout} surfaces={surfaces} setOut={setOut} cuts={cuts} bandLetters={bandLetters.letters} boxW={drawW} boxH={thumb ? bodyH - THUMB_H - 2 : bodyH} fmt={f} />
          </div>
          <div ref={sideRef} style={{ width: `${SIDE}mm`, fontSize: '8pt', height: `${bodyH}mm`, overflow: 'hidden' }}>
            <div style={{ ...h3, marginTop: 0 }}>Layout</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                <Row k="Tiled area" v={formatArea(total.roomArea + (layout.band?.total.roomArea ?? 0), system)} />
                <Row k="Walls" v={run.panels.map((p, i) => `${i + 1}: ${wallSizeText(p, f)}`).join(' · ')} />
                <Row k="Tile" v={`${formatWithUnit(run.tileConfig.width, tile)} × ${formatWithUnit(run.tileConfig.height, tile)}`} />
                <Row k="Grout" v={formatWithUnit(run.tileConfig.grout, groutDisplay(system))} />
                {look && <FinishRows f={look} checker={run.tileConfig.pattern === 'checkerboard'} Row={Row} />}
                <Row k="Pattern" v={pattern} />
                <Row k="Alignment" v={alignment} />
                <Row k="Set out from" v={from} />
                <Row k="Edge trim" v={trimText(run, layout, system)} />
              </tbody>
            </table>

            <div style={h3}>{layout.band || layout.benches || layout.caps ? `Ledger, ${[layout.benches ? 'bench' : '', layout.caps ? 'cap' : '', layout.band ? 'band' : ''].filter(Boolean).join(', ')} and plumb lines` : 'Ledger and plumb lines'}</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                <Row
                  k="Ledger"
                  v={
                    setOut.ledger !== undefined ? (
                      <>
                        <b style={mono}>{f(setOut.ledger)}</b> up on every wall
                        {layout.ledger && layout.ledger.bottomCourse > 0 && <> · course below cut to <span style={mono}>{f(layout.ledger.bottomCourse)}</span></>}
                      </>
                    ) : (
                      'none — rows set out by the alignment'
                    )
                  }
                />
                {benchTexts(run, layout, system).map((t) => <Row key={t} k="Bench" v={<span data-testid="sheet-bench">{t}</span>} />)}
                {capTexts(run, layout, system).map((t) => <Row key={t} k="Cap" v={<span data-testid="sheet-cap">{t}</span>} />)}
                {layout.band && <Row k="Band" v={<span data-testid="sheet-band">{bandText(layout, system)}</span>} />}
                {setOut.plumbs.map((p, i) => (
                  <Row
                    key={p.panelId}
                    k={`P${i + 1} · wall ${run.panels.findIndex((q) => q.id === p.panelId) + 1}`}
                    v={
                      <>
                        <span style={mono}>{f(p.fromLeft)}</span> from the left · <span style={mono}>{f(p.fromRight)}</span> from the right
                        {!p.onJoint && ' (through the set-out point)'}
                      </>
                    }
                  />
                ))}
              </tbody>
            </table>

            {orderOver ? <p style={{ fontSize: '7pt', color: '#78716c', margin: '1mm 0 0' }}>The order is on the next page.</p> : orderRows}

            {!holesOver && holes}

            <div style={h3}>
              Cut list <span style={{ fontWeight: 400, color: '#78716c' }}>· {cuts.pieces.length} pieces, to {system === 'metric' ? '1 mm' : '1/16 in'}</span>
            </div>
            {cuts.groups.length === 0 ? <p style={{ color: '#78716c' }}>No cuts — every tile is full.</p> : first.length > 0 && <CutTable groups={first} system={system} />}
            {(rest.length > 0 || holesOver) && <p style={{ fontSize: '7pt', color: '#78716c', margin: '1mm 0 0' }}>{holesOver ? 'Drilled holes and the cut list are on the next pages.' : `Continued on the next page (${rest.length} more sizes).`}</p>}
            {cuts.band.length > 0 &&
              (bandBeside ? (
                <div data-testid="sheet-band-cuts">
                  {bandHead}
                  <CutTable groups={cuts.band} system={system} />
                </div>
              ) : (
                <p style={{ fontSize: '7pt', color: '#78716c', margin: '1mm 0 0' }}>Band cuts: on {withOrder ? 'the next' : 'their own'} page.</p>
              ))}
          </div>
        </div>
        <div style={{ fontSize: '6.8pt', color: '#78716c', marginTop: '2mm', display: 'flex', justifyContent: 'space-between' }}>
          <span>Walls drawn unfolded, as you face them; dashed lines are corners. Every figure is from the layout engine.{bandLetters.left.length > 0 && ' Band: letters that would overlap are left out; Job mode shows every piece.'}</span>
          <span>Wall widths as measured — the tile on the butting wall at an inside corner is inside the grout tolerance.</span>
        </div>
      </section>

      {orderOver && (
        <section className="sheet-page" style={pageStyle} data-testid="sheet-order-page">
          <Header title={`${title} — order${withOrder ? ' and band cuts' : ''}`} projectName={projectName} page={`${run.name} (walls)`} />
          <div style={{ display: 'flex', gap: '8mm' }}>
            <div style={{ flex: 1 }}>{orderRows}</div>
            <div style={{ flex: 1 }} data-testid={withOrder ? 'sheet-band-cuts' : undefined}>
              {withOrder && (
                <>
                  {bandHead}
                  <CutTable groups={cuts.band} system={system} />
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {more.map((chunk, i) => (
        <section key={i} className="sheet-page" style={pageStyle}>
          <Header title={`${title} — cut list (continued)`} projectName={projectName} page={`${run.name} (walls)`} />
          <div style={{ display: 'flex', gap: '8mm' }}>
            <div style={{ flex: 1 }}>
              {holesOver && i === 0 && <div style={{ fontSize: '8pt', marginBottom: '3mm' }}>{holes}</div>}
              {chunk.left.length > 0 && <CutTable groups={chunk.left} system={system} />}
            </div>
            <div style={{ flex: 1 }}>{chunk.right.length > 0 && <CutTable groups={chunk.right} system={system} />}</div>
          </div>
        </section>
      ))}

      {!bandBeside && !withOrder &&
        bandColumns.map((_, i) =>
          i % 2 ? null : (
            <section key={`b${i}`} className="sheet-page" style={pageStyle} data-testid="sheet-band-cuts">
              <Header title={`${title} — band cuts`} projectName={projectName} page={`${run.name} (walls)`} />
              {bandHead}
              <div style={{ display: 'flex', gap: '8mm' }}>
                {[bandColumns[i], bandColumns[i + 1]].map((c, j) => (
                  <div key={j} style={{ flex: 1 }}>{c && <CutTable groups={c} system={system} />}</div>
                ))}
              </div>
            </section>
          )
        )}

      {layout.interiors?.map((n, i) => (
        <NichePage key={n.featureId} run={run} niche={n} cuts={cuts.niches[i]} look={look} system={system} paper={paper} projectName={projectName} />
      ))}
      {layout.benches?.map((b) => (
        <BenchPage key={b.panelId} run={run} bench={b} cuts={cuts.bench.find((x) => x.panelIds.includes(b.panelId))!} look={look} system={system} paper={paper} projectName={projectName} />
      ))}
      {layout.caps?.map((c) => (
        <CapPage key={`cap-${c.panelId}`} run={run} cap={c} cuts={cuts.caps!.find((x) => x.panelIds.includes(c.panelId))!} look={look} system={system} paper={paper} projectName={projectName} />
      ))}
    </>
  );
}

/** 032 — a niche's back in its opening, and its shelves' front edges, as you face it. */
function NicheFront({ n, at, look: runLook, hair }: { n: NicheLayout; at: { x: number; y: number }; look: ResolvedFinish | null; hair: number }) {
  const look = useNicheLook(n, runLook);
  return (
    <g data-testid="sheet-niche-back">
      <rect x={at.x + n.box.x} y={at.y + n.box.y} width={n.box.width} height={n.box.height} fill={look ? look.grout : '#fafaf9'} />
      {n.faces
        .filter((x) => x.kind === 'back' || x.kind === 'shelf-front')
        .flatMap((x) =>
          x.result.tiles.flatMap((t) =>
            (t.pieces?.length ? t.pieces : [t.clipped]).map((poly, j) => (
              <polygon
                key={`${x.id}:${t.id}:${j}`}
                points={pts(poly, at.x + x.at.x, at.y + x.at.y)}
                fill={look ? sheetTileFill(look, t.variant) : t.variant === 1 ? '#d6d3d1' : '#e7e5e4'}
                stroke={look ? look.grout : '#a8a29e'}
                strokeWidth={hair * (n.ownTile ? 1 : 2)}
              />
            ))
          )
        )}
    </g>
  );
}

/** 039 — a bench's front where it stands; hatched where its end hides the next wall. Its cuts are on its own page. */
function BenchFront({ b, surfaces, look: runLook, hatch, hair, fs, fmt }: { b: BenchLayout; surfaces: ReturnType<typeof runSurfaces>; look: ResolvedFinish | null; hatch: string; hair: number; fs: number; fmt: (mm: number) => string }) {
  const look = useNicheLook(b, runLook);
  const s = surfaces.panels.find((p) => p.panelId === b.panelId)!;
  const [x, y] = [s.origin.x + b.box.x, s.origin.y + b.box.y];
  const front = b.faces.find((f) => f.id === 'front')!;
  return (
    <g data-testid="sheet-bench-front">
      <rect x={x} y={y} width={b.box.width} height={b.box.height} fill={look ? look.grout : '#fafaf9'} />
      {front.result.tiles.flatMap((t) =>
        (t.pieces?.length ? t.pieces : [t.clipped]).map((poly, j) => (
          <polygon key={`${t.id}:${j}`} points={pts(poly, x, y + (b.slab ?? 0))} fill={look ? sheetTileFill(look, t.variant) : t.variant === 1 ? '#d6d3d1' : '#e7e5e4'} stroke={look ? look.grout : '#a8a29e'} strokeWidth={hair * 2} />
        ))
      )}
      {b.slab !== undefined && <rect x={x} y={y} width={b.box.width} height={b.slab} fill="#d6d3d1" stroke="#57534e" strokeWidth={hair * 2} />}
      {surfaces.panels.flatMap((p) =>
        (p.covered ?? [])
          .filter((r) => r.bench === b.panelId && p.panelId !== b.panelId)
          .map((r) => p.top ? <polygon key={p.panelId} points={pts(clipPolygon(rectToPolygon(r.x, r.y, r.width, r.height), panelOutline(p)), p.origin.x, p.origin.y)} fill={hatch} stroke="#0f766e" strokeWidth={hair * 3} strokeDasharray={`${fs * 0.5} ${fs * 0.3}`} /> : <rect key={p.panelId} x={p.origin.x + r.x} y={p.origin.y + r.y} width={r.width} height={r.height} fill={hatch} stroke="#0f766e" strokeWidth={hair * 3} strokeDasharray={`${fs * 0.5} ${fs * 0.3}`} />)
      )}
      <rect x={x} y={y} width={b.box.width} height={b.box.height} fill="none" stroke="#0f766e" strokeWidth={hair * 6} />
      <text x={x + b.box.width / 2} y={y + b.box.height / 2} fontSize={fs * 0.9} textAnchor="middle" dominantBaseline="central" fill="#115e59" fontWeight={700} stroke="#fff" strokeWidth={fs * 0.3} paintOrder="stroke">
        Bench · ↑ {fmt(b.box.height)}
      </text>
    </g>
  );
}

/** The drawing's text size, mm on the wall */
const letterSize = (s: ReturnType<typeof runSurfaces>) => Math.max(s.width, s.height) / 55;

/** 038 — the letters of the band's cuts, clear of the walls' (034's rule), and whether any had no room. */
function bandLettersOf(layout: RunLayout, cuts: ReturnType<typeof buildRunCutList>, s: ReturnType<typeof runSurfaces>): ReturnType<typeof sheetLetters> {
  const b = layout.band;
  if (!b) return { letters: [], left: [] };
  const origin = new Map(s.panels.map((p) => [p.panelId, p.origin]));
  const placed = (groups: typeof cuts.groups) =>
    groups.map((g) => ({ ...g, pieces: g.pieces.map((p) => ({ ...p, labelAt: { x: p.labelAt.x + origin.get(p.panelId)!.x, y: p.labelAt.y + origin.get(p.panelId)!.y } })) }));
  const bottom = s.height - b.bottom;
  const outline = { vertices: [{ x: 0, y: bottom - b.height }, { x: s.width, y: bottom - b.height }, { x: s.width, y: bottom }, { x: 0, y: bottom }] };
  const fs = letterSize(s);
  const all = sheetLetters(placed(cuts.groups), [{ id: 'band', name: 'Band', groups: placed(cuts.band) }], [{ id: 'band', outline: [outline] }], fs * 0.45, fs * 1.1);
  return { ...all, letters: all.letters.filter((l) => l.key.startsWith('band:')) };
}

/** 038 — the band on the walls, in its own colour; an opening it meets stays clear. */
function BandFront({ b, look: runLook, surfaces, holes, hair }: { b: BandLayout; look: ResolvedFinish | null; surfaces: ReturnType<typeof runSurfaces>; holes: Set<number>; hair: number }) {
  const own = useSheetFinish(b.tileConfig, 'wall');
  const look = runLook && own;
  return (
    <g data-testid="sheet-band-front">
      {b.panels.map((p) => {
        const s = surfaces.panels.find((q) => q.panelId === p.panelId)!;
        const o = s.origin;
        return (
          <g key={p.panelId}>
            {look && <polygon points={pts(bandOutline(s, p), o.x, o.y)} fill={look.grout} />}
            {look && bandOpenings(s, p).map((r, i) => <rect key={`o${i}`} x={o.x + r.x} y={o.y + r.y} width={r.width} height={r.height} fill={runLook!.grout} />)}
            {p.result.tiles.flatMap((t) =>
              (t.pieces?.length ? t.pieces : [t.clipped]).map((poly, j) => (
                <polygon
                  key={`${t.id}:${j}`}
                  points={pts(poly, o.x, o.y)}
                  fill={look ? sheetTileFill(look, t.variant) : holes.has(t.id) ? '#dbeafe' : t.isFull ? (t.variant === 1 ? '#94a3b8' : '#cbd5e1') : t.variant === 1 ? '#d6a26f' : '#fde7c8'}
                  stroke={look ? look.grout : '#475569'}
                  strokeWidth={hair * 3}
                />
              ))
            )}
          </g>
        );
      })}
    </g>
  );
}

function Elevation({
  run,
  layout,
  surfaces,
  setOut,
  cuts,
  bandLetters,
  boxW,
  boxH,
  fmt,
}: {
  run: WallRun;
  layout: RunLayout;
  surfaces: ReturnType<typeof runSurfaces>;
  setOut: ReturnType<typeof runSetOut>;
  cuts: ReturnType<typeof buildRunCutList>;
  bandLetters: ReturnType<typeof sheetLetters>['letters'];
  boxW: number;
  boxH: number;
  fmt: (mm: number) => string;
}) {
  const W = surfaces.width;
  const H = surfaces.height;
  // Room round the drawing for the wall dimensions above and the plumb labels below.
  const m = Math.max(W, H) * 0.08;
  // The band's height is written at the right, so there is more room there with one.
  const vbW = W + 2 * m + (layout.band ? m * 0.5 : 0);
  const vbH = H + 2 * m;
  const k = Math.min(boxW / vbW, boxH / vbH);
  const fs = letterSize(surfaces);
  const hair = fs / 12;
  const origin = new Map(surfaces.panels.map((p) => [p.panelId, p.origin]));
  const inside = new Set((layout.interiors ?? []).map((n) => n.featureId));
  const holeTiles = new Set(layout.holes.filter((h) => !h.band).map((h) => `${h.panelId}:${h.tileId}`));
  // 019 R4 — the finish look, as on a floor's page.
  const look = useSheetFinish(run.tileConfig, 'wall');
  const band = layout.band;
  const sloped = surfaces.panels.some((p) => p.top);
  const capOf = (id: string) => {
    const c = layout.caps?.find((x) => x.panelId === id);
    return c ? ` · cap ${fmt(c.depth)} deep` : '';
  };
  return (
    <svg viewBox={`${-m} ${-m} ${vbW} ${vbH}`} width={`${vbW * k}mm`} height={`${vbH * k}mm`} style={{ display: 'block', margin: '0 auto' }} aria-label={`${run.name} elevation`}>
      <defs>
        <pattern id={`whatch-${run.id}`} width={fs} height={fs} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={fs} stroke="#a8a29e" strokeWidth={hair * 2} />
        </pattern>
      </defs>
      {surfaces.panels.map((p) => (
        <polygon key={`bg${p.panelId}`} points={pts(panelOutline(p), p.origin.x, p.origin.y)} fill={look ? look.grout : '#fafaf9'} />
      ))}
      {layout.panels.flatMap((lp) => {
        const o = origin.get(lp.panelId)!;
        return lp.result.tiles.flatMap((t) =>
          (t.pieces?.length ? t.pieces : [t.clipped]).map((poly, j) => (
            <polygon
              key={`${lp.panelId}:${t.id}:${j}`}
              points={pts(poly, o.x, o.y)}
              fill={look ? sheetTileFill(look, t.variant) : t.variant === 1 ? (t.isFull ? '#a8a29e' : '#d6a26f') : t.isFull ? (holeTiles.has(`${lp.panelId}:${t.id}`) ? '#dbeafe' : '#f5f5f4') : '#fde7c8'}
              stroke={look ? look.grout : '#a8a29e'}
              strokeWidth={hair * 2}
            />
          ))
        );
      })}
      {band && <BandFront b={band} look={look} surfaces={surfaces} holes={new Set(layout.holes.filter((h) => h.band).map((h) => h.tileId))} hair={hair} />}
      {layout.interiors?.map((n) => <NicheFront key={n.featureId} n={n} at={origin.get(n.panelId)!} look={look} hair={hair} />)}
      {/* 043 — a half wall's cap is seen edge on */}
      {layout.caps?.map((c) => {
        const s = surfaces.panels.find((q) => q.panelId === c.panelId)!;
        return <line key={`cap-${c.panelId}`} data-testid="sheet-cap-edge" x1={s.x0 + c.x} x2={s.x0 + Math.min(s.width, c.x + c.width)} y1={s.origin.y - hair * 3} y2={s.origin.y - hair * 3} stroke="#0f766e" strokeWidth={hair * 7} />;
      })}
      {layout.benches?.map((b) => <BenchFront key={b.panelId} b={b} surfaces={surfaces} look={look} hatch={`url(#whatch-${run.id})`} hair={hair} fs={fs} fmt={fmt} />)}
      {/* Features: hatched where there is no tile; drilled ones outlined only */}
      {surfaces.panels.flatMap((p) =>
        p.features.map((fe) => (
          <polygon
            key={`f${fe.id}`}
            points={pts(fe.polygon, p.origin.x, p.origin.y)}
            fill={p.drilled.includes(fe.id) || inside.has(fe.id) ? 'none' : `url(#whatch-${run.id})`}
            stroke={p.drilled.includes(fe.id) ? '#1d4ed8' : '#57534e'}
            strokeWidth={hair * 4}
          />
        ))
      )}
      {surfaces.panels.map((p) => (
        <polygon key={`o${p.panelId}`} points={pts(panelOutline(p), p.origin.x, p.origin.y)} fill="none" stroke="#1c1917" strokeWidth={hair * 6} />
      ))}
      {/* Corners */}
      {surfaces.panels.slice(1).map((p) => (
        <line key={`c${p.panelId}`} x1={p.x0} y1={-m * 0.3} x2={p.x0} y2={H + m * 0.3} stroke="#57534e" strokeWidth={hair * 3} strokeDasharray={`${fs * 0.6} ${fs * 0.4}`} />
      ))}
      {/* Cut letters and hole labels */}
      {cuts.groups.flatMap((g) =>
        g.pieces.map((pc) => {
          const o = origin.get(pc.panelId)!;
          const size = Math.max(fs * 0.45, Math.min(pc.labelSize * 0.7, fs * 1.1));
          return (
            <text key={`${pc.panelId}:${pc.tileId}:${pc.piece}`} x={pc.labelAt.x + o.x} y={pc.labelAt.y + o.y} fontSize={size} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill="#7c2d12" {...(look ? { stroke: '#fff', strokeWidth: size * 0.25, paintOrder: 'stroke' as const } : {})}>
              {g.label}
            </text>
          );
        })
      )}
      {cuts.holes.map((h) => {
        const s = surfaces.panels.find((p) => p.panelId === h.panelId)!;
        const fe = s.features.find((q) => q.id === h.featureId)!;
        const b = fe.polygon.vertices;
        const cx = b.reduce((t, v) => t + v.x, 0) / b.length + s.origin.x;
        const cy = b.reduce((t, v) => t + v.y, 0) / b.length + s.origin.y;
        return (
          <text key={h.label} x={cx} y={cy - fs * 1.2} fontSize={fs * 0.9} fontWeight={700} textAnchor="middle" fill="#1d4ed8" {...(look ? { stroke: '#fff', strokeWidth: fs * 0.22, paintOrder: 'stroke' as const } : {})}>
            {h.label}
          </text>
        );
      })}
      {bandLetters.map((l) => (
        <g key={l.key}>
          {l.from && <line x1={l.from.x} y1={l.from.y} x2={l.at.x} y2={l.at.y} stroke="#7c2d12" strokeWidth={hair * 1.5} />}
          <text x={l.at.x} y={l.at.y} fontSize={l.size} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill="#7c2d12" stroke="#fff" strokeWidth={look || l.from ? l.size * 0.25 : 0} paintOrder="stroke">
            {l.label}
          </text>
        </g>
      ))}
      {/* 038 — the band's bottom edge, at the right: the ledger's height is at the left */}
      {band && (
        <g>
          <line x1={W} y1={H - band.bottom} x2={W + fs * 0.6} y2={H - band.bottom} stroke="#1c1917" strokeWidth={hair * 3} />
          <text x={W + fs * 0.8} y={H - band.bottom} fontSize={fs * 0.85} dominantBaseline="middle" fill="#1c1917" fontWeight={700} data-testid="sheet-band-height">
            {fmt(band.bottom)}
          </text>
        </g>
      )}
      {/* Ledger */}
      {setOut.ledger !== undefined && (
        <g>
          {surfaces.panels.map((p) => {
            const on = spanAbove(p, setOut.ledger!);
            return on && <line key={`l${p.panelId}`} x1={p.x0 + on.x0} y1={H - setOut.ledger!} x2={p.x0 + on.x1} y2={H - setOut.ledger!} stroke="#16a34a" strokeWidth={hair * 4} strokeDasharray={`${fs} ${fs * 0.4}`} />;
          })}
          <text x={-fs * 0.4} y={H - setOut.ledger} fontSize={fs * 0.85} textAnchor="end" dominantBaseline="middle" fill="#15803d" fontWeight={700}>
            {fmt(setOut.ledger)}
          </text>
        </g>
      )}
      {/* Plumb lines */}
      {/* Plumb lines, tagged P1… under the wall; their distances are in the side table */}
      {setOut.plumbs.map((pl, i) => {
        const s = surfaces.panels.find((p) => p.panelId === pl.panelId)!;
        const top = H - heightAt(s, pl.x - s.x0);
        return (
          <g key={`p${pl.panelId}`}>
            {look && <line x1={pl.x} y1={top} x2={pl.x} y2={H} stroke="#fff" strokeWidth={hair * 8} />}
            <line x1={pl.x} y1={top} x2={pl.x} y2={H} stroke="#dc2626" strokeWidth={hair * 3} strokeDasharray={`${fs * 0.8} ${fs * 0.4}`} />
            <circle cx={pl.x} cy={H + fs * 1.2} r={fs * 0.75} fill="#dc2626" />
            <text x={pl.x} y={H + fs * 1.2} fontSize={fs * 0.8} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill="#fff">
              P{i + 1}
            </text>
          </g>
        );
      })}
      {/* Wall widths above, heights at the left */}
      {surfaces.panels.map((p, i) => (
        <g key={`d${p.panelId}`}>
          <text x={p.x0 + p.width / 2} y={p.origin.y - fs * (sloped ? 1.7 : 0.6)} fontSize={fs} textAnchor="middle" fill="#44403c">
            Wall {i + 1} · {fmt(p.width)}{p.top?.kind === 'peak' && ` · peak ${fmt(p.height)}`}{capOf(p.panelId)}
          </text>
          {/* 043 — with a slope in the run, each wall's end heights stand over its own corners, clear of the top */}
          {sloped && (p.top ? (['left', 'right'] as const) : (['left'] as const)).map((side) => {
            const h = endHeights(p)[side];
            const long = Math.min(p.width, fs * 0.5 * (fmt(h).length + 3));
            return <text key={side} x={side === 'left' ? p.x0 + fs * 0.2 : p.x0 + p.width - fs * 0.2} y={H - (side === 'left' ? highestOver(p, 0, long) : highestOver(p, p.width - long, p.width)) - fs * 0.4} fontSize={fs * 0.8} textAnchor={side === 'left' ? 'start' : 'end'} fill="#44403c">↕ {fmt(h)}</text>;
          })}
          {!sloped && (i === 0 || p.height !== surfaces.panels[i - 1].height) && (
            <text x={p.x0 + fs * 0.3} y={p.origin.y + fs * 1.1} fontSize={fs * 0.8} fill="#78716c">
              ↕ {fmt(p.height)}
            </text>
          )}
        </g>
      ))}
      {/* Feature names */}
      {surfaces.panels.flatMap((p) =>
        p.features
          .filter((fe) => !p.drilled.includes(fe.id))
          .map((fe) => {
            const b = fe.polygon.vertices;
            const xs = b.map((v) => v.x);
            const ys = b.map((v) => v.y);
            const src = run.panels[p.index].features.find((q) => q.id === fe.id);
            const name = !src ? '' : isPlanFeature(fe.id) ? (src.kind === 'window' ? 'Window' : 'Door') : FEATURE_NAMES[src.kind];
            return (
              <text
                key={`n${fe.id}`}
                x={(Math.min(...xs) + Math.max(...xs)) / 2 + p.origin.x}
                y={(Math.min(...ys) + Math.max(...ys)) / 2 + p.origin.y}
                fontSize={fs * 0.8}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#44403c"
                stroke="#fff"
                strokeWidth={fs * 0.25}
                paintOrder="stroke"
              >
                {name}
              </text>
            );
          })
      )}
    </svg>
  );
}
