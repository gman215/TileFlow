import React, { useMemo } from 'react';
import type { RunFix, RunOption, RunVariant, TileConfig } from '@tileflow/geometry';
import { chooseRunFixes, isCurrentChange, runQuality, runSurfaces } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useRunOptions } from '../../hooks/useRunOptions';
import { runCardText, runFixResult, runHeadline, runRows, type RunCheckRow } from '../../utils/runCheck';
import { formatCut } from '../../utils/guide';
import type { MeasurementSystem } from '../../utils/measurements';

const DOT: Record<RunCheckRow['tone'], string> = { good: 'bg-green-600', warn: 'bg-amber-500', bad: 'bg-red-600' };

/**
 * 025 R3 — step 5 for a wall run: is this layout good, why does it waste what
 * it does, and one engine-checked fix per problem. Every figure is the
 * engine's: `runQuality` of the layout on screen, the fixes from the worker's
 * layouts of each change compared with the run as it is.
 */
export default function RunCheck() {
  const set = useRunOptions(true);
  const run = set.run;
  const layout = useTileFlowStore((s) => (run ? s.runLayouts[run.id] : undefined));
  const system = useTileFlowStore((s) => s.system);
  const isComputing = useTileFlowStore((s) => s.isComputing);
  const updateFeature = useTileFlowStore((s) => s.updateFeature);
  const setStartHeight = useTileFlowStore((s) => s.setStartHeight);
  const quality = useMemo(() => (run && layout && layout.runId === run.id ? runQuality(run, layout, runSurfaces(run)) : null), [run, layout]);

  const fixes: RunFix[] = useMemo(() => {
    if (!run || !set.current || !set.fresh) return [];
    const cands = set.variants
      .filter((v) => !isCurrentChange(run, v.change))
      .map((v) => set.options.get(v.id))
      .filter((o): o is RunOption => Boolean(o))
      .map((o) => ({ id: o.id, quality: o.quality }));
    return chooseRunFixes(set.current.quality, cands);
  }, [run, set.current, set.fresh, set.variants, set.options]);

  if (!run || !set.storedId) return null;
  if (!quality) {
    return <p className="px-4 py-4 text-[12px] text-ink-muted">{isComputing ? 'Laying the walls…' : 'No layout yet — set the walls and the tile first.'}</p>;
  }
  const rows = runRows(quality, run.tileConfig, system, run.panels.length);
  const headline = runHeadline(quality, run.tileConfig, system);
  const fixFor = (row: RunCheckRow['id']) => {
    const f = fixes.find((x) => x.row === row);
    const variant = f && set.variants.find((v) => v.id === f.id);
    const option = f && set.options.get(f.id);
    return variant && option ? { variant, option } : undefined;
  };
  const niche = quality.warnings.find((w) => w.kind === 'niche-off-joint');
  const sliver = quality.warnings.find((w) => w.kind === 'bottom-sliver');
  const runId = set.storedId;

  return (
    <section className="space-y-2 px-4 py-4" aria-label="Wall check" data-testid="run-check">
      <div className={`text-[14px] font-semibold ${headline.tone === 'good' ? 'text-green-700' : 'text-amber-800'}`} data-testid="check-headline">
        {headline.text}
      </div>
      <div className="text-[11px] text-ink-muted">For {run.name} — every figure is worked out from the walls as laid.</div>
      <ul className="space-y-2">
        {rows.map((row) => {
          // The corner slivers are thin cuts too: their fix is shown once, on the thin-cut row.
          const fix = row.tone === 'good' ? undefined : fixFor(row.id);
          return (
            <li key={row.id} className="text-[12px] leading-snug text-ink" data-testid={`check-${row.id}`}>
              <div className="flex items-start gap-2">
                <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${DOT[row.tone]}`} aria-hidden />
                <span>{row.text}</span>
              </div>
              {row.detail && (
                <p className="ml-4 mt-1 text-[11px] leading-snug text-ink-secondary" data-testid="waste-reason">
                  {row.detail}
                </p>
              )}
              {fix && <FixButton row={row.id} variant={fix.variant} option={fix.option} tile={run.tileConfig} system={system} onApply={() => useTileFlowStore.getState().applyRunChange(runId, fix.variant.change)} />}
              {row.id === 'thin' && row.tone !== 'good' && !fix && set.fresh && (
                <p className="ml-4 mt-1 text-[11px] text-ink-muted">
                  None of the other set-outs the engine tried avoids them. Put them where they hide: an inside corner, behind the
                  shower door, low on the wall — or try another tile size.
                </p>
              )}
              {row.id === 'rows' && row.tone !== 'good' && !fix && sliver && (
                <button
                  onClick={() => setStartHeight(runId, sliver.suggested)}
                  className="ml-4 mt-1 block rounded-lg border border-hairline bg-white px-2.5 py-1.5 text-left text-[11px] hover:bg-[#F7F6F3] coarse:min-h-12"
                  data-testid="fix-ledger"
                >
                  <span className="font-semibold text-ink">Move the ledger to {formatCut(sliver.suggested, system)}</span>
                  <span className="block text-ink-muted">The bottom row is then half a tile or more.</span>
                </button>
              )}
              {row.id === 'niche' && niche && (
                <button
                  onClick={() => updateFeature(runId, niche.featureId, niche.to)}
                  className="ml-4 mt-1 block rounded-lg border border-hairline bg-white px-2.5 py-1.5 text-left text-[11px] hover:bg-[#F7F6F3] coarse:min-h-12"
                  data-testid="fix-niche"
                >
                  <span className="font-semibold text-ink">Line the niche up with the joints</span>
                  <span className="block text-ink-muted">
                    Moves it onto the grout lines
                    {niche.widthChanged ? `; width ${formatCut(niche.widthChanged.from, system)} → ${formatCut(niche.widthChanged.to, system)}` : ''}.
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {set.computing && <p className="text-[11px] text-ink-muted">Comparing other set-outs…</p>}
      {set.failed && !set.computing && <p className="text-[11px] text-amber-800">The other set-outs could not be worked out; the check above still holds.</p>}
    </section>
  );
}

function FixButton({
  row,
  variant,
  option,
  tile,
  system,
  onApply,
}: {
  row: string;
  variant: RunVariant;
  option: RunOption;
  tile: TileConfig;
  system: MeasurementSystem;
  onApply: () => void;
}) {
  const { label } = runCardText(variant, tile, system);
  return (
    <button
      onClick={onApply}
      className="ml-4 mt-1 block rounded-lg border border-hairline bg-white px-2.5 py-1.5 text-left text-[11px] hover:bg-[#F7F6F3] coarse:min-h-12"
      data-testid={`fix-${row}`}
    >
      <span className="font-semibold text-ink">Try “{label}”</span>
      <span className={`block ${option.quality.thin.count === 0 ? 'text-green-700' : 'text-ink-secondary'}`}>{runFixResult(option, system)}</span>
    </button>
  );
}
