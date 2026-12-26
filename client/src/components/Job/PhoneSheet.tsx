import React from 'react';
import { HEAT_DECIDES } from '../../utils/heat';
import { fieldName, jobSections, type JobData } from './useJobData';
import { setOutLength, sideWord } from '../Print/SetOutSheet';
import { PATTERNS } from '../Controls/TilePanel';
import { ALIGNMENTS } from '../Controls/OptimizationPanel';
import { wallDisplay } from '../Controls/WallRunPanel';
import { rowFrom, rowKind, rowSize } from './CutRows';
import { tileSize } from '../Proposal/format';
import { trimOf } from '../../store/stairs';
import { edgeText, offcutText } from '../Stairs/stairOrders';
import { faceText, FACE_NAME, stairCount, stairFeet, stairLength } from '../../utils/stairText';
import { bandText, benchTexts, capTexts } from '../Controls/RunStatsPanel';
import { curbText } from '../../utils/shower';
import { COLOUR_NAMES } from '../../utils/order';
import { formatArea, formatWithUnit, groutDisplay, tileDisplay, type MeasurementSystem } from '../../utils/measurements';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t-2 border-black py-3">
      <h3 className="text-[18px] font-bold">{title}</h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Item({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="py-1.5">
      <div className="text-[13px] font-semibold uppercase tracking-wide text-neutral-700">{k}</div>
      <div className="text-[17px] leading-snug">{children}</div>
    </div>
  );
}

/**
 * 021 R4 — the set-out essentials in one high-contrast column for a phone:
 * settings, start lines, the order, the cut list. The same figures as the
 * printed sheet (its `useSheetRooms` / `runSetOut`); printing is unchanged.
 */
