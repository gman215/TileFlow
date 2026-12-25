import React from 'react';
import type { RunAnchor, RunLayout, WallFeature, WallFeatureKind, WallPanel, WallRun } from '@tileflow/geometry';
import { coursesOf, runSurfaces, runWarnings, isPlanFeature, roomWalls, wallLength } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { selectActiveRun, useResolvedActiveRun } from '../../store/tileTarget';
import { RUN_PRESETS, MAX_PANELS, MAX_RUNS } from '../../store/wallRuns';
import type { FieldDisplay, MeasurementSystem } from '../../utils/measurements';
import { formatWithUnit } from '../../utils/measurements';
import DimensionField from './DimensionField';
import InfoTip from './InfoTip';
import BandControls from './BandControls';
import BenchControls from './BenchControls';
import NicheInside from './NicheInside';

/** Walls are measured in inches (to 1/16″) or millimetres — how installers mark them. */
export function wallDisplay(system: MeasurementSystem): FieldDisplay {
  return system === 'imperial' ? { unit: 'inches', imperialFormat: 'fraction-inches' } : { unit: 'mm', imperialFormat: 'decimal' };
}

export const FEATURE_NAMES: Record<WallFeatureKind, string> = {
  window: 'Window',
  niche: 'Niche',
  valve: 'Valve',
  outlet: 'Outlet / switch',
  'cut-out': 'Cut-out',
};

/**
 * The Walls step (014). On the floor it lists the runs and offers the presets;
 * with a run open it edits that run: panels, features, where it is set out
 * from and the ledger. The Tile and Layout steps below follow the open run.
 */
export default function WallRunPanel() {
  const runs = useTileFlowStore((s) => s.wallRuns);
  const run = useTileFlowStore(selectActiveRun);
  const setActiveRun = useTileFlowStore((s) => s.setActiveRun);
  const addRun = useTileFlowStore((s) => s.addRun);

  return (
    <div className="px-4 py-4 space-y-3" data-testid="walls-step">
      <h3 className="section-header">
        Walls
        <InfoTip text="Showers, tub surrounds and backsplashes: walls laid out as if unfolded flat, with the pattern carrying on round the corners." />
      </h3>

      {runs.length > 0 && (
        <div className="flex flex-wrap gap-1">
          <button onClick={() => setActiveRun(null)} className={`seg px-2.5 py-1 text-[11px] ${!run ? 'seg-active' : 'seg-idle'}`}>
            Floor
          </button>
          {runs.map((r) => (
            <button
              key={r.id}
              onClick={() => setActiveRun(r.id)}
              className={`seg px-2.5 py-1 text-[11px] ${run?.id === r.id ? 'seg-active' : 'seg-idle'}`}
            >
              {r.name}
            </button>
          ))}
        </div>
      )}

      {run ? (
        <RunEditor run={run} />
      ) : (
        <>
        <div className="grid grid-cols-2 gap-1.5">
          {RUN_PRESETS.map((p) => (
            <button
              key={p.id}
              disabled={runs.length >= MAX_RUNS}
              onClick={() => addRun(p.id)}
              className="rounded-md border border-hairline px-2 py-1.5 text-left hover:bg-[#F0EFEB] disabled:opacity-40"
            >
              <span className="block text-[12px] font-medium text-ink">+ {p.name}</span>
              <span className="block text-[10px] text-ink-muted">{p.blurb}</span>
            </button>
          ))}
        </div>
        <FromPlan />
        </>
      )}
    </div>
  );
}

