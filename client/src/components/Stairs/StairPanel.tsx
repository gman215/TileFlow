import React from 'react';
import { defaultThickness, MAX_FLIGHTS, MAX_RISERS, MM_PER_INCH, STAIR_LIMITS, stairTreads, type StairFlight } from '@tileflow/geometry';
import { stairLayout, trimOf } from '../../store/stairs';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { selectActiveStair } from '../../store/tileTarget';
import { formatArea } from '../../utils/measurements';
import { CODE_TEXT, noteText, stairDisplay, stairFeet, stairLength, topText } from '../../utils/stairText';
import DimensionField from '../Controls/DimensionField';
import InfoTip from '../Controls/InfoTip';
import { smallMosaic } from '../Controls/BenchControls';
import SpaceSwitch from './SpaceSwitch';

const NOTE = 'text-[11px] leading-snug text-ink-muted';
const seg = (on: boolean) => `seg flex-1 px-1.5 py-1 text-[11px] coarse:min-h-12 ${on ? 'seg-active' : 'seg-idle'}`;

/** A choice of a few, one of them on. */
function Choice<T extends string>({ label, value, options, onChange, testid }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; testid?: string }) {
  return (
    <div className="space-y-1">
      <div className="text-[11px] font-medium text-ink-secondary">{label}</div>
      <div className="flex gap-1" role="group" aria-label={label} data-testid={testid}>
        {options.map(([v, name]) => (
          <button key={v} aria-pressed={value === v} onClick={() => value !== v && onChange(v)} className={seg(value === v)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One tile on the whole flight, or one each; which of the two the Tile step edits (042). */
export function StairTiles({ f }: { f: StairFlight }) {
  const setStair = useTileFlowStore((s) => s.setStair);
  const part = useTileFlowStore((s) => s.stairPart);
  const setPart = useTileFlowStore((s) => s.setStairPart);
  const system = useTileFlowStore((s) => s.system);
  if (!f.treads || !f.faces) return null;
  return (
    <div className="space-y-2" data-testid="stair-tiles">
      <Choice
        label="Tile on the stairs"
        value={f.riserTile ? 'two' : 'one'}
        options={[['one', 'One tile'], ['two', 'Risers in their own']]}
        testid="stair-one-tile"
        onChange={(v) => {
          setStair(f.id, { riserTile: v === 'two' ? smallMosaic(system) : undefined });
          setPart(v === 'two' ? 'riser' : 'tread');
        }}
      />
      {f.riserTile && <Choice label="Now choosing the tile for" value={part} options={[['tread', 'Treads'], ['riser', 'Risers']]} onChange={setPart} testid="stair-part" />}
    </div>
  );
}

/** 042 — a flight's sizes. With none open, how to add one. */
export default function StairPanel() {
  const f = useTileFlowStore(selectActiveStair);
  const count = useTileFlowStore((s) => s.stairs.length);
  const addStair = useTileFlowStore((s) => s.addStair);
  return (
    <div className="space-y-3 px-4 py-4" data-testid="stairs-step">
      <h3 className="section-header">
        Stairs
        <InfoTip text="A straight flight: its treads and risers, every step alike. A landing is a room: add it as a floor. Winders and curved stairs are not planned here." />
      </h3>
      {(f || count > 0) && <SpaceSwitch />}
      {f && <Editor key={f.id} f={f} />}
      <button onClick={() => addStair()} disabled={count >= MAX_FLIGHTS} className="text-[11px] font-medium text-accent hover:underline disabled:opacity-40 coarse:min-h-12" data-testid="add-stairs">
        + {count ? 'Another flight' : 'Flight of stairs'}
      </button>
      {count >= MAX_FLIGHTS && <p className={NOTE}>{MAX_FLIGHTS} flights is the most in one project.</p>}
    </div>
  );
}

function Editor({ f }: { f: StairFlight }) {
  const system = useTileFlowStore((s) => s.system);
  const setStair = useTileFlowStore((s) => s.setStair);
  const deleteStair = useTileFlowStore((s) => s.deleteStair);
  const [name, setName] = React.useState(f.name);
  React.useEffect(() => setName(f.name), [f.name]);
  const l = stairLayout(f);
  const set = (patch: Partial<StairFlight>) => setStair(f.id, patch);
  const d = stairDisplay(system);
  const mm = (x: number) => stairLength(x, system);
  const field = (label: string, value: number, change: (mm: number) => void, title: string, min: number) => (
    <DimensionField label={label} mm={value} unit={d.unit} imperialFormat={d.imperialFormat} minMM={min} onChangeMM={change} title={title} className="coarse:[&_input]:min-h-12" />
  );
  const usual = defaultThickness(f.tileConfig);
  const setTotal = (total: number) => set({ rise: f.firstRise === undefined ? total / f.risers : f.risers > 1 ? (total - f.firstRise) / (f.risers - 1) : f.rise, ...(f.risers === 1 && f.firstRise !== undefined ? { firstRise: total } : {}) });

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <input aria-label="Name of the flight" className="input-field flex-1 py-1 text-[13px] coarse:min-h-12" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={() => (name.trim() ? set({ name }) : setName(f.name))} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        <button onClick={() => deleteStair(f.id)} className="text-[11px] text-ink-muted hover:text-red-600 coarse:min-h-12 coarse:px-2" title="Delete this flight">
          Delete
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {field('Width', f.width, (v) => set({ width: v }), 'Tiled width of the steps, side to side', STAIR_LIMITS.width[0])}
        <div className="flex items-center rounded-lg border border-hairline bg-[#F7F6F3]">
          <span className="shrink-0 pl-2.5 pr-1.5 text-[10px] font-semibold text-ink-muted">Risers</span>
          <Count value={f.risers} onChange={(risers) => set({ risers })} />
        </div>
        {field('Rise', f.rise, (v) => set({ rise: v }), 'One riser: the top of a finished step to the top of the next', STAIR_LIMITS.rise[0])}
        {field('Total', l.total, setTotal, 'All the risers together, finished floor to finished floor: typing it sets each riser', STAIR_LIMITS.rise[0])}
        {field('Run', f.run, (v) => set({ run: v }), 'One step forward: nose to nose, measured level', STAIR_LIMITS.run[0])}
        {field('Overhang', f.nosing, (v) => set({ nosing: v }), 'How far a nose stands out past the riser under it; 0 for none', 0)}
      </div>
      <p className={NOTE} data-testid="stair-sizes">
        All sizes are finished, tile to tile. Each tread is {mm(l.treadDepth)} deep (run and overhang)
        {f.faces && `; each riser tile is ${mm(Math.max(1, f.rise - f.thickness))} high, because the tread’s tile sits on top of it`}.
      </p>

      <Choice label="The top step" value={f.top} options={[['floor', 'Is the upper floor'], ['tread', 'Is tiled with the stairs']]} onChange={(top) => set({ top })} testid="stair-top" />
      <p className={NOTE} data-testid="stair-counts">{topText(f, l)}</p>

      <Choice
        label="What is tiled"
        value={f.treads && f.faces ? 'both' : f.treads ? 'treads' : 'faces'}
        options={stairTreads(f) === 0 ? [['faces', 'Risers']] : [['both', 'Both'], ['treads', 'Treads'], ['faces', 'Risers']]}
        onChange={(v) => set({ treads: v !== 'faces', faces: v !== 'treads' })}
        testid="stair-what"
      />
      <StairTiles f={f} />

      <div className="grid grid-cols-2 gap-1.5">
        <Choice label="Left side" value={f.left} options={[['wall', 'Wall'], ['open', 'Open']]} onChange={(left) => set({ left })} testid="stair-left" />
        <Choice label="Right side" value={f.right} options={[['wall', 'Wall'], ['open', 'Open']]} onChange={(right) => set({ right })} testid="stair-right" />
      </div>
      <Choice label="Edge of each step" value={f.edge} options={[['trim', 'Metal trim'], ['tile', 'Tile (bullnose or mitre)']]} onChange={(edge) => set({ edge })} testid="stair-edge" />
      <p className={NOTE} data-testid="stair-trim">
        {f.edge === 'trim'
          ? `${stairFeet(trimOf(f), system)} of trim: one front for each of the ${f.risers} risers, ${mm(f.width)} each${l.openSides > 0 ? `, and ${stairFeet(l.openSides, system)} on the open side${f.left === f.right ? 's' : ''}` : ''}.`
          : `${stairFeet(l.fronts.length + l.openSides, system)} of edge to finish on the tile itself. No trim is counted; edge tiles cost more, so price them with your supplier.`}
      </p>

      <details>
        <summary className="cursor-pointer text-[11px] font-medium text-ink-secondary hover:text-ink coarse:min-h-12 coarse:py-3">Tile thickness and the bottom riser</summary>
        <div className="mt-2 space-y-2">
          {field('Thickness', f.thickness, (v) => set({ thickness: v }), 'The tread’s tile, and anything else that sits on top of the riser’s tile', 0)}
          {Math.abs(usual - f.thickness) > 0.5 && (
            <button onClick={() => set({ thickness: usual })} className="block text-left text-[11px] font-medium text-ink underline coarse:min-h-12">
              Use {mm(usual)}, usual for this size of tile
            </button>
          )}
          <label className="flex items-center gap-1.5 text-[11px] text-ink-secondary coarse:min-h-12">
            <input type="checkbox" checked={f.firstRise !== undefined} onChange={(e) => set({ firstRise: e.target.checked ? f.rise : undefined })} className="coarse:h-6 coarse:w-6" data-testid="stair-first" />
            The bottom riser is another height
          </label>
          {f.firstRise !== undefined && field('Bottom', f.firstRise, (v) => set({ firstRise: v }), 'The lower floor’s finished surface to the top of the first step', STAIR_LIMITS.rise[0])}
          <p className={NOTE}>Measure from the finished floor below: its tile and mortar raise it, so the bottom riser of a bare stair is often not the finished one.</p>
        </div>
      </details>

      {l.notes.length > 0 && (
        <div className="space-y-1 rounded bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-800" data-testid="stair-notes">
          {l.notes.map((x) => (
            <p key={x.id}>{noteText(x, system)}</p>
          ))}
        </div>
      )}
      <p className={NOTE}>{CODE_TEXT}</p>
      <details>
        <summary className="cursor-pointer text-[11px] font-medium text-ink-secondary hover:text-ink coarse:min-h-12 coarse:py-3">What is not in these figures</summary>
        <p className={`mt-1 ${NOTE}`}>
          The tiled side of a closed stair, a skirting up the wall, and the floor or walls beside the stairs. A landing is a room: add it as a floor. The joint
          where the bottom riser meets the lower floor is counted here; if that floor’s sealant is on too, its edge there is counted twice.
        </p>
      </details>
      <p className="text-[11px] text-ink-secondary" data-testid="stair-area">
        Tiled: {formatArea((l.tread?.roomArea ?? 0) + (l.riser?.roomArea ?? 0), system)}
      </p>
    </div>
  );
}

function Count({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = React.useState(String(value));
  React.useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const v = Math.round(Number(text));
    if (text.trim() && Number.isFinite(v) && v >= 1) onChange(Math.min(MAX_RISERS, v));
    setText(String(Number.isFinite(v) && v >= 1 && text.trim() ? Math.min(MAX_RISERS, v) : value));
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label="Number of risers"
      title={`Count the fronts you step up, the one to the upper floor too. 1 to ${MAX_RISERS}.`}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(Math.min(MAX_RISERS, Math.max(1, value + (e.key === 'ArrowUp' ? 1 : -1))));
        }
      }}
      className="w-full min-w-0 bg-transparent py-1.5 font-mono text-sm text-ink outline-none coarse:min-h-12"
      data-testid="stair-risers"
    />
  );
}

/** The step the user meets first in inches or mm: 1/2 in or 10 mm to slide by. */
export const slideStep = (system: 'imperial' | 'metric') => (system === 'imperial' ? MM_PER_INCH / 2 : 10);
