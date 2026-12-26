import React from 'react';
import { DEFAULT_NICHE_DEPTH, DEFAULT_SHELF_THICKNESS, MAX_SHELVES, MM_PER_INCH, shelfHeights, type NicheInterior, type PatternType, type TileConfig, type WallFeature, type WallRun } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { withInterior } from '../../store/wallRuns';
import { formatArea, groutDisplay, tileDisplay, type FieldDisplay } from '../../utils/measurements';
import { finishKey, resolveFinish, type FinishPatch } from '../../utils/finish';
import { parseBoxSize, productKey } from '../../utils/boxes';
import { useOrderStore } from '../../store/orderStore';
import DimensionField from './DimensionField';
import SheetField from './SheetField';
import { ColourInput } from './FinishPanel';
import InfoTip from './InfoTip';

/** Patterns that suit something this small; the engine lays any. */
export const NICHE_PATTERNS: [PatternType, string][] = [
  ['grid', 'Grid'],
  ['checkerboard', 'Checkerboard'],
  ['offset-1/2', '½ offset'],
  ['offset-1/3', '⅓ offset'],
  ['herringbone', 'Herringbone'],
  ['basketweave', 'Basketweave'],
  ['hexagon', 'Hexagon'],
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * 032 R1 — a niche's inside: whether it is tiled, how deep it is, its shelves
 * and its tile. A niche from before 032 says it is not tiled, one click away.
 */
export default function NicheInside({ run, feature: f, display }: { run: WallRun; feature: WallFeature; display: FieldDisplay }) {
  const updateFeature = useTileFlowStore((s) => s.updateFeature);
  const system = useTileFlowStore((s) => s.system);
  const laid = useTileFlowStore((s) => s.runLayouts[run.id]?.interiors?.find((n) => n.featureId === f.id));
  const imperial = system === 'imperial';
  const inside = f.interior;
  const on = inside?.tiled ?? false;
  const set = (patch: Partial<NicheInterior>) => updateFeature(run.id, f.id, { interior: withInterior(f, patch) });
  const field = (label: string, mm: number, change: (mm: number) => void, title: string) => (
    <DimensionField label={label} mm={mm} unit={display.unit} imperialFormat={display.imperialFormat} onChangeMM={change} title={title} />
  );
  const shelves = inside?.shelves ?? [];
  const thickness = inside?.shelfThickness ?? (imperial ? 0.75 * MM_PER_INCH : DEFAULT_SHELF_THICKNESS);
  const mosaic = (): TileConfig => (imperial ? { width: 2 * MM_PER_INCH, height: 2 * MM_PER_INCH, grout: MM_PER_INCH / 8, pattern: 'grid' } : { width: 50, height: 50, grout: 3, pattern: 'grid' });
  const seg = (active: boolean) => `seg flex-1 px-1.5 py-0.5 text-[10px] coarse:min-h-12 ${active ? 'seg-active' : 'seg-idle'}`;

  return (
    <div className="space-y-1 border-t border-hairline pt-1" data-testid="niche-inside">
      <label className="flex items-center gap-1.5 text-[11px] text-ink-secondary coarse:min-h-12">
        <input type="checkbox" checked={on} onChange={(e) => set({ tiled: e.target.checked })} data-testid="niche-tiled" />
        <span>Tile the inside</span>
        <InfoTip text="Counts the back, sides, top and sill. Slope the sill and any shelf so water runs off toward the drain (ANSI A108.01)." />
      </label>
      {!on && (
        <p className="text-[10px] leading-snug text-ink-muted" data-testid="niche-off">
          The inside is not laid out, counted or ordered.
        </p>
      )}
      {on && (
        <>
          {field('Depth', inside?.depth ?? DEFAULT_NICHE_DEPTH, (mm) => set({ depth: clamp(mm, 10, 1000) }), 'From the wall’s face to the niche’s back')}
          <div className="flex items-center gap-1" role="group" aria-label="Shelves">
            <span className="w-12 shrink-0 text-[10px] font-semibold text-ink-muted">Shelves</span>
            {Array.from({ length: MAX_SHELVES + 1 }, (_, n) => (
              <button
                key={n}
                aria-pressed={shelves.length === n}
                aria-label={n === 0 ? 'No shelves' : `${n} ${n === 1 ? 'shelf' : 'shelves'}`}
                onClick={() => n !== shelves.length && set({ shelves: shelfHeights(n, f.height, thickness), ...(n ? { shelfThickness: thickness } : {}) })}
                className={seg(shelves.length === n)}
              >
                {n}
              </button>
            ))}
          </div>
          {shelves.length > 0 && (
            <div className="grid grid-cols-2 gap-1">
              {shelves.map((y, i) => (
                <React.Fragment key={i}>
                  {field(`↑${i + 1}`, y, (mm) => set({ shelves: shelves.map((v, k) => (k === i ? clamp(mm, 0, 20_000) : v)).sort((a, b) => a - b) }), `Underside of shelf ${i + 1} above the niche’s bottom`)}
                </React.Fragment>
              ))}
              {field('Thick', thickness, (mm) => set({ shelfThickness: clamp(mm, 1, 200) }), 'Finished thickness of a shelf')}
            </div>
          )}
          <div className="flex gap-1" role="group" aria-label="Tile inside the niche">
            <button aria-pressed={!inside?.tile} onClick={() => inside?.tile && set({ tile: undefined })} className={seg(!inside?.tile)}>
              Wall tile
            </button>
            <button aria-pressed={Boolean(inside?.tile)} onClick={() => !inside?.tile && set({ tile: mosaic() })} className={seg(Boolean(inside?.tile))} data-testid="niche-own-tile">
              Its own tile
            </button>
          </div>
          {inside?.tile && <OwnTile what="niche" patterns={NICHE_PATTERNS} tile={inside.tile} runTile={run.tileConfig} onChange={(tile) => set({ tile })} />}
          {laid && (
            <p className="text-[10px] leading-snug text-ink-muted" data-testid="niche-figures">
              {laid.total.fullTileCount + laid.total.cutTileCount} tiles, {formatArea(laid.total.roomArea, system)}. {laid.ownTile ? 'Centred on the back.' : 'Joints carry on from the wall.'}
            </p>
          )}
          {laid?.issues.map((m) => (
            <p key={m} className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800" data-testid="niche-issue">
              {m}.
            </p>
          ))}
        </>
      )}
    </div>
  );
}

/** What a tile of its own is on; a curb (039) is the floor's kind of surface, the rest are the walls'. */
type OwnKind = 'niche' | 'band' | 'bench' | 'curb' | 'cap';

/** A tile of its own beside the walls' or floor's — a niche's, the band's (038), a bench's or curb's (039): size, joint, pattern, box and look. */
export function OwnTile({ what, patterns, tile, runTile, onChange }: { what: OwnKind; patterns: [PatternType, string][]; tile: TileConfig; runTile: TileConfig; onChange: (t: TileConfig) => void }) {
  const system = useTileFlowStore((s) => s.system);
  const finishes = useTileFlowStore((s) => s.finishes);
  const setFinish = useTileFlowStore((s) => s.setFinish);
  const look = useTileFlowStore((s) => s.look);
  const setLook = useTileFlowStore((s) => s.setLook);
  const setBoxSize = useTileFlowStore((s) => s.setBoxSize);
  const product = productKey(tile);
  const perBox = useTileFlowStore((s) => s.boxSizes[product]);
  const onSheets = useOrderStore((s) => !!s.sheets?.[product]);
  const [box, setBox] = React.useState(perBox ? String(perBox) : '');
  React.useEffect(() => setBox(perBox ? String(perBox) : ''), [perBox, product]);
  const commitBox = () => {
    if (!box.trim()) return setBoxSize(product, null);
    const p = parseBoxSize(box, tile);
    if (p) setBoxSize(product, p.pieces);
    else setBox(perBox ? String(perBox) : '');
  };
  const key = finishKey(tile, what === 'curb' ? 'floor' : 'wall');
  const f = resolveFinish(finishes, key);
  const paint = (p: FinishPatch) => {
    setFinish(key, p);
    if (look !== 'finish') setLook('finish');
  };
  const d = tileDisplay(system);
  const g = groutDisplay(system);
  const one = tile.pattern === 'hexagon';
  return (
    <div className="space-y-1" data-testid={`${what}-tile`}>
      <div className="grid grid-cols-2 gap-1">
        <DimensionField label={one ? 'Flats' : 'W'} mm={tile.width} unit={d.unit} imperialFormat={d.imperialFormat} minMM={10} onChangeMM={(mm) => onChange({ ...tile, width: mm, ...(one ? { height: mm } : {}) })} className="coarse:[&_input]:min-h-12" title={one ? 'Across the flats' : 'Tile width'} />
        {!one && <DimensionField label="H" mm={tile.height} unit={d.unit} imperialFormat={d.imperialFormat} minMM={10} onChangeMM={(mm) => onChange({ ...tile, height: mm })} className="coarse:[&_input]:min-h-12" title="Tile height" />}
        <DimensionField label="Joint" mm={tile.grout} unit={g.unit} imperialFormat={g.imperialFormat} onChangeMM={(mm) => onChange({ ...tile, grout: clamp(mm, 0, 100) })} className="coarse:[&_input]:min-h-12" title="Grout joint; a mosaic’s is fixed by its sheet" />
        <select
          aria-label={what === 'niche' ? 'Pattern inside the niche' : `Pattern of the ${what}`}
          className="input-field w-full py-0.5 text-[11px] coarse:min-h-12"
          value={tile.pattern}
          onChange={(e) => {
            const pattern = e.target.value as PatternType;
            onChange({ ...tile, pattern, ...(pattern === 'hexagon' ? { height: tile.width } : {}) });
          }}
        >
          {patterns.map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-ink-muted">
        Colour <ColourInput value={f.light.color} onChange={(c) => paint({ color: c })} label={`Colour of the ${what}’s tile`} testid={`${what}-colour`} />
        {tile.pattern === 'checkerboard' && <ColourInput value={f.dark.color} onChange={(c) => paint({ color2: c })} label={`Colour of the ${what}’s dark tile`} testid={`${what}-colour2`} />}
        Grout <ColourInput value={f.grout} onChange={(c) => paint({ grout: c })} label={`Grout colour in the ${what}`} testid={`${what}-grout`} />
        {!onSheets && <label className="ml-auto flex items-center gap-1">
          Per box
          <input className="input-field w-16 py-0.5 text-[11px] coarse:min-h-12" value={box} placeholder="pcs" onChange={(e) => setBox(e.target.value)} onBlur={commitBox} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} title="Pieces, or an area such as 10 ft²" />
        </label>}
      </div>
      <SheetField tile={tile} label={`${what[0].toUpperCase()}${what.slice(1)} tile`} />
      {product === productKey(runTile) && <p className="text-[10px] leading-snug text-ink-muted">The same size as the {what === 'curb' ? 'floor' : 'wall'}’s tile, so they share a colour and a box size.</p>}
    </div>
  );
}