export default function PhoneSheet({ job, system }: { job: JobData; system: MeasurementSystem }) {
  const t = job.tileConfig;
  const td = tileDisplay(system);
  const hexagon = t.pattern === 'hexagon';
  const pattern = PATTERNS.find((p) => p.value === t.pattern)?.label ?? t.pattern;
  const o = job.order;
  const wd = wallDisplay(system);

  const sections = jobSections(job);

  const room = job.floor?.room;
  const run = job.run;
  const stair = job.stair;
  const alignment = room?.alignment ?? run?.run.alignment;
  const herring = room ? room.setOut.lines.every((l) => !l.onJoint) : false;

  return (
    <div className="mx-auto max-w-xl" data-testid="phone-sheet">
      <Section title="Layout">
        <Item k="Tile">
          {hexagon ? `${formatWithUnit(t.width, td)} hexagon, across the flats` : `${formatWithUnit(t.width, td)} × ${formatWithUnit(t.height, td)}`}
        </Item>
        <Item k="Grout">{formatWithUnit(t.grout, groutDisplay(system))}</Item>
        <Item k="Pattern">{pattern}</Item>
        {alignment && <Item k="Alignment">{ALIGNMENTS.find((a) => a.value === alignment)?.label ?? alignment}</Item>}
        {room && (
          <>
            <Item k="Floor area">{formatArea(room.layout.floorArea ?? room.layout.roomArea, system)}</Item>
            {room.layout.curb && <Item k="Curb tile">{curbText(room.layout.curb, system)}</Item>}
            {room.anchorText && <Item k="Set out from">{room.anchorText}</Item>}
            {room.grouped && <Item k="Set out from">the pattern group — grout lines run on through the linked rooms</Item>}
          </>
        )}
        {run && <Item k="Tiled">{formatArea(run.layout.total.roomArea + (run.layout.band?.total.roomArea ?? 0), system)}</Item>}
        {stair && (
          <>
            <Item k="Steps">{stairCount(stair.layout)}{stair.flight.top === 'floor' ? '; the top step is the upper floor' : '; the top step is tiled too'}</Item>
            {stair.layout.faces.map((x) => (
              <Item key={x.id} k={FACE_NAME[x.id]}>{faceText(x, system).replace(/^[^·]+· /, '')}</Item>
            ))}
            <Item k="Set out from">
              {stair.layout.faces[0].on === 'tile' ? 'a tile' : 'a joint'} {stair.flight.shift ? `${stairLength(Math.abs(stair.flight.shift), system)} ${stair.flight.shift < 0 ? 'left' : 'right'} of` : 'on'} the middle of the step; the tile’s own edge at the nose
            </Item>
            <Item k="Tiled">{formatArea((stair.layout.tread?.roomArea ?? 0) + (stair.layout.riser?.roomArea ?? 0), system)}</Item>
            <Item k={edgeText(stair.flight)}>{stairFeet(stair.flight.edge === 'trim' ? trimOf(stair.flight) : stair.layout.fronts.length + stair.layout.openSides, system)}</Item>
          </>
        )}
        {run && benchTexts(run.run, run.layout, system).map((b) => <Item key={b} k="Bench">{b}</Item>)}
        {run && capTexts(run.run, run.layout, system).map((b) => <Item key={b} k="Cap">{b}</Item>)}
      </Section>

      {room && (
        <Section title="Start lines">
          <ul data-testid="sheet-lines">
            {room.setOut.lines.map((l) => (
              <li key={l.id} className="flex gap-3 py-2">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-red-600 text-[17px] font-bold text-white">{l.id}</span>
                <span className="text-[17px] leading-snug">
                  <b className="font-mono">{setOutLength(l.toNeg, system)}</b> from the {sideWord({ x: -l.normal.x, y: -l.normal.y })} wall
                  <br />
                  <b className="font-mono">{setOutLength(l.toPos, system)}</b> from the {sideWord(l.normal)} wall
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[15px] text-neutral-800">
            {herring
              ? `${hexagon ? 'Hexagons have' : 'Herringbone has'} no straight joint: snap A and B through the set-out point and set the ${hexagon ? 'first tile' : 'weave'} out from it.`
              : 'Both lines are grout-joint centres. Snap A, square B to it, and lay out from where they cross.'}{' '}
            Measured to the {job.floor?.isPlan ? 'finish face of the wall' : 'wall'}, square to the line.
          </p>
          {room.handMoved && <p className="mt-1 text-[15px] font-bold text-red-700">Tiles moved by hand on screen are not shown — this is the computed layout.</p>}
        </Section>
      )}

      {run && (
        <Section title={run.layout.band ? 'Ledger, band and plumb lines' : 'Ledger and plumb lines'}>
          <Item k="Ledger">
            {run.setOut.ledger !== undefined ? (
              <>
                <b className="font-mono">{formatWithUnit(run.setOut.ledger, wd)}</b> up on every wall
                {run.layout.ledger && run.layout.ledger.bottomCourse > 0 && (
                  <>
                    {' '}
                    · course below cut to <span className="font-mono">{formatWithUnit(run.layout.ledger.bottomCourse, wd)}</span>
                  </>
                )}
              </>
            ) : (
              'None — courses set by the alignment'
            )}
          </Item>
          {run.layout.band && (
            <Item k="Band">
              <span data-testid="phone-band">{bandText(run.layout, system)}</span>
            </Item>
          )}
          <ul data-testid="sheet-plumbs">
            {run.setOut.plumbs.map((p, i) => (
              <li key={p.panelId} className="py-1.5 text-[17px]">
                <b>
                  P{i + 1} · wall {run.run.panels.findIndex((q) => q.id === p.panelId) + 1}
                </b>
                <br />
                <span className="font-mono">{formatWithUnit(p.fromLeft, wd)}</span> from the left · <span className="font-mono">{formatWithUnit(p.fromRight, wd)}</span> from the right
                {!p.onJoint && ' (through the set-out point)'}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Order">
        {o.sheets?.map((s) => (
          <Item key={s.id} k={s.k}>
            <b className="font-mono text-[22px]" data-testid="phone-sheets">{s.buy}</b> ({s.more})
          </Item>
        ))}
        <Item k={o.sheets ? 'In tiles' : 'Order'}>
          {/* The buffer from its one source, so a choosable buffer (015) cannot leave a stale label here. */}
          <b className="font-mono text-[22px]">{o.order}</b> tiles incl. {o.regions.length ? 'overage' : `${o.bufferPct} %`}
        </Item>
        {/* 034 — placed and ordered both count every product, and each product has the two. */}
        {o.regions.length > 0 && <Item k="Tiles placed">{o.placed.all} in all</Item>}
        {o.regions.length > 0 && (
          <Item k={fieldName(job)}>
            {o.colourOrders.reduce((a, n) => a + n, 0)} tiles, {tileSize(t, system)}, incl. {o.bufferPct} % ({o.placed.field} placed)
          </Item>
        )}
        {o.regions.map((g) => (
          <Item key={g.name} k={g.name}>
            {g.joined ? `${g.order} more of the floor tile, which its strips are cut from (${g.placed} used)` : `${g.order} tiles, ${tileSize(g.tile, system)}, incl. ${g.pct} % (${g.placed} placed)`}
          </Item>
        ))}
        {o.colourOrders.length > 1 && <Item k={o.regions.length && job.scope === 'floor' ? `${fieldName(job)} by piece` : 'By piece'}>{o.colourOrders.map((n, i) => `${o.names[i] ?? COLOUR_NAMES[i] ?? i + 1} ${n}`).join(' · ')}</Item>}
        {o.box && (
          <Item k="Boxes">
            <b className="font-mono">{o.box.boxes}</b> × {o.perBox} = {o.box.tiles} tiles
          </Item>
        )}
      </Section>

      {job.strips && (
        <Section title="Doorway strips">
          <p className="text-[16px] leading-snug" data-testid="phone-strips">{job.strips}. Cut each to its opening.</p>
        </Section>
      )}

      {job.heat && (
        <Section title="Floor heating">
          <div className="text-[16px] leading-snug" data-testid="phone-heat">
            {job.heat.heated && <p>{job.heat.heated}.</p>}
            {job.heat.picks.map((p) => <p key={p} className="font-mono text-[15px]">{p}</p>)}
            {job.heat.load && <p>{job.heat.load}, for the electrician.</p>}
            {job.heat.notes.map((n) => <p key={n}>{n}</p>)}
            <p className="mt-1 text-[14px] text-neutral-700">Never cut a cable or mat. {HEAT_DECIDES}</p>
          </div>
        </Section>
      )}

      {job.base && (
        <Section title="Baseboard, wall by wall">
          <p className="text-[16px]">{job.base.summary}. Left to right as you face each wall.</p>
          <ul data-testid="phone-base">
            {job.base.rows.map((w) => (
              <li key={w.n} className="border-b border-neutral-300 py-2 text-[17px] leading-snug">
                <b className="first-letter:uppercase">{w.name}</b> · <span className="font-mono">{w.run}</span>
                <span className="block text-[14px] text-neutral-700">{w.note}</span>
                {w.parts.map((x, i) => (
                  <span key={i} className="block font-mono text-[15px]">
                    {x.at && `${x.at}: `}
                    {x.text}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Cut list">
        {sections.every((x) => x.rows.length === 0) ? (
          <p className="text-[17px]">No cuts — every tile is full.</p>
        ) : (
          sections.map((x) => (
            <div key={x.id}>
              {x.name && <h4 className="pt-3 text-[16px] font-bold">{x.name}</h4>}
              {x.rows.length === 0 ? (
                <p className="text-[16px]">No cuts.</p>
              ) : (
                <ol data-testid={`sheet-cuts${x.id === 'field' ? '' : `-${x.id}`}`}>
                  {x.rows.map((r) => (
                    <li key={r.id} className="flex items-baseline gap-3 border-b border-neutral-300 py-2" data-letter={r.id}>
                      <b className="w-14 shrink-0 font-mono text-[18px]">{r.kind === 'hole' ? r.id.replace('Hole ', 'H') : r.id}</b>
                      <span className="min-w-0 flex-1">
                        <span className="block font-mono text-[17px] font-bold">{rowSize(r, system)}</span>
                        <span className="block text-[14px] text-neutral-700">
                          {rowKind(r, system)}
                          {rowFrom(r) && ` · ${rowFrom(r)}`}
                          {r.walls && ` · ${r.walls}`}
                        </span>
                      </span>
                      <b className="shrink-0 font-mono text-[18px]">× {r.count}</b>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))
        )}
        <p className="mt-2 text-[14px] text-neutral-700">Sizes along the tile’s width × height, to the nearest {job.precision}. {stair ? offcutText(stair.layout) ?? 'Each cut uses a whole tile.' : `Each ${job.base ? 'floor ' : ''}cut uses a whole tile.`}</p>
      </Section>

      <p className="border-t-2 border-black pt-3 text-[14px] text-neutral-700">
        Every figure is from the layout engine. Check dimensions on site before cutting. To print, use <b>Print</b> on the stats card.
      </p>
    </div>
  );
}
