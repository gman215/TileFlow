import React from 'react';
import { defaultNotch, defaultThickness, NOTCHES, type NotchId, type PatternType } from '@tileflow/geometry';
import { useMaterialLines } from '../../hooks/useMaterials';
import CountFloor from './CountFloor';
import SettingItems from './SettingItems';
import { useOrderStore } from '../../store/orderStore';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { tileSize } from '../Proposal/format';
import { notchName, type MaterialLine } from '../../utils/materials';
import { selectActiveStair, selectWallsView } from '../../store/tileTarget';

/** Usual tile thicknesses, mm, with the inch size they are sold as. */
const THICKNESS: [number, string][] = [
  [4, '5/32 in'],
  [6, '1/4 in'],
  [8, '5/16 in'],
  [10, '3/8 in'],
  [12, '1/2 in'],
  [20, '3/4 in'],
];

const SELECT = 'mt-0.5 w-full rounded border border-hairline bg-[#F7F6F3] px-2 py-1 text-[12px] text-ink coarse:min-h-12';

function Lines({ lines, testId }: { lines: MaterialLine[]; testId: string }) {
  return (
    <ul className="space-y-1.5">
      {lines.map((l, i) => (
        <li key={i} className="text-[12px] leading-snug" data-testid={testId}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-ink">{l.name}</span>
            <span className="shrink-0 font-semibold text-ink">
              {l.qty} {l.unit}
            </span>
          </div>
          <div className="text-[11px] text-ink-muted">
            Needs {l.need}, {l.how}
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * 029 — thinset and grout for the whole job, worked out from the layout, with
 * the two things it has to assume (thickness, notch) open to change. Neither
 * re-lays the tiles. Under it, what else the job buys (040).
 */
export default function MaterialsPanel() {
  const { lines, surfaces, skipped, several } = useMaterialLines();
  // An open wall run or flight of stairs shows its own first, then the job's.
  const runId = useTileFlowStore((s) => (selectWallsView(s) ? s.activeRunId : selectActiveStair(s)?.id ?? null));
  const walls = runId !== null;
  const own = useMaterialLines(runId ?? '');
  const system = useTileFlowStore((s) => s.system);
  const settings = useOrderStore((s) => s.materials);
  const setMaterial = useOrderStore((s) => s.setMaterial);
  if (surfaces.length === 0) return null;
  const products = [...new Map(surfaces.map((s) => [s.product, { key: s.product, tile: { ...s.tile, pattern: s.tile.pattern as PatternType } }])).values()];
  const thick = (mm: number) => {
    const known = THICKNESS.find(([v]) => v === mm);
    return system === 'imperial' && known ? known[1] : `${mm} mm`;
  };

  return (
    <section className="space-y-2 px-4 py-4" aria-label="Materials" data-testid="materials-panel">
      <h3 className="section-header">Materials</h3>
      {walls && several && own.lines.length > 0 && (
        <>
          <p className="text-[11px] text-ink-muted">For {[...new Set(own.surfaces.map((s) => s.name))].join(', ')} alone.</p>
          <Lines lines={own.lines} testId="material-own" />
        </>
      )}
      <p className="text-[11px] text-ink-muted">
        For the whole job: {[...new Set(surfaces.map((s) => s.name))].join(', ')}.
        {skipped > 0 && ` ${skipped} not laid out yet, so not counted.`}
      </p>
      <Lines lines={lines} testId="material-line" />
      <CountFloor />
      <SettingItems surfaces={surfaces} lines={lines} />
      <details className="text-[12px]">
        <summary className="cursor-pointer text-[11px] font-medium text-ink-secondary hover:text-ink coarse:min-h-12 coarse:py-3">Tile thickness and trowel</summary>
        <div className="mt-2 space-y-3">
          {products.map(({ key, tile }) => {
            const set = settings?.[key];
            const size = tileSize(tile, system);
            const custom = set?.thickness !== undefined && !THICKNESS.some(([v]) => v === set.thickness);
            return (
              <div key={key} data-testid={`material-${key}`}>
                <div className="text-[11px] font-medium text-ink">{size}</div>
                <div className="mt-1 space-y-1.5">
                  <label className="block text-[11px] text-ink-muted">
                    Thickness
                    <select aria-label={`Thickness of ${size}`} className={SELECT} value={set?.thickness ?? ''} onChange={(e) => setMaterial(key, { thickness: e.target.value ? Number(e.target.value) : undefined })}>
                      <option value="">Usual, {thick(defaultThickness(tile))}</option>
                      {custom && <option value={set!.thickness}>{thick(set!.thickness!)}</option>}
                      {THICKNESS.map(([v]) => (
                        <option key={v} value={v}>
                          {thick(v)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] text-ink-muted">
                    Trowel
                    <select aria-label={`Trowel for ${size}`} className={SELECT} value={set?.notch ?? ''} onChange={(e) => setMaterial(key, { notch: (e.target.value || undefined) as NotchId | undefined })}>
                      <option value="">Usual, {notchName(defaultNotch(tile), system)}</option>
                      {NOTCHES.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n[system]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            );
          })}
          <p className="text-[11px] text-ink-muted">
            Thinset uses the low end of the maker’s coverage chart. An uneven floor or back-buttering takes more. Your own
            coverages in My prices replace these.
          </p>
        </div>
      </details>
    </section>
  );
}