function RunEditor({ run }: { run: WallRun }) {
  const system = useTileFlowStore((s) => s.system);
  const layout = useTileFlowStore((s) => s.runLayouts[run.id]);
  const renameRun = useTileFlowStore((s) => s.renameRun);
  const deleteRun = useTileFlowStore((s) => s.deleteRun);
  const addPanel = useTileFlowStore((s) => s.addPanel);
  const setStartHeight = useTileFlowStore((s) => s.setStartHeight);
  const d = wallDisplay(system);
  const [name, setName] = React.useState(run.name);
  React.useEffect(() => setName(run.name), [run.name]);
  const courses = coursesOf(run.tileConfig);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <input
          aria-label="Run name"
          className="input-field flex-1 py-1 text-[13px]"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => renameRun(run.id, name)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <button onClick={() => deleteRun(run.id)} className="text-[11px] text-ink-muted hover:text-red-600" title="Delete this run">
          Delete
        </button>
      </div>

      {/* Panels, left to right as you face them */}
      <div className="space-y-2">
        {run.panels.map((p, i) => (
          <PanelRow key={p.id} run={run} panel={p} index={i} display={d} />
        ))}
        <button
          onClick={() => addPanel(run.id)}
          disabled={run.panels.length >= MAX_PANELS}
          className="text-[11px] font-medium text-accent hover:underline disabled:opacity-40"
        >
          + Panel
        </button>
      </div>

      {/* Ledger */}
      <div className="space-y-1">
        <div className="flex items-end gap-2">
          <DimensionField
            label="Start height"
            mm={run.startHeight ?? 0}
            unit={d.unit}
            imperialFormat={d.imperialFormat}
            onChangeMM={(mm) => setStartHeight(run.id, mm)}
            title="A level ledger: the first full course sits on it, and only the course below is cut"
            className="flex-1"
          />
          {run.startHeight !== undefined && (
            <button onClick={() => setStartHeight(run.id, null)} className="pb-1.5 text-[11px] text-ink-muted hover:text-ink" title="No ledger">
              ✕
            </button>
          )}
        </div>
        <p className="text-[10px] leading-snug text-ink-muted">
          {'reason' in courses
            ? courses.reason
            : run.startHeight === undefined
              ? 'Not set — rows follow the Layout step. Set one to lay from a level ledger.'
              : 'Every wall in the run shares this ledger.'}
        </p>
      </div>

      <BandControls run={run} layout={layout} display={d} />
      <SetOutPicker />
      <RunNotes layout={layout} display={d} />
    </div>
  );
}

function PanelRow({ run, panel, index, display }: { run: WallRun; panel: WallPanel; index: number; display: FieldDisplay }) {
  const updatePanel = useTileFlowStore((s) => s.updatePanel);
  const removePanel = useTileFlowStore((s) => s.removePanel);
  const movePanel = useTileFlowStore((s) => s.movePanel);
  const addFeature = useTileFlowStore((s) => s.addFeature);
  const last = index === run.panels.length - 1;
  const linked = Boolean(panel.source);

  return (
    <div className="rounded-md border border-hairline p-2 space-y-1.5" data-testid={`panel-${index + 1}`}>
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-ink">
          Wall {index + 1}
          {linked && <span className="ml-1 text-ink-muted">· from plan</span>}
        </span>
        <span className="flex items-center gap-1 text-ink-muted">
          <button disabled={index === 0} onClick={() => movePanel(run.id, panel.id, -1)} className="px-1 hover:text-ink disabled:opacity-30" title="Move left">
            ‹
          </button>
          <button disabled={last} onClick={() => movePanel(run.id, panel.id, 1)} className="px-1 hover:text-ink disabled:opacity-30" title="Move right">
            ›
          </button>
          <button
            disabled={run.panels.length <= 1}
            onClick={() => removePanel(run.id, panel.id)}
            className="px-1 hover:text-red-600 disabled:opacity-30"
            title="Remove this wall"
          >
            ✕
          </button>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <DimensionField
          label="W"
          mm={panel.width}
          unit={display.unit}
          imperialFormat={display.imperialFormat}
          minMM={50}
          onChangeMM={(mm) => !linked && updatePanel(run.id, panel.id, { width: mm })}
          title={linked ? 'Follows the plan wall — change it in the plan' : 'Width of this wall'}
        />
        <DimensionField
          label="H"
          mm={panel.height}
          unit={display.unit}
          imperialFormat={display.imperialFormat}
          minMM={50}
          onChangeMM={(mm) => updatePanel(run.id, panel.id, { height: mm })}
          title="Tiled height, from the floor, tub deck or counter"
        />
      </div>
      {!last && (
        <div className="flex gap-1">
          {(['inside', 'outside'] as const).map((c) => (
            <button
              key={c}
              onClick={() => updatePanel(run.id, panel.id, { corner: c })}
              className={`seg flex-1 py-0.5 text-[10px] ${(panel.corner ?? 'inside') === c ? 'seg-active' : 'seg-idle'}`}
            >
              {c === 'inside' ? 'Inside corner' : 'Outside corner'}
            </button>
          ))}
          <button
            onClick={() => updatePanel(run.id, panel.id, { continuity: panel.continuity === 'restart' ? 'wrap' : 'restart' })}
            title="Wrap: joints carry on round the corner. Restart: the next wall is set out again on its own centre."
            className={`seg flex-1 py-0.5 text-[10px] ${panel.continuity === 'restart' ? 'seg-active' : 'seg-idle'}`}
          >
            {panel.continuity === 'restart' ? 'Restart ↺' : 'Wrap →'}
          </button>
        </div>
      )}
      {panel.features.map((f) => (
        <FeatureRow key={f.id} run={run} feature={f} display={display} />
      ))}
      {linked && <PlanOpenings panelId={panel.id} />}
      <select
        aria-label={`Add a feature to wall ${index + 1}`}
        className="input-field w-full py-0.5 text-[11px]"
        value=""
        onChange={(e) => {
          if (e.target.value) addFeature(run.id, panel.id, e.target.value as WallFeatureKind);
          e.target.value = '';
        }}
      >
        <option value="">+ Window, niche, valve…</option>
        {(Object.keys(FEATURE_NAMES) as WallFeatureKind[]).map((k) => (
          <option key={k} value={k}>
            {FEATURE_NAMES[k]}
          </option>
        ))}
      </select>
      <BenchControls run={run} panel={panel} index={index} display={display} />
    </div>
  );
}

