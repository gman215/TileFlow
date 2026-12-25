import React, { useState } from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useCutList, cutLength, cutKindText, cutTileName, regionCutLists, CUT_KIND_LABEL, type CutList } from '../../hooks/useCutList';
import { roomReuse, reuseHeadline, reuseRule } from '../../utils/reuse';
import { downloadCsv, fileSlug } from '../../utils/csv';
import { baseCutList, baseNames, baseSourceText, type BaseCutList } from '../../utils/baseboard';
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
  // 041 — the tile baseboard's, by the walls they go on.
  const names = useTileFlowStore((s) => (s.plan ? null : !s.room.shape));
  const derived = useTileFlowStore((s) => (s.activeRoomId ? s.derived?.rooms.get(s.activeRoomId) : undefined));
  const base = React.useMemo(() => baseCutList(layout?.base, system, plan ? baseNames(plan, derived) : names ?? false), [layout, system, plan, derived, names]);
  const fieldName = regions.length ? 'Field' : base ? 'Floor' : '';
  const sections: { id: string; name: string; list: CutList; tile: typeof tileConfig; base?: BaseCutList }[] = [
    ...(list ? [{ id: 'field', name: fieldName, list, tile: tileConfig }] : []),
    ...regions.map((r) => ({ id: r.id, name: r.name, list: r as CutList, tile: r.tileConfig })),
    ...(base ? [{ id: base.id, name: base.name, list: base as CutList, tile: base.tileConfig, base }] : []),
  ];
  const coloured = sections.some((x) => x.list.groups.some((g) => cutTileName(g, x.tile) !== ''));
  const anyCuts = sections.some((x) => x.list.groups.length > 0);

  function csv(): string | null {
    if (!list) return null;
    const unit = system === 'metric' ? 'mm' : 'in';
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ['Label', `Width (${unit})`, `Height (${unit})`, 'Cut', `Notch (${unit})`, 'Pieces', 'Tiles'];
    const withProduct = fieldName !== '';
    const rows = [[...(withProduct ? ['Product'] : []), ...(coloured ? [...head.slice(0, 1), 'Piece', ...head.slice(1)] : head), ...(base ? ['Walls'] : [])].map(q).join(',')];
    for (const x of sections)
      for (const g of x.list.groups) {
        const notch = g.notch ? `${cutLength(g.notch.width, system)} × ${cutLength(g.notch.height, system)}` : '';
        const cells: (string | number)[] = [g.label, cutLength(g.width, system), cutLength(g.height, system), x.base ? cutKindText(g, system) : CUT_KIND_LABEL[g.kind], notch, g.count, x.id === 'curb' || (x.base && x.base.base.perTile > 1) ? '' : g.tiles]; // a curb's strips share tiles
        if (coloured) cells.splice(1, 0, cutTileName(g, x.tile));
        if (withProduct) cells.unshift(x.name);
        // Several strips come from one tile, so a size has no count of tiles of its own.
        if (base) cells.push(x.base ? x.base.wallsOf(g as BaseCutList['groups'][number]) : '');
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
      className="absolute bottom-3 right-3 top-16 z-20 flex w-[370px] max-w-[calc(100vw-1.5rem)] flex-col rounded-xl text-white"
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
                        {coloured && <td className="px-2 py-1 text-white/70">{cutTileName(g, x.tile)}</td>}
                        <td className="whitespace-nowrap px-2 py-1 font-mono text-white/90">
                          {cutLength(g.width, system)} × {cutLength(g.height, system)}
                        </td>
                        <td className="px-2 py-1 text-white/60">
                          {cutKindText(g, system)}
                          {x.base && <span className="block text-[11px] text-white/45">{x.base.wallsOf(g as BaseCutList['groups'][number])}</span>}
                        </td>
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
            {fieldName && `${fieldName}: `}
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
        {base && (
          <div className="text-white/70" data-testid="cutlist-base">
            Baseboard: {baseSourceText(base.base)}. Its sizes are along the wall × up it, a mitred piece to its long point.
          </div>
        )}
        Sizes along the tile's width × height, to the nearest {list?.precision ?? '1 mm'}. Notched and angled pieces show
        their overall size; an L-shaped notch shows the piece cut out of it. Each {base ? 'floor ' : ''}cut uses a whole tile.
      </footer>
    </aside>
  );
}
