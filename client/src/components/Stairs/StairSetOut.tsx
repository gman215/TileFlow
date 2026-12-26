import { useMemo } from 'react';
import { layoutStair, type StairFlight } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { selectActiveStair } from '../../store/tileTarget';
import { formatWaste } from '../../utils/measurements';
import { sideText, stairDisplay, stairLength, stairWaste } from '../../utils/stairText';
import DimensionField from '../Controls/DimensionField';
import { TONE_TEXT } from '../Guide/tones';
import Unfolded from '../Unfolded';
import { stairNet } from './stairNet';
import { slideStep } from './StairPanel';

const CARDS: { align: StairFlight['align']; label: string; why: string }[] = [
  { align: 'auto', label: 'Widest side cuts', why: 'A tile or a joint in the middle, whichever leaves the wider piece at the sides.' },
  { align: 'tile', label: 'A tile in the middle', why: 'Equal cuts at both sides.' },
  { align: 'joint', label: 'A joint in the middle', why: 'Equal cuts at both sides.' },
];

/** 042 — step 4 for stairs: where the tiles start across the width. Each picture is this step, laid. */
export default function StairSetOut() {
  const f = useTileFlowStore(selectActiveStair);
  const system = useTileFlowStore((s) => s.system);
  const setStair = useTileFlowStore((s) => s.setStair);
  const laid = useMemo(() => (f ? CARDS.map((c) => layoutStair({ ...f, align: c.align })) : []), [f]);
  if (!f) return null;
  const d = stairDisplay(system);
  const shift = f.shift ?? 0;
  const slide = (mm: number) => setStair(f.id, { shift: mm });
  return (
    <div className="space-y-3 px-4 py-4" data-testid="stair-setout">
      <h3 className="section-header">Across the steps</h3>
      <div className="grid grid-cols-2 gap-2">
        {CARDS.map((c, i) => {
          const l = laid[i];
          const v = sideText(l, system);
          const waste = stairWaste(f, l);
          return (
            <button
              key={c.align}
              onClick={() => setStair(f.id, { align: c.align })}
              aria-pressed={f.align === c.align}
              data-testid={`stair-align-${c.align}`}
              className={`flex flex-col rounded-xl border p-2 text-left transition-colors ${f.align === c.align ? 'border-ink ring-1 ring-ink' : 'border-hairline hover:bg-[#F7F6F3]'}`}
            >
              <Unfolded net={stairNet(l, [], system)} label={`One step with ${c.label.toLowerCase()}`} />
              <span className="mt-1.5 text-[12px] font-semibold leading-tight text-ink">{c.label}</span>
              <span className="mt-0.5 text-[11px] leading-snug text-ink-muted">{c.align === 'auto' ? `${c.why} Here: a ${l.faces[0].on}.` : c.why}</span>
              <span className={`mt-1 text-[11px] font-medium leading-snug ${TONE_TEXT[v.tone]}`}>{v.text}</span>
              <span className="text-[10px] text-ink-muted">Waste {formatWaste(waste)}</span>
            </button>
          );
        })}
      </div>
      <div className="space-y-1">
        <div className="text-[11px] font-medium text-ink-secondary">Slide the tiles from there</div>
        <div className="flex gap-1.5">
          <DimensionField label={shift < 0 ? 'Left' : 'Right'} mm={Math.abs(shift)} unit={d.unit} imperialFormat={d.imperialFormat} stepMM={slideStep(system)} onChangeMM={(mm) => slide(shift < 0 ? -mm : mm)} title="How far the pattern is moved from the middle of the steps" className="flex-1 coarse:[&_input]:min-h-12" />
          <button onClick={() => slide(shift - slideStep(system))} aria-label={`Slide left by ${stairLength(slideStep(system), system)}`} className="seg seg-idle px-3 text-[12px] coarse:min-h-12 coarse:min-w-12">
            ←
          </button>
          <button onClick={() => slide(shift + slideStep(system))} aria-label={`Slide right by ${stairLength(slideStep(system), system)}`} className="seg seg-idle px-3 text-[12px] coarse:min-h-12 coarse:min-w-12">
            →
          </button>
          {shift !== 0 && (
            <button onClick={() => slide(0)} className="px-1 text-[11px] text-ink-muted hover:text-ink coarse:min-h-12">
              Centre
            </button>
          )}
        </div>
        <p className="text-[11px] leading-snug text-ink-muted">
          Treads always start with the tile’s own edge at the nose and are cut at the back; risers start at the top and are cut at the foot, where the next tread hides it.
        </p>
      </div>
    </div>
  );
}
