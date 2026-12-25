import React from 'react';
import { DEFAULT_KERF_MM, type BaseEdge, type BaseGap, type Baseboard, type WallRef } from '@tileflow/geometry';
import { layoutRoom, useTileFlowStore } from '../../store/tileFlowStore';
import { activeBaseboard, baseNotes, defaultBaseboard, SHOWER_BASE, tiledWalls, type AnyBaseboard } from '../../store/baseboard';
import { useBufferOf, SINGLE_ROOM } from '../../store/orderStore';
import { baseNames, baseSourceText, baseSummary, baseCutList, setOutNote } from '../../utils/baseboard';
import { formatWithUnit, roomDisplay, tileDisplay } from '../../utils/measurements';
import { productLines } from '../../utils/order';
import { lengthText, wallName } from '../../utils/shower';
import DimensionField from './DimensionField';
import { ProductRow } from './MixPanel';

/**
 * 041 — a row of tile along the bottom of the room's walls: strips of the
 * floor tile, or a tile of its own. The single room's, or the active room's in
 * a plan. Every figure is the engine's (`layoutBaseboard`).
 */

const IN = 25.4;
const HEIGHTS = { imperial: [3, 4, 6].map((n) => ({ label: `${n} in`, mm: n * IN })), metric: [75, 100, 150].map((n) => ({ label: `${n / 10} cm`, mm: n })) };
const OWN_TILES = {
  imperial: [[12, 3], [12, 4], [24, 4], [24, 6]].map(([w, h]) => ({ label: `${h}×${w}`, w: w * IN, h: h * IN })),
  metric: [[300, 75], [300, 100], [600, 95], [600, 150]].map(([w, h]) => ({ label: `${h / 10}×${w / 10}`, w, h })),
};
const btn = (on: boolean) => `seg px-2 py-1.5 text-[11px] coarse:min-h-12 coarse:min-w-12 coarse:px-3 ${on ? 'seg-active' : 'seg-idle'}`;
/** A length field a finger can hit: the input itself, as only it takes the tap */
const touch = 'coarse:min-h-12 coarse:[&_input]:min-h-12';
const amber = 'rounded-lg border border-amber-500/50 bg-amber-50 p-2 text-[11px] leading-snug text-amber-800';
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

type Wall = number | WallRef;
type Spec = Baseboard<Wall>;
const wallOf = (e: BaseEdge): Wall => e.ref ?? e.wall;
/** Does this saved wall mean that edge? */
const means = (w: Wall, e: BaseEdge) => (typeof w === 'number' ? w === e.wall : e.ref?.id === w.id && Math.hypot(e.ref.near.x - w.near.x, e.ref.near.y - w.near.y) < 1);

