import React from 'react';
import { curbBehindBenches, curbLine, type CurbTile } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { newCurbTile } from '../../store/shower';
import { formatWithUnit, tileDisplay } from '../../utils/measurements';
import { curbText } from '../../utils/shower';
import { tileSize } from '../Proposal/format';
import Unfolded, { curbNet } from '../Unfolded';
import { smallMosaic } from './BenchControls';
import DimensionField from './DimensionField';
import InfoTip from './InfoTip';
import { NICHE_PATTERNS, OwnTile } from './NicheInside';
import { wallDisplay } from './WallRunPanel';

/** 039 — tile on the shower's curb: off until it is asked for, and it says so. */
export default function CurbControls() {
  const room = useTileFlowStore((s) => s.room);
  const system = useTileFlowStore((s) => s.system);
  const field = useTileFlowStore((s) => s.tileConfig);
  const laid = useTileFlowStore((s) => s.layout?.curb);
  const set = useTileFlowStore((s) => s.setCurbTile);
  const runs = useTileFlowStore((s) => s.wallRuns);
  // In a plan: the doorway in the curb's wall, as wide as the plan has it.
  const door = useTileFlowStore((s) => {
    const wall = s.plan?.rooms.find((r) => r.id === s.activeRoomId)?.shower?.curb?.wall;
    const doors = wall ? s.plan!.openings.filter((o) => o.wallId === wall.id && o.kind !== 'window') : [];
    return doors.length === 1 ? doors[0].roughWidth : undefined;
  });
  // Linked benches on this floor, in the plan's space.
  const benches = useTileFlowStore((s) => (s.plan && s.activeRoomId ? s.derived?.rooms.get(s.activeRoomId)?.benches : undefined));
  const origin = useTileFlowStore((s) => (s.activeRoomId ? s.roomOrigins[s.activeRoomId] : undefined));
  const curb = room.shower?.curb;
  const line = curb && curbLine(room, curb.wall);
  if (!curb || !line) return null;
  const c: CurbTile = room.curbTile ?? { ...newCurbTile(system), on: false };
  const small = tileDisplay(system);
  const long = wallDisplay(system);
  const f = (mm: number) => formatWithUnit(mm, small);
  const seg = (active: boolean) => `seg flex-1 px-1.5 py-1 text-[11px] coarse:min-h-12 ${active ? 'seg-active' : 'seg-idle'}`;
  const link = 'text-[11px] font-medium text-accent hover:underline coarse:min-h-12';
  const field48 = 'coarse:[&_input]:min-h-12';
  const length = Math.min(c.length ?? line.length, line.length);
  const o = origin ?? { x: 0, y: 0 };
  const hidden = laid && benches ? curbBehindBenches({ ...laid, at: { ...laid.at, a: { x: laid.at.a.x + o.x, y: laid.at.a.y + o.y } } }, benches) : 0;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;

  return (
    <div className="space-y-1.5" data-testid="curb-tile">
      <label className="flex items-center gap-2 text-[11px] font-medium text-ink-secondary coarse:min-h-12">
        <input type="checkbox" checked={c.on} onChange={(e) => set({ on: e.target.checked })} className="h-4 w-4 coarse:h-7 coarse:w-7" data-testid="curb-tile-on" />
        Tile the curb
        <InfoTip text="Its top, inside and outside faces. Slope the top into the shower, about 1/8 in from outside to inside on a 5 in curb (3 mm on 125 mm; ANSI A108.01, 3.8.2). The slope is not in these sizes." />
      </label>
      {!c.on ? (
        <p className="text-[11px] leading-snug text-ink-muted" data-testid="curb-tile-off">
          The curb’s tile is not laid out, counted or ordered.
        </p>
      ) : (
        <>
          <div className="flex gap-1.5">
            <DimensionField label="Wide" mm={c.width} unit={small.unit} imperialFormat={small.imperialFormat} minMM={1} onChangeMM={(width) => set({ width })} title="The curb’s finished thickness: how wide its top is" className={`flex-1 ${field48}`} keypadLabel="Curb width" />
            <DimensionField label="Long" mm={length} unit={long.unit} imperialFormat={long.imperialFormat} minMM={1} onChangeMM={(mm) => set({ length: mm >= line.length - 0.5 ? undefined : mm })} title="As long as its wall, or less" className={`flex-1 ${field48}`} keypadLabel="Curb length" />
          </div>
          {(!near(length, line.length) || (door !== undefined && !near(length, Math.min(door, line.length)))) && (
            <div className="flex flex-wrap gap-x-3">
              {!near(length, line.length) && (
                <button className={link} onClick={() => set({ length: undefined })}>
                  The whole wall
                </button>
              )}
              {door !== undefined && !near(length, Math.min(door, line.length)) && (
                <button className={link} onClick={() => set({ length: door })} data-testid="curb-door">
                  As wide as the doorway ({formatWithUnit(door, long)})
                </button>
              )}
            </div>
          )}
          <div className="flex gap-1" role="group" aria-label="Tile on the curb">
            <button aria-pressed={!c.tile} onClick={() => c.tile && set({ tile: undefined })} className={seg(!c.tile)}>
              Floor tile
            </button>
            <button aria-pressed={Boolean(c.tile)} onClick={() => !c.tile && set({ tile: smallMosaic(system) })} className={seg(Boolean(c.tile))} data-testid="curb-own-tile">
              Its own tile
            </button>
          </div>
          {c.tile && <OwnTile what="curb" patterns={NICHE_PATTERNS} tile={c.tile} runTile={field} onChange={(tile) => set({ tile })} />}
          {runs.length > 0 && (
            <select
              aria-label="Use a wall tile on the curb"
              className="input-field w-full py-1 text-[11px] coarse:min-h-12"
              value=""
              data-testid="curb-wall-tile"
              onChange={(e) => {
                const run = runs.find((r) => r.id === e.target.value);
                if (run) set({ tile: { ...run.tileConfig } });
              }}
            >
              <option value="">Copy a wall’s tile…</option>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}: {tileSize(r.tileConfig, system)}
                </option>
              ))}
            </select>
          )}
          {laid && (
            <>
              <Unfolded net={curbNet(laid, undefined, f)} label="The curb’s three faces, folded out flat" />
              <p className="text-[11px] leading-snug text-ink-secondary" data-testid="curb-figures">
                {curbText(laid, system)}
              </p>
              {hidden > 1 && (
                <p className="rounded bg-[#F7F6F3] px-2 py-1 text-[11px] leading-snug text-ink-secondary" data-testid="curb-bench">
                  {hidden >= laid.length - 1 ? 'A bench stands against all of this curb. Its inside face is still counted: put the curb on another wall.' : `A bench stands against ${formatWithUnit(hidden, long)} of the inside face. That part is not seen, but it is still counted.`}
                </p>
              )}
            </>
          )}
          <p className="text-[10px] leading-snug text-ink-muted">Both faces are taken {f(curb.height)} high. It stands outside the pan, so nothing comes off the floor for it.{length < line.length - 0.5 ? ' It is drawn in the middle of its wall.' : ''}</p>
        </>
      )}
    </div>
  );
}
