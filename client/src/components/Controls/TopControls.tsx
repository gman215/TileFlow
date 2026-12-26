import React from 'react';
import type { WallPanel, WallRun } from '@tileflow/geometry';
import { mirrorTop, panelOutline, polygonArea, topLength, topProblem } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useResolvedActiveRun } from '../../store/tileTarget';
import { panelProblem, patchPanel, withEnd, withFlat, withTopKind, type PanelPatch, type TopKind } from '../../store/wallTop';
import { formatArea, formatWithUnit, type FieldDisplay } from '../../utils/measurements';
import DimensionField from './DimensionField';
import InfoTip from './InfoTip';

const KINDS: { id: TopKind; name: string }[] = [
  { id: 'level', name: 'Level' },
  { id: 'slope', name: 'Slopes' },
  { id: 'peak', name: 'Peak' },
];

/**
 * 043 — a wall's size: its width, and its top as measured. An impossible size
 * is not taken, and the reason stays until the next change.
 */
export default function WallSize({ run, panel, index, display }: { run: WallRun; panel: WallPanel; index: number; display: FieldDisplay }) {
  const updatePanel = useTileFlowStore((s) => s.updatePanel);
  const system = useTileFlowStore((s) => s.system);
  const [refused, setRefused] = React.useState<{ why: string; n: number }>({ why: '', n: 0 });
  const linked = Boolean(panel.source);
  const resolved = useResolvedActiveRun()?.run.panels.find((p) => p.id === panel.id);
  // A linked wall is as wide as the plan's.
  const wall = { ...panel, width: resolved?.width ?? panel.width };
  const kind: TopKind = panel.top?.kind ?? 'level';
  const change = (patch: PanelPatch) => {
    if (!Object.keys(patch).length) return;
    // A top the plan made impossible is put right a size at a time.
    const why = panelProblem(wall) ? null : panelProblem(patchPanel(wall, patch));
    // Counted, so the field that was refused goes back to the size the wall has.
    setRefused((r) => (why ? { why, n: r.n + 1 } : r.why ? { why: '', n: r.n } : r));
    if (!why) updatePanel(run.id, panel.id, patch);
  };
  const field = (label: string, mm: number, set: (mm: number) => void, title: string, says: string, minMM = 0) => (
    <DimensionField key={`${says}${refused.n}`} label={label} mm={mm} unit={display.unit} imperialFormat={display.imperialFormat} minMM={minMM} onChangeMM={set} title={title} keypadLabel={`Wall ${index + 1}, ${says}`} className="coarse:[&_input]:min-h-12" />
  );
  const t = panel.top;
  const left = t?.kind === 'peak' ? t.left : t?.low === 'left' ? t.to : panel.height;
  const right = t?.kind === 'peak' ? t.right : t?.low === 'right' ? t.to : panel.height;
  const ok = t && !topProblem(wall);

  return (
    <div className="space-y-1.5" data-testid={`wall-size-${index + 1}`}>
      <div className="grid grid-cols-2 gap-1.5">
        {field('W', panel.width, (mm) => !linked && change({ width: mm }), linked ? 'Follows the plan wall — change it in the plan' : 'Width of this wall', 'width', 50)}
        {kind === 'level' && field('H', panel.height, (mm) => change({ height: mm }), 'Tiled height, from the floor, tub deck or counter', 'height', 50)}
        {kind === 'peak' && field('Peak', panel.height, (mm) => change({ height: mm }), 'Height at the peak', 'peak height', 50)}
      </div>
      <div className="flex items-center gap-1">
        <span className="text-[11px] text-ink-secondary">Top of this wall</span>
        <InfoTip text="For a wall under a sloped ceiling or a gable. Measure each end up from where the tile starts. A half-height wall is a level one: type its height." />
      </div>
      <div className="flex gap-1" role="group" aria-label={`Top of wall ${index + 1}`}>
        {KINDS.map((k) => (
          <button key={k.id} aria-pressed={kind === k.id} onClick={() => change(withTopKind(panel, k.id, system))} className={`seg flex-1 px-1.5 py-0.5 text-[10px] coarse:min-h-12 ${kind === k.id ? 'seg-active' : 'seg-idle'}`} data-testid={`top-${k.id}-${index + 1}`}>
            {k.name}
          </button>
        ))}
      </div>
      {t && (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            {field('Left', left, (mm) => change(withEnd(panel, 'left', mm)), 'Height at the left end', 'height at the left end')}
            {field('Right', right, (mm) => change(withEnd(panel, 'right', mm)), 'Height at the right end', 'height at the right end')}
            {t.kind === 'slope' && field('Level for', t.flat ?? 0, (mm) => change(withFlat(t, mm)), 'How far the top stays level from its high end before it slopes', 'level part of the top')}
            {t.kind === 'peak' && field('Peak at', t.at ?? wall.width / 2, (mm) => change({ top: { ...t, at: mm } }), 'From the left end to the peak', 'peak from the left end')}
            <button onClick={() => change({ top: mirrorTop(t, wall.width) })} className="seg seg-idle px-1.5 py-0.5 text-[10px] coarse:min-h-12" data-testid={`top-swap-${index + 1}`}>
              ⇄ Swap sides
            </button>
          </div>
          {ok && (
            <p className="text-[10px] leading-snug text-ink-muted" data-testid={`top-figures-${index + 1}`}>
              Its top edge is {formatWithUnit(topLength(wall), display)} long; the wall is {formatArea(polygonArea(panelOutline(wall)), system)}.
            </p>
          )}
        </>
      )}
      <p role="status" className={refused.why ? 'rounded bg-red-50 px-2 py-1 text-[11px] text-red-700' : 'sr-only'} data-testid={`top-refused-${index + 1}`}>
        {refused.why && `Not changed: ${refused.why}.`}
      </p>
    </div>
  );
}