export default function BaseboardPanel() {
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const activeRoomId = useTileFlowStore((s) => s.activeRoomId);
  const room = useTileFlowStore((s) => s.room);
  const spec = useTileFlowStore(activeBaseboard) as Spec | null;
  const setBaseboard = useTileFlowStore((s) => s.setBaseboard);
  const notice = useTileFlowStore((s) => s.baseNotice);
  const layout = useTileFlowStore((s) => s.layout);
  const tile = useTileFlowStore((s) => s.tileConfig);
  const system = useTileFlowStore((s) => s.system);
  const wallRuns = useTileFlowStore((s) => s.wallRuns);
  const bufferOf = useBufferOf();
  const d = activeRoomId ? derived?.rooms.get(activeRoomId) : undefined;
  const names = React.useMemo(() => (plan ? baseNames(plan, d) : !room.shape), [plan, d, room.shape]);
  // Where it runs, as asked for: the walls to tick, before the layout is back.
  const edges = React.useMemo(() => {
    if (!spec?.on) return [];
    const base = plan ? d?.base : layoutRoom({ room, mix: null, baseboard: spec as Baseboard, plan: null }).base;
    return [...(base?.rings[0]?.edges ?? [])].sort((a, b) => (plan ? wallName(a.wall, names).localeCompare(wallName(b.wall, names), 'en', { numeric: true }) : 0) || a.wall - b.wall);
  }, [plan, d, room, spec, names]);

  const on = Boolean(spec?.on);
  const save = (next: Spec) => {
    if (!next.skip?.length) delete next.skip;
    if (!next.openings?.length) delete next.openings;
    setBaseboard(next as AnyBaseboard);
  };
  const patch = (p: Partial<Spec>) => spec && save({ ...spec, ...p });

  const toggle = () => {
    if (spec) return patch({ on: !spec.on });
    const first = defaultBaseboard(tile, system) as Spec;
    if (!plan || !activeRoomId) return save(first);
    // A wall that is tiled to the floor by a wall run needs none: left out, and shown so.
    save(first);
    const skip = tiledWalls(activeRoomId, useTileFlowStore.getState().derived?.rooms.get(activeRoomId)?.base, wallRuns);
    if (skip.length) save({ ...first, skip });
  };

  const head = (
    <div className="flex items-start justify-between gap-2">
      <div>
        <span className="text-[11px] font-semibold text-ink">Tile baseboard</span>
        <p className="text-[10px] leading-snug text-ink-muted">A row of tile along the bottom of the walls. Counted, cut and ordered with the floor.</p>
      </div>
      {!room.shower && (
        <button className={`shrink-0 ${btn(on)}`} aria-pressed={on} data-testid="base-toggle" onClick={toggle}>
          {on ? '✓ On' : '+ Add'}
        </button>
      )}
    </div>
  );
  const shell = 'space-y-2 border-t border-hairline pt-2.5';
  if (room.shower)
    return (
      <div className={shell} data-testid="baseboard-panel">
        {head}
        <p className="text-[10px] leading-snug text-ink-muted">{SHOWER_BASE}</p>
      </div>
    );
  if (!spec || !on) return <div className={shell} data-testid="baseboard-panel">{head}</div>;

  const base = layout?.base;
  const list = baseCutList(base, system, names);
  const line = layout && base?.result.tiles.length ? productLines(layout, tile, bufferOf('room', plan && activeRoomId ? activeRoomId : SINGLE_ROOM, tile.pattern)).find((l) => l.id === 'base') : undefined;
  const issue = spec.source === 'floor' ? base?.issue : undefined;
  const own = spec.tile ?? (defaultBaseboard(tile, system).tile as { width: number; height: number });
  const notes = plan && activeRoomId ? baseNotes(plan, derived, activeRoomId, wallRuns) : notice ? [notice] : [];
  const openings = spec.openings ?? [];
  const setGap = (i: number, g: Partial<BaseGap<Wall>>) => patch({ openings: openings.map((x, k) => (k === i ? { ...x, ...g } : x)) });
  const td = tileDisplay(system);
  const rd = roomDisplay(system);
  const height = spec.source === 'own' ? own.height : spec.height;

  return (
    <div className={shell} data-testid="baseboard-panel">
      {head}
      {notes.map((t) => <p key={t} role="note" className={amber} data-testid="base-notice">{t}</p>)}

      <div className="flex gap-1.5" role="group" aria-label="Baseboard tile">
        <button className={`flex-1 ${btn(spec.source === 'floor')}`} aria-pressed={spec.source === 'floor'} data-testid="base-from-floor" onClick={() => patch({ source: 'floor' })}>
          Cut from the floor tile
        </button>
        <button className={`flex-1 ${btn(spec.source === 'own')}`} aria-pressed={spec.source === 'own'} data-testid="base-own" onClick={() => patch({ source: 'own', tile: own })}>
          Its own tile
        </button>
      </div>

      {spec.source === 'floor' ? (
        <>
          <div className="flex flex-wrap items-center gap-1">
            {HEIGHTS[system].map((h) => (
              <button key={h.label} className={`font-mono ${btn(Math.abs(spec.height - h.mm) < 0.5)}`} aria-pressed={Math.abs(spec.height - h.mm) < 0.5} onClick={() => patch({ height: h.mm })}>
                {h.label}
              </button>
            ))}
            <DimensionField label="High" mm={spec.height} {...td} onChangeMM={(mm) => patch({ height: Math.min(1000, Math.max(20, mm)) })} minMM={20} className={`min-w-[96px] flex-1 ${touch}`} title="Height of the baseboard" />
          </div>
          <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-ink-muted coarse:min-h-12 coarse:items-center">
            <input type="checkbox" className="mt-0.5 coarse:h-6 coarse:w-6" checked={Boolean(spec.cutEdges)} data-testid="base-cut-edges" onChange={(e) => patch({ cutEdges: e.target.checked || undefined })} />
            <span>Use strips from the middle of the tile too. Their top edge is a saw cut, to be polished or covered by a trim.</span>
          </label>
          {issue && (
            <p role="alert" className={amber} data-testid="base-issue">
              {issue === 'pattern' ? 'This floor’s tiles do not give straight strips. Choose a tile of its own for the baseboard.' : `The floor tile is not big enough for a strip ${formatWithUnit(spec.height, td)} high. Lower it, or choose a tile of its own.`}
            </p>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-1">
            {OWN_TILES[system].map((p) => {
              const same = Math.abs(own.width - p.w) < 0.5 && Math.abs(own.height - p.h) < 0.5;
              return (
                <button key={p.label} className={`font-mono ${btn(same)}`} aria-pressed={same} onClick={() => patch({ tile: { width: p.w, height: p.h } })}>
                  {p.label}
                </button>
              );
            })}
          </div>
          <div className="flex gap-1.5">
            <DimensionField label="Long" mm={own.width} {...td} onChangeMM={(w) => patch({ tile: { ...own, width: Math.min(3000, Math.max(20, w)) } })} minMM={20} className={`flex-1 ${touch}`} title="The baseboard tile's length, along the wall" />
            <DimensionField label="High" mm={own.height} {...td} onChangeMM={(h) => patch({ tile: { ...own, height: Math.min(1000, Math.max(10, h)) } })} minMM={10} className={`flex-1 ${touch}`} title="The baseboard tile's height, up the wall" />
          </div>
          <ProductRow tile={{ ...own, grout: tile.grout, pattern: 'grid' }} label="Its tile" />
        </>
      )}

      <div className="flex items-center gap-1">
        <span className="w-[84px] shrink-0 text-[10px] font-semibold text-ink-muted">Outside corners</span>
        {(['mitre', 'butt'] as const).map((c) => (
          <button key={c} className={`flex-1 ${btn(spec.corner === c)}`} aria-pressed={spec.corner === c} title={c === 'mitre' ? 'Both pieces cut at 45°' : 'One piece covers the end of the other'} onClick={() => patch({ corner: c })}>
            {c === 'mitre' ? 'Mitred' : 'Butted'}
          </button>
        ))}
      </div>

      {list && base && (
        <div className="rounded-lg border border-hairline bg-[#F7F6F3] p-2 text-[11px] leading-snug text-ink" data-testid="base-figures">
          <b>{baseSummary(list, system)}</b>
          {line && <> {line.joined ? <>— <b data-testid="base-extra">{line.order} more</b> to order with the floor’s.</> : <>— order <b data-testid="base-extra">{line.order}</b>, incl. {line.pct} %.</>}</>}
          <span className="block text-ink-muted">
            {capital(baseSourceText(base))}, {formatWithUnit(height, td)} high{base.source === 'floor' && base.perTile > 1 ? `, with a ${system === 'metric' ? `${DEFAULT_KERF_MM} mm` : '1/8 in'} saw cut between` : ''}.
          </span>
        </div>
      )}
      {base && !issue && !base.result.tiles.length && <p className={amber}>No wall has room for a baseboard.</p>}

      <fieldset className="space-y-0.5">
        <legend className="pb-0.5 text-[10px] font-semibold text-ink-muted">Walls with a baseboard</legend>
        {edges.map((e) => {
          const wall = base?.walls.find((w) => w.island === undefined && w.walls.includes(e.wall));
          const length = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
          return (
            <label key={e.wall} className="flex cursor-pointer items-start gap-2 py-0.5 text-[11px] leading-snug text-ink coarse:min-h-12 coarse:items-center" data-testid="base-wall">
              <input
                type="checkbox"
                className="mt-0.5 shrink-0 coarse:h-6 coarse:w-6"
                checked={!e.skip}
                onChange={() => patch({ skip: e.skip ? (spec.skip ?? []).filter((w) => !means(w, e)) : [...(spec.skip ?? []), wallOf(e)] })}
              />
              <span className="min-w-0">
                {capital(wallName(e.wall, names))} <span className="font-mono text-ink-muted">{lengthText(length, system)}</span>
                {!e.skip && wall && <span className="block text-[10px] text-ink-muted">{capital(setOutNote(wall.runs))}</span>}
              </span>
            </label>
          );
        })}
      </fieldset>

      <div className="space-y-1.5">
        <p className="text-[10px] leading-snug text-ink-muted">{plan ? 'Doors and openings in the plan are left out by themselves. Add a gap for anything else, such as a cabinet.' : 'Leave a gap for each door or cabinet.'}</p>
        {openings.map((g, i) => {
          const e = edges.find((x) => means(g.wall, x));
          return (
            <div key={i} className="space-y-1 rounded-lg border border-hairline p-1.5" data-testid="base-gap">
              <div className="flex items-center gap-1.5">
                <select
                  aria-label={`Gap ${i + 1}: wall`}
                  className="min-w-0 flex-1 rounded-lg border border-hairline bg-[#F7F6F3] px-2 py-1.5 text-[12px] text-ink coarse:min-h-12"
                  value={e ? e.wall : ''}
                  onChange={(ev) => {
                    const to = edges.find((x) => x.wall === Number(ev.target.value));
                    if (to) setGap(i, { wall: wallOf(to) });
                  }}
                >
                  {!e && <option value="">Wall gone</option>}
                  {edges.map((x) => <option key={x.wall} value={x.wall}>{capital(wallName(x.wall, names))}</option>)}
                </select>
                <button className={btn(false)} aria-label={`Remove gap ${i + 1}`} onClick={() => patch({ openings: openings.filter((_, k) => k !== i) })}>×</button>
              </div>
              <div className="flex gap-1.5">
                <DimensionField label="Wide" mm={g.width} {...rd} onChangeMM={(mm) => setGap(i, { width: Math.min(100000, Math.max(10, mm)) })} minMM={10} className={`flex-1 ${touch}`} title="Width of the gap" />
                <DimensionField label="From left" mm={g.at ?? null} {...rd} onChangeMM={(mm) => setGap(i, { at: Math.min(100000, Math.max(0, mm)) })} minMM={0} placeholder="middle" className={`flex-1 ${touch}`} title="From the wall's left end, as you face it; in the middle when empty" />
              </div>
            </div>
          );
        })}
        <button
          className={`w-full ${btn(false)}`}
          data-testid="base-add-gap"
          disabled={!edges.length || openings.length >= 100}
          onClick={() => {
            const e = edges.find((x) => !x.skip) ?? edges[0];
            patch({ openings: [...openings, { wall: wallOf(e), width: system === 'imperial' ? 32 * IN : 800 }] });
          }}
        >
          + Door or gap
        </button>
      </div>

      {(room.shape?.holes.length ?? 0) > 0 && (
        <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-ink-muted coarse:min-h-12 coarse:items-center">
          <input type="checkbox" className="mt-0.5 coarse:h-6 coarse:w-6" checked={Boolean(spec.islands)} data-testid="base-islands" onChange={(e) => patch({ islands: e.target.checked || undefined })} />
          <span>Round the cut-outs too, such as a column or an island’s base.</span>
        </label>
      )}
    </div>
  );
}
