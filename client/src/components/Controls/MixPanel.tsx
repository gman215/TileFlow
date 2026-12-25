import React from 'react';
import { bandTile, type BandSpec, type BorderSpec, type InlaySpec, type PatternType, type RoomMix } from '@tileflow/geometry';
import { activeMix, useTileFlowStore } from '../../store/tileFlowStore';
import { useFinishBox } from '../../hooks/useFinishBox';
import DimensionField from './DimensionField';
import { roomDisplay, tileDisplay } from '../../utils/measurements';
import { TILE_PALETTE, finishKey, resolveFinish } from '../../utils/finish';
import { parseBoxSize, productKey } from '../../utils/boxes';
import { useOrderStore } from '../../store/orderStore';
import SheetField from './SheetField';

/**
 * 017 R2, R3 — a border round the room and a rug in it, each its own tile
 * product (size, colour, box). The single room's, or the active room's in a
 * plan (031); wall runs have none. Every figure comes from the engine (`layoutMix`).
 */

const IN = 25.4;
const BORDER_PRESETS = {
  imperial: [
    { label: '3×6', w: 6 * IN, h: 3 * IN },
    { label: '2×8', w: 8 * IN, h: 2 * IN },
    { label: '4×12', w: 12 * IN, h: 4 * IN },
    { label: '1×12 strip', w: 12 * IN, h: 1 * IN },
  ],
  metric: [
    { label: '7.5×15', w: 150, h: 75 },
    { label: '5×20', w: 200, h: 50 },
    { label: '10×30', w: 300, h: 100 },
    { label: '2.5×30 strip', w: 300, h: 25 },
  ],
};

const RUG_PATTERNS: { value: PatternType; label: string }[] = [
  { value: 'grid', label: 'Grid' },
  { value: 'checkerboard', label: 'Checkerboard' },
  { value: 'diagonal-45', label: '45° diagonal' },
  { value: 'herringbone', label: 'Herringbone' },
  { value: 'hexagon', label: 'Hexagon' },
  { value: 'basketweave', label: 'Basketweave' },
  { value: 'chevron', label: 'Chevron' },
  { value: 'offset-1/2', label: '½ offset' },
];

const btn = (on: boolean) => `seg px-2 py-1.5 text-[11px] coarse:min-h-12 coarse:min-w-12 coarse:px-3 ${on ? 'seg-active' : 'seg-idle'}`;