function FeatureRow({ run, feature: f, display }: { run: WallRun; feature: WallFeature; display: FieldDisplay }) {
  const updateFeature = useTileFlowStore((s) => s.updateFeature);
  const deleteFeature = useTileFlowStore((s) => s.deleteFeature);
  const field = (label: string, mm: number, set: (mm: number) => void, title: string) => (
    <DimensionField label={label} mm={mm} unit={display.unit} imperialFormat={display.imperialFormat} onChangeMM={set} title={title} />
  );
  const set = (patch: Partial<WallFeature>) => updateFeature(run.id, f.id, patch);
  return (
    <div className="rounded bg-[#F7F6F3] p-1.5 space-y-1" data-testid={`feature-${f.id}`}>
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-ink-secondary">{FEATURE_NAMES[f.kind]}</span>
        <button onClick={() => deleteFeature(run.id, f.id)} className="px-1 text-ink-muted hover:text-red-600" title="Remove">
          ✕
        </button>
      </div>
      {f.round ? (
        // A valve is placed by its centre, which is how it is roughed in.
        <div className="grid grid-cols-3 gap-1">
          {field('⌀', f.width, (mm) => set({ width: mm, x: f.x + (f.width - mm) / 2, y: f.y + (f.width - mm) / 2 }), 'Trim plate diameter')}
          {field('↔', f.x + f.width / 2, (mm) => set({ x: mm - f.width / 2 }), 'Centre from the wall’s left edge')}
          {field('↑', f.y + f.width / 2, (mm) => set({ y: mm - f.width / 2 }), 'Centre height above the wall bottom')}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1">
          {field('W', f.width, (mm) => set({ width: mm }), 'Width')}
          {field('H', f.height, (mm) => set({ height: mm }), 'Height')}
          {field('↔', f.x, (mm) => set({ x: mm }), 'Left edge from the wall’s left edge')}
          {field('↑', f.y, (mm) => set({ y: mm }), 'Bottom above the wall bottom')}
        </div>
      )}
      {f.kind === 'niche' && !f.round && <NicheInside run={run} feature={f} display={display} />}
    </div>
  );
}

