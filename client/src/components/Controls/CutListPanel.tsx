import React, { useState } from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useCutList, cutLength, cutKindText, regionCutLists, CUT_KIND_LABEL, type CutList } from '../../hooks/useCutList';
import type { CutGroup, TileConfig } from '@tileflow/geometry';
import { roomReuse, reuseHeadline, reuseRule } from '../../utils/reuse';
import { COLOUR_NAMES, lineNames } from '../../utils/order';
import { downloadCsv, fileSlug } from '../../utils/csv';
import { CARD_STYLE } from './StatsPanel';

/**
 * 012 R1 — the dimensioned cut list for the layout on screen: every cut piece,
 * grouped into labelled sizes, as marked on the tile. A drawer beside the
 * layout, like the brief, so the letters can be found on the plan. Every
 * figure is the engine's (`cutPieces` / `groupCuts`).
 */
export default function CutListPanel({ onClose }: { onClose: () => void }) {
  const list = useCutList();
  const layout = useTileFlowStore((s) => s.layout);
  const tileConfig = useTileFlowStore((s) => s.tileConfig);
  // 015 AC-4.5 — reported beside the list, never taken off the order.
  const reuse = layout && list && list.groups.length > 0 ? roomReuse(layout, tileConfig) : null;
  const system = useTileFlowStore((s) => s.system);
  const plan = useTileFlowStore((s) => s.plan);
  const activeName = useTileFlowStore((s) => (s.plan && s.activeRoomId ? s.plan.rooms.find((r) => r.id === s.activeRoomId)?.name : null));
  const showCutLabels = useTileFlowStore((s) => s.showCutLabels);
  const setShowCutLabels = useTileFlowStore((s) => s.setShowCutLabels);
  const projectName = useTileFlowStore((s) => s.projectName);
  const [copied, setCopied] = useState(false);
  // A checkerboard's cuts come in two colours (013 AC-2.1); a chevron's in two
  // hands and a Versailles set's in four sizes (017).
  const regions = React.useMemo(() => regionCutLists(layout, system), [layout, system]);
  const sections = [
    ...(list ? [{ id: 'field', name: regions.length ? 'Field' : '', list, tile: tileConfig }] : []),
    ...regions.map((r) => ({ id: r.id, name: r.name, list: r as CutList, tile: r.tileConfig })),
  ];
  const coloured = sections.some((x) => x.list.groups.some((g) => g.variant !== undefined || (g.part !== undefined && lineNames(x.tile).length > 1)));
  const kindOf = (g: CutGroup, t: TileConfig) =>
    g.part !== undefined && lineNames(t).length > 1 ? lineNames(t)[g.part] ?? '' : g.variant !== undefined ? COLOUR_NAMES[g.variant] : '';
  const anyCuts = sections.some((x) => x.list.groups.length > 0);

  function csv(): string | null {
    if (!list) return null;
    const unit = system === 'metric' ? 'mm' : 'in';
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ['Label', `Width (${unit})`, `Height (${unit})`, 'Cut', `Notch (${unit})`, 'Pieces', 'Tiles'];
    const withProduct = regions.length > 0;
    const rows = [[...(withProduct ? ['Product'] : []), ...(coloured ? [...head.slice(0, 1), 'Piece', ...head.slice(1)] : head)].map(q).join(',')];
    for (const x of sections)
      for (const g of x.list.groups) {
        const notch = g.notch ? `${cutLength(g.notch.width, system)} × ${cutLength(g.notch.height, system)}` : '';
        const cells: (string | number)[] = [g.label, cutLength(g.width, system), cutLength(g.height, system), CUT_KIND_LABEL[g.kind], notch, g.count, g.tiles];
        if (coloured) cells.splice(1, 0, kindOf(g, x.tile));
        if (withProduct) cells.unshift(x.name);
        rows.push(cells.map(q).join(','));
      }
    return rows.join('\n');
  }

  /** Save the list as a .csv file — opens straight in a spreadsheet. */
  function download() {
    const text = csv();
    if (text) downloadCsv(text, `cut-list-${fileSlug(activeName ?? projectName, 'floor')}`);
  }

  async function copyCsv() {
    const text = csv();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <aside
      aria-label="Cut list"
      className="absolute bottom-3 right-3 top-16 z-20 flex w-[370px] flex-col rounded-xl text-white"
      style={CARD_STYLE}
    >
      <header className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
        <h3 className="text-[13px] font-semibold">
          Cut list{plan && activeName ? <span className="font-normal text-white/55"> · {activeName}</span> : null}
        </h3>
        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={copyCsv}
            disabled={!anyCuts}
            className="rounded px-2 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            {copied ? 'Copied' : 'Copy CSV'}
          </button>
          <button
            onClick={download}
            disabled={!anyCuts}
            title="Save the cut list as a .csv file"
            className="rounded px-2 py-1 text-[11px] text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            Download CSV
          </button>
          <button onClick={onClose} aria-label="Close cut list" className="rounded px-2 py-1 text-[14px] text-white/50 hover:text-white">
            ×
          </button>
        </div>
      </header>

      <label className="flex cursor-pointer items-center gap-2 border-b border-white/10 px-4 py-2 text-[11px] text-white/75">
        <input type="checkbox" checked={showCutLabels} onChange={(e) => setShowCutLabels(e.target.checked)} />
        Show the letters on the plan
      </label>

      <div className="flex-1 overflow-y-auto px-2 py-2">
        {!list ? (
          <p className="px-2 text-[12px] text-white/55">No layout yet.</p>
        ) : !anyCuts ? (
          <p className="px-2 text-[12px] text-white/55">No cuts — every tile is full.</p>
        ) : (
          sections.map((x) => (
            <section key={x.id} data-testid={`cuts-${x.id}`}>
              {x.name && (
                <h4 className="px-2 pb-0.5 pt-2 text-[11px] font-semibold text-white/80">
                  {x.name}{' '}
                  <span className="font-normal text-white/45">
                    · {x.list.pieces} pieces from {x.list.tiles} tiles
                  </span>
                </h4>
              )}
              {x.list.groups.length === 0 ? (
                <p className="px-2 text-[11px] text-white/50">No cuts.</p>
              ) : (
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wide text-white/45">
                      <th className="px-2 py-1 font-medium"></th>
                      {coloured && <th className="px-2 py-1 font-medium">Piece</th>}
                      <th className="px-2 py-1 font-medium">Size ({system === 'metric' ? 'mm' : 'in'})</th>
                      <th className="px-2 py-1 font-medium">Cut</th>
                      <th className="px-2 py-1 text-right font-medium">Pcs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {x.list.groups.map((g) => (
                      <tr key={g.label} className="border-t border-white/5">
                        <td className="px-2 py-1 font-mono font-semibold text-amber-300">{g.label}</td>
                        {coloured && <td className="px-2 py-1 text-white/70">{kindOf(g, x.tile)}</td>}
                        <td className="whitespace-nowrap px-2 py-1 font-mono text-white/90">
                          {cutLength(g.width, system)} × {cutLength(g.height, system)}
                        </td>
                        <td className="px-2 py-1 text-white/60">{cutKindText(g, system)}</td>
                        <td className="px-2 py-1 text-right font-mono" title={g.tiles !== g.count ? `from ${g.tiles} tiles` : undefined}>
                          {g.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          ))
        )}
      </div>

      <footer className="border-t border-white/10 px-4 py-2 text-[10px] leading-relaxed text-white/45">
        {list && list.groups.length > 0 && (
          <div className="text-white/70">
            {list.pieces} pieces from {list.tiles} cut tiles · {list.groups.length} sizes
          </div>
        )}
        {list?.shower && (list.shower.fold > 0 || list.shower.drain > 0) && (
          <div className="text-sky-300" data-testid="cutlist-shower">
            Shower: {list.shower.fold > 0 ? `${list.shower.fold} tiles cut along the slope lines` : ''}
            {list.shower.fold > 0 && list.shower.drain > 0 ? ', ' : ''}
            {list.shower.drain > 0 ? `${list.shower.drain} round the drain` : ''} — the stats card's Cut counts only the cuts at the walls; a tile cut in two is still one tile to buy.
          </div>
        )}
        {reuse && layout && (
          <div className="text-white/70" data-testid="reuse-line" title={reuseRule(reuse)}>
            {reuseHeadline(reuse, layout.fullTileCount + layout.cutTileCount)}
            <span className="text-white/45"> — {reuseRule(reuse)}</span>
          </div>
        )}
        Sizes along the tile's width × height, to the nearest {list?.precision ?? '1 mm'}. Notched and angled pieces show
        their overall size; an L-shaped notch shows the piece cut out of it. Each cut uses a whole tile.
      </footer>
    </aside>
  );
}