export default function MixPanel() {
  const mix = useTileFlowStore(activeMix);
  const box = useFinishBox();
  const setMix = useTileFlowStore((s) => s.setMix);
  const system = useTileFlowStore((s) => s.system);
  const grout = useTileFlowStore((s) => s.tileConfig.grout);
  const issues = useTileFlowStore((s) => s.layout?.regions);
  const settled = useTileFlowStore((s) => Boolean(s.layout) && !s.isComputing);
  const imperial = system === 'imperial';
  const border = mix?.border;
  const inlay = mix?.inlay;

  const patch = (p: Partial<RoomMix>) => {
    const next: RoomMix = { ...(mix ?? {}), ...p };
    if (!next.border) delete next.border;
    if (!next.inlay) delete next.inlay;
    setMix(next);
  };

  const defaultBand = (): BandSpec => {
    const p = imperial ? BORDER_PRESETS.imperial[0] : BORDER_PRESETS.metric[0];
    return { width: p.w, height: p.h, rows: 1, corners: 'mitre' };
  };
  const centredRug = (w: number, h: number) => ({ x: box.x + Math.max(0, (box.width - w) / 2), y: box.y + Math.max(0, (box.height - h) / 2) });
  const defaultRug = (): InlaySpec => {
    const side = imperial ? Math.min(4 * 12 * IN, Math.floor(box.width / 2 / (12 * IN)) * 12 * IN || box.width / 2) : Math.min(1200, Math.round(box.width / 2 / 100) * 100 || box.width / 2);
    const len = imperial ? Math.min(6 * 12 * IN, Math.floor(box.height / 2 / (12 * IN)) * 12 * IN || box.height / 2) : Math.min(1800, Math.round(box.height / 2 / 100) * 100 || box.height / 2);
    const tile = imperial ? 4 * IN : 100;
    return { ...centredRug(side, len), width: side, height: len, tile: { width: tile, height: tile, pattern: 'checkerboard' }, alignment: 'center-grout' };
  };

  // The engine laid border, rug, frame: if one was asked for and is missing, it did not fit.
  const laid = new Set((issues ?? []).map((r) => r.id));

  return (
    <div className="space-y-2 border-t border-hairline pt-2.5" data-testid="mix-panel">
      <div>
        <span className="text-[11px] font-semibold text-ink">Border &amp; rug</span>
        <p className="text-[10px] leading-snug text-ink-muted">
          A band of a second tile round the room, or a rug of its own tile in the floor. Each is its own product: ordered, cut and priced apart.
        </p>
      </div>
      <div className="flex gap-1.5">
        <button className={`flex-1 ${btn(Boolean(border))}`} aria-pressed={Boolean(border)} data-testid="mix-border-toggle" onClick={() => patch({ border: border ? undefined : { ...defaultBand(), inset: 0 } })}>
          {border ? '✓ Border' : '+ Border'}
        </button>
        <button className={`flex-1 ${btn(Boolean(inlay))}`} aria-pressed={Boolean(inlay)} data-testid="mix-rug-toggle" onClick={() => patch({ inlay: inlay ? undefined : defaultRug() })}>
          {inlay ? '✓ Rug' : '+ Rug'}
        </button>
      </div>

      {border && (
        <section className="space-y-1.5 rounded-lg border border-hairline p-2" data-testid="mix-border">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Border</span>
          <BandFields band={border} grout={grout} onChange={(b) => patch({ border: { ...border, ...b } })} />
          <DimensionField
            label="From wall"
            mm={border.inset}
            {...tileDisplay(system)}
            onChangeMM={(mm) => patch({ border: { ...border, inset: Math.max(0, mm) } })}
            minMM={0}
            stepMM={imperial ? IN : 10}
            title="From the wall to the border's outer edge — 0 puts it against the wall; more lays field tile outside it too"
          />
          {!laid.has('border') && settled && (
            <p className="text-[10px] text-amber-800" role="note" data-testid="mix-border-issue">
              The border does not fit this room at that distance from the walls. Bring it closer to the walls.
            </p>
          )}
        </section>
      )}

      {inlay && (
        <section className="space-y-1.5 rounded-lg border border-hairline p-2" data-testid="mix-rug">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">Rug</span>
          <div className="flex gap-1.5">
            <DimensionField label="W" mm={inlay.width} {...roomDisplay(system)} onChangeMM={(w) => patch({ inlay: { ...inlay, width: Math.max(50, w) } })} minMM={50} className="flex-1" title="Rug width" />
            <DimensionField label="L" mm={inlay.height} {...roomDisplay(system)} onChangeMM={(h) => patch({ inlay: { ...inlay, height: Math.max(50, h) } })} minMM={50} className="flex-1" title="Rug length" />
          </div>
          <div className="flex items-center gap-1.5">
            <DimensionField label="Left" mm={inlay.x - box.x} {...roomDisplay(system)} onChangeMM={(x) => patch({ inlay: { ...inlay, x: box.x + Math.max(0, x) } })} minMM={0} className="flex-1" title="From the left wall to the rug" />
            <DimensionField label="Top" mm={inlay.y - box.y} {...roomDisplay(system)} onChangeMM={(y) => patch({ inlay: { ...inlay, y: box.y + Math.max(0, y) } })} minMM={0} className="flex-1" title="From the top wall to the rug" />
          </div>
          <button className={`w-full ${btn(false)}`} data-testid="mix-rug-centre" onClick={() => patch({ inlay: { ...inlay, ...centredRug(inlay.width, inlay.height) } })}>
            Centre the rug in the room
          </button>
          <div className="flex gap-1.5">
            <DimensionField label="Tile W" mm={inlay.tile.width} {...tileDisplay(system)} onChangeMM={(w) => patch({ inlay: { ...inlay, tile: { ...inlay.tile, width: w, ...(inlay.tile.pattern === 'hexagon' ? { height: w } : {}) } } })} minMM={10} className="flex-1" title="Rug tile width" />
            {inlay.tile.pattern !== 'hexagon' && (
              <DimensionField label="H" mm={inlay.tile.height} {...tileDisplay(system)} onChangeMM={(h) => patch({ inlay: { ...inlay, tile: { ...inlay.tile, height: h } } })} minMM={10} className="flex-1" title="Rug tile height" />
            )}
          </div>
          <label className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
            Pattern
            <select
              className="flex-1 rounded-lg border border-hairline bg-[#F7F6F3] px-2 py-1.5 text-[12px] text-ink coarse:min-h-12"
              value={inlay.tile.pattern}
              data-testid="mix-rug-pattern"
              onChange={(e) => {
                const pattern = e.target.value as PatternType;
                patch({ inlay: { ...inlay, tile: { ...inlay.tile, pattern, ...(pattern === 'hexagon' ? { height: inlay.tile.width } : {}) } } });
              }}
            >
              {RUG_PATTERNS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-1.5">
            {(['center-tile', 'center-grout'] as const).map((a) => (
              <button key={a} className={`flex-1 ${btn(inlay.alignment === a)}`} aria-pressed={inlay.alignment === a} onClick={() => patch({ inlay: { ...inlay, alignment: a } })}>
                {a === 'center-tile' ? 'Tile in the middle' : 'Joint in the middle'}
              </button>
            ))}
          </div>
          <ProductRow tile={{ ...inlay.tile, grout }} label="Rug tile" />
          <button
            className={`w-full ${btn(Boolean(inlay.frame))}`}
            aria-pressed={Boolean(inlay.frame)}
            data-testid="mix-frame-toggle"
            onClick={() => patch({ inlay: { ...inlay, frame: inlay.frame ? undefined : { ...defaultBand(), width: imperial ? 6 * IN : 150, height: imperial ? 2 * IN : 50 } } })}
          >
            {inlay.frame ? '✓ Frame round the rug' : '+ Frame round the rug'}
          </button>
          {inlay.frame && <BandFields band={inlay.frame} grout={grout} onChange={(b) => patch({ inlay: { ...inlay, frame: { ...inlay.frame!, ...b } } })} />}
          {!laid.has('inlay') && settled && (
            <p className="text-[10px] text-amber-800" role="note">The rug is outside the floor — move it in.</p>
          )}
        </section>
      )}
    </div>
  );
}

/** A band's tile, rows, corners and look — shared by the border and the rug's frame. */
function BandFields({ band, grout, onChange }: { band: BandSpec | BorderSpec; grout: number; onChange: (b: Partial<BandSpec>) => void }) {
  const system = useTileFlowStore((s) => s.system);
  const presets = system === 'imperial' ? BORDER_PRESETS.imperial : BORDER_PRESETS.metric;
  const long = Math.max(band.width, band.height);
  const short = Math.min(band.width, band.height);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1">
        {presets.map((p) => {
          const on = Math.abs(long - p.w) < 0.5 && Math.abs(short - p.h) < 0.5;
          return (
            <button key={p.label} className={`font-mono ${btn(on)}`} aria-pressed={on} onClick={() => onChange({ width: p.w, height: p.h })}>
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="flex gap-1.5">
        <DimensionField label="Long" mm={long} {...tileDisplay(system)} onChangeMM={(w) => onChange({ width: w, height: short })} minMM={10} className="flex-1" title="The band tile's long side — laid along the wall" />
        <DimensionField label="Short" mm={short} {...tileDisplay(system)} onChangeMM={(h) => onChange({ width: long, height: h })} minMM={5} className="flex-1" title="The band tile's short side — across the band" />
      </div>
      <div className="flex items-center gap-1">
        <span className="w-10 shrink-0 text-[10px] font-semibold text-ink-muted">Rows</span>
        {[1, 2, 3, 4].map((n) => (
          <button key={n} className={`flex-1 ${btn(band.rows === n)}`} aria-pressed={band.rows === n} onClick={() => onChange({ rows: n })}>
            {n}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1">
        <span className="w-10 shrink-0 text-[10px] font-semibold text-ink-muted">Corners</span>
        {(['mitre', 'butt'] as const).map((c) => (
          <button
            key={c}
            className={`flex-1 ${btn(band.corners === c)}`}
            aria-pressed={band.corners === c}
            title={c === 'mitre' ? 'Cut at 45° where two walls meet' : 'One run goes through; the other stops square against it'}
            onClick={() => onChange({ corners: c })}
          >
            {c === 'mitre' ? 'Mitred' : 'Butt joint'}
          </button>
        ))}
      </div>
      <ProductRow tile={bandTile(band, grout)} label="Band tile" />
    </div>
  );
}

/** A region product's (or a baseboard tile's, 041) colour and box size (019, 012) — keyed by its size like every product. */
export function ProductRow({ tile, label }: { tile: { width: number; height: number; grout: number; pattern: PatternType }; label: string }) {
  const finishes = useTileFlowStore((s) => s.finishes);
  const setFinish = useTileFlowStore((s) => s.setFinish);
  const setLook = useTileFlowStore((s) => s.setLook);
  const look = useTileFlowStore((s) => s.look);
  const pkey = productKey(tile);
  const perBox = useTileFlowStore((s) => s.boxSizes[pkey]);
  const onSheets = useOrderStore((s) => !!s.sheets?.[pkey]);
  const setBoxSize = useTileFlowStore((s) => s.setBoxSize);
  const fieldKey = useTileFlowStore((s) => productKey(s.tileConfig));
  const key = finishKey(tile, 'floor');
  const f = resolveFinish(finishes, key);
  const [text, setText] = React.useState(perBox ? String(perBox) : '');
  React.useEffect(() => setText(perBox ? String(perBox) : ''), [perBox]);
  const commit = () => {
    if (text.trim() === '') return setBoxSize(pkey, null);
    const p = parseBoxSize(text, tile);
    if (p) setBoxSize(pkey, p.pieces);
    else setText(perBox ? String(perBox) : '');
  };
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1" data-testid={`mix-colour-${label === 'Rug tile' ? 'rug' : label === 'Its tile' ? 'base' : 'band'}`}>
        <span className="w-[60px] shrink-0 text-[10px] font-semibold text-ink-muted">{label}</span>
        {TILE_PALETTE.slice(0, 10).map((c) => {
          const on = c.hex.toUpperCase() === f.light.color.toUpperCase();
          return (
            <button
              key={c.hex}
              title={c.name}
              aria-label={`${label}: ${c.name}`}
              aria-pressed={on}
              onClick={() => {
                setFinish(key, { color: c.hex });
                if (look !== 'finish') setLook('finish');
              }}
              className={`h-5 w-5 rounded-sm border coarse:h-12 coarse:w-12 ${on ? 'border-accent ring-1 ring-accent' : 'border-black/20'}`}
              style={{ background: c.hex }}
            />
          );
        })}
      </div>
      {pkey === fieldKey && <p className="text-[10px] text-ink-muted">Same size as the field tile — it shares the field's colour and box size.</p>}
      <SheetField tile={tile} label={label} />
      {!onSheets && <div className="flex items-center rounded-lg border border-hairline bg-[#F7F6F3]">
        <span className="pl-2.5 pr-1.5 text-[10px] font-semibold text-ink-muted">Per box</span>
        <input
          type="text"
          aria-label={`${label} per box`}
          value={text}
          placeholder="optional"
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="w-full min-w-0 bg-transparent py-1.5 font-mono text-sm text-ink outline-none coarse:min-h-12 placeholder:font-sans placeholder:text-[11px]"
        />
        <span className="pr-2.5 text-[10px] text-ink-muted">pcs</span>
      </div>}
    </div>
  );
}