/** Where a fixed layout is set out from (AC-4.3): the run, a wall, a feature's centre or edge. */
function SetOutPicker() {
  const setRunAnchor = useTileFlowStore((s) => s.setRunAnchor);
  // Plan openings can be set out from too (a window's edge), so the resolved run.
  const run = useResolvedActiveRun()!.run;
  const features = run.panels.flatMap((p, i) => p.features.map((f) => ({ f, wall: i + 1 })));
  const a = run.anchor;
  const value =
    !a || a.kind === 'run-centre'
      ? 'run'
      : a.kind === 'panel-centre'
        ? `panel|${a.panelId}`
        : a.kind === 'feature-centre'
          ? `fc|${a.featureId}`
          : a.kind === 'feature-edge'
            ? `fe|${a.featureId}|${a.edge}`
            : 'point';
  const pick = (v: string) => {
    // '|' because plan features' ids contain ':' (plan:<openingId>).
    const [k, id, edge] = v.split('|');
    const next: RunAnchor | null =
      k === 'run'
        ? null
        : k === 'panel'
          ? { kind: 'panel-centre', panelId: id }
          : k === 'fc'
            ? { kind: 'feature-centre', featureId: id }
            : { kind: 'feature-edge', featureId: id, edge: edge as 'left' | 'right' | 'bottom' | 'top' };
    setRunAnchor(run.id, next);
  };
  return (
    <div className="space-y-1">
      <label className="input-label">Set out from</label>
      <select aria-label="Set out from" className="input-field w-full py-1 text-[12px]" value={value} onChange={(e) => pick(e.target.value)}>
        <option value="run">Centre of the run</option>
        {run.panels.map((p, i) => (
          <option key={p.id} value={`panel|${p.id}`}>
            Centre of wall {i + 1}
          </option>
        ))}
        {features.map(({ f, wall }) => (
          <React.Fragment key={f.id}>
            <option value={`fc|${f.id}`}>
              {FEATURE_NAMES[f.kind]} (wall {wall}) — centre
            </option>
            {!f.round &&
              (['left', 'right', 'bottom', 'top'] as const).map((e) => (
                <option key={e} value={`fe|${f.id}|${e}`}>
                  {FEATURE_NAMES[f.kind]} (wall {wall}) — {e} edge
                </option>
              ))}
          </React.Fragment>
        ))}
        {a?.kind === 'point' && <option value="point">A point</option>}
      </select>
      {a?.kind === 'feature-edge' && (
        <label className="flex items-center gap-1.5 text-[11px] text-ink-secondary">
          <input
            type="checkbox"
            checked={Boolean(a.fullTilesFromEdge)}
            onChange={(e) => setRunAnchor(run.id, { ...a, fullTilesFromEdge: e.target.checked })}
          />
          Full tiles from this edge
        </label>
      )}
      {run.alignment === 'optimize' && <p className="text-[10px] text-ink-muted">Used by Centre a tile / Centre a joint.</p>}
    </div>
  );
}

/** Refused features, and advice with its one-click fix (AC-2.2, 2.4, 3.3). */
function RunNotes({ layout, display }: { layout?: RunLayout; display: FieldDisplay }) {
  const { run, lost, split, stored } = useResolvedActiveRun()!;
  const updateFeature = useTileFlowStore((s) => s.updateFeature);
  const setStartHeight = useTileFlowStore((s) => s.setStartHeight);
  // Advice only for the layout of the run as it is now, not one still being laid.
  const fresh = layout && layout.runId === run.id;
  const warnings = React.useMemo(() => (fresh ? runWarnings(run, layout!, runSurfaces(run)) : []), [run, layout, fresh]);
  const issues = layout?.issues ?? [];
  const f = (mm: number) => formatWithUnit(mm, display);
  const wallNo = (id: string) => stored.panels.findIndex((p) => p.id === id) + 1;
  if (!issues.length && !warnings.length && !lost.length && !split.length) return null;
  return (
    <div className="space-y-1.5" data-testid="run-notes">
      {lost.map((id) => (
        <p key={`l${id}`} className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
          Wall {wallNo(id)}’s plan wall is gone — it keeps its last width.
        </p>
      ))}
      {split.map((id) => (
        <p key={`s${id}`} className="rounded bg-[#F7F6F3] px-2 py-1 text-[11px] text-ink-secondary">
          Wall {wallNo(id)} meets another wall part-way along; the longer stretch is tiled.
        </p>
      ))}
      {issues.map((i, k) => (
        <p key={`i${k}`} className="rounded bg-red-50 px-2 py-1 text-[11px] text-red-700">
          {i.message}
        </p>
      ))}
      {warnings.map((w, k) =>
        w.kind === 'bottom-sliver' ? (
          <div key={`w${k}`} className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
            The course under the ledger is cut to {f(w.bottomCourse)} — under a third of a tile.{' '}
            <button className="font-medium underline" onClick={() => setStartHeight(run.id, w.suggested)}>
              Use {f(w.suggested)}
            </button>
          </div>
        ) : (
          <div key={`w${k}`} className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
            The niche is just off the grout lines — its edges would leave slivers.{' '}
            <button className="font-medium underline" onClick={() => updateFeature(run.id, w.featureId, w.to)}>
              Line up with the joints
            </button>
            {w.widthChanged && (
              <span>
                {' '}
                (width {f(w.widthChanged.from)} → {f(w.widthChanged.to)})
              </span>
            )}
          </div>
        )
      )}
    </div>
  );
}

/** A linked panel's windows and doors, read-only: they are edited in the plan (AC-5.2). */
function PlanOpenings({ panelId }: { panelId: string }) {
  const resolved = useResolvedActiveRun();
  const fs = resolved?.run.panels.find((p) => p.id === panelId)?.features.filter((f) => isPlanFeature(f.id)) ?? [];
  if (!fs.length) return null;
  return (
    <p className="text-[10px] text-ink-muted">
      From the plan: {fs.map((f) => (f.kind === 'window' ? 'window' : 'door')).join(', ')}
    </p>
  );
}

/**
 * "Tile these walls" (014 R5): a plan room's walls in order round the room;
 * tick a stretch of them and they become a run that follows the plan.
 */
function FromPlan() {
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const activeRoomId = useTileFlowStore((s) => s.activeRoomId);
  const system = useTileFlowStore((s) => s.system);
  const addRunFromPlan = useTileFlowStore((s) => s.addRunFromPlan);
  const [roomId, setRoomId] = React.useState<string | null>(null);
  const [picked, setPicked] = React.useState<string[]>([]);
  const room = roomId ?? activeRoomId ?? plan?.rooms[0]?.id ?? null;
  React.useEffect(() => setPicked([]), [room]);
  if (!plan || !derived || !room) return null;
  const order = roomWalls(derived, room);
  const d = wallDisplay(system);
  return (
    <div className="space-y-1.5 border-t border-divider pt-2" data-testid="walls-from-plan">
      <label className="input-label">From the floor plan</label>
      <select aria-label="Room" className="input-field w-full py-1 text-[12px]" value={room} onChange={(e) => setRoomId(e.target.value)}>
        {plan.rooms.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
      <div className="flex flex-wrap gap-1">
        {order.map((w) => {
          const i = plan.walls.findIndex((x) => x.id === w);
          const on = picked.includes(w);
          return (
            <button
              key={w}
              onClick={() => setPicked(on ? picked.filter((x) => x !== w) : [...picked, w])}
              className={`seg px-2 py-0.5 text-[10px] ${on ? 'seg-active' : 'seg-idle'}`}
              title={formatWithUnit(wallLength(plan, plan.walls[i]), d)}
            >
              W{i + 1}
            </button>
          );
        })}
      </div>
      <button
        disabled={picked.length === 0}
        onClick={() => addRunFromPlan(room, picked) && setPicked([])}
        className="btn-secondary w-full py-1 text-[12px] disabled:opacity-40"
      >
        Tile {picked.length > 1 ? 'these walls' : 'this wall'}
      </button>
    </div>
  );
}
