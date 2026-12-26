import React from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { selectSurface, selectTile } from '../../store/tileTarget';
import { TILE_PALETTE, finishKey, groutSwatches, resolveFinish, type FinishPatch } from '../../utils/finish';
import { prepareTilePhoto } from '../../utils/finishImage';

/**
 * 019 R1, R2 — the tile's look: colour or photo (and the checkerboard's dark
 * tile), and the grout colour. Per product and surface, so the floor's 12 × 24
 * and the shower wall's 12 × 24 can differ (AC-1.5). Picking anything shows
 * the Finish look, since in Cuts a colour change has nothing to show.
 */
export default function FinishPanel() {
  const tile = useTileFlowStore(selectTile);
  const onWall = useTileFlowStore(selectSurface) === 'wall';
  const key = finishKey(tile, onWall ? 'wall' : 'floor');
  const finishes = useTileFlowStore((s) => s.finishes);
  const setFinish = useTileFlowStore((s) => s.setFinish);
  const look = useTileFlowStore((s) => s.look);
  const setLook = useTileFlowStore((s) => s.setLook);
  const f = resolveFinish(finishes, key);
  const chosen = finishes.tiles[key];
  const checker = tile.pattern === 'checkerboard';
  const [error, setError] = React.useState<string | null>(null);

  const patch = (p: FinishPatch) => {
    setFinish(key, p);
    if (look !== 'finish') setLook('finish');
  };
  const swatches = groutSwatches(f.light.color);
  const groutChoices: { id: string; label: string; hex: string; title: string }[] = [
    { id: 'match', label: 'Match', hex: swatches.match, title: 'Grout that blends into the tile' },
    { id: 'mid', label: 'Mid grey', hex: swatches.mid, title: 'A neutral grey — hides dirt, suits most tiles' },
    { id: 'contrast', label: 'Contrast', hex: swatches.contrast, title: 'Grout that outlines every tile' },
  ];

  return (
    <div className="space-y-2 border-t border-hairline pt-2.5" data-testid="finish-panel">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-ink">Look</span>
        <span className="text-[10px] text-ink-muted">{onWall ? 'this size on walls' : 'this size on floors'}</span>
      </div>

      <LookRow
        label={checker ? 'Light tiles' : 'Tile'}
        testid="look-tile"
        color={f.light.color}
        image={f.light.image}
        onColor={(c) => patch({ color: c })}
        onPhoto={async (file) => {
          setError(null);
          try {
            const p = await prepareTilePhoto(file);
            patch({ texture: p.dataUrl, color: p.average });
          } catch (e) {
            setError(e instanceof Error ? e.message : 'That photo could not be used.');
          }
        }}
        onRemove={() => patch({ texture: null })}
      />
      {checker && (
        <LookRow
          label="Dark tiles"
          testid="look-tile2"
          color={f.dark.color}
          image={f.dark.image}
          onColor={(c) => patch({ color2: c })}
          onPhoto={async (file) => {
            setError(null);
            try {
              const p = await prepareTilePhoto(file);
              patch({ texture2: p.dataUrl, color2: p.average });
            } catch (e) {
              setError(e instanceof Error ? e.message : 'That photo could not be used.');
            }
          }}
          onRemove={() => patch({ texture2: null })}
        />
      )}
      {error && (
        <p className="px-1 text-[10px] text-red-700" role="alert" data-testid="look-error">
          {error}
        </p>
      )}

      {/* Grout colour: the three quick choices retail visualizers offer, and any colour (AC-2.1) */}
      <div className="space-y-1" data-testid="look-grout">
        <span className="text-[10px] font-semibold text-ink-muted">Grout colour</span>
        <div className="flex items-center gap-1">
          {groutChoices.map((g) => {
            const on = f.grout.toUpperCase() === g.hex.toUpperCase();
            return (
              <button
                key={g.id}
                onClick={() => patch({ grout: g.hex })}
                title={g.title}
                aria-pressed={on}
                data-grout={g.id}
                className={`seg flex items-center gap-1 px-1.5 py-1 text-[10px] ${on ? 'seg-active' : 'seg-idle'}`}
              >
                <span className="h-3 w-3 rounded-sm border border-black/20" style={{ background: g.hex }} />
                {g.label}
              </button>
            );
          })}
          <ColourInput value={f.grout} onChange={(c) => patch({ grout: c })} label="Pick a grout colour" testid="grout-picker" />
        </div>
      </div>

      <p className="text-[10px] leading-snug text-ink-muted" data-testid="look-caveat">
        Colours on screen are a guide, not an exact match — check a real tile and grout sample before
        ordering.
        {chosen && (
          <>
            {' '}
            <button className="underline hover:text-ink" onClick={() => setFinish(key, null)}>
              Reset look
            </button>
          </>
        )}
      </p>
    </div>
  );
}

function LookRow({
  label,
  testid,
  color,
  image,
  onColor,
  onPhoto,
  onRemove,
}: {
  label: string;
  testid: string;
  color: string;
  image?: string;
  onColor: (hex: string) => void;
  onPhoto: (file: File) => void;
  onRemove: () => void;
}) {
  const fileRef = React.useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-1" data-testid={testid}>
      <div className="flex items-center gap-1.5">
        <span className="w-[68px] shrink-0 text-[10px] font-semibold text-ink-muted">{label}</span>
        <ColourInput value={color} onChange={onColor} label={`${label} colour`} testid={`${testid}-picker`} />
        {image ? (
          <>
            <img src={image} alt={`${label} photo`} className="h-6 w-6 rounded border border-hairline object-cover" data-testid={`${testid}-photo`} />
            <button className="text-[10px] text-ink-muted underline hover:text-ink" onClick={onRemove}>
              Remove photo
            </button>
          </>
        ) : (
          <button
            className="seg seg-idle px-1.5 py-0.5 text-[10px]"
            onClick={() => fileRef.current?.click()}
            title="Use a photo of the tile — it is shrunk in your browser and kept with the project"
          >
            Photo…
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          data-testid={`${testid}-file`}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onPhoto(file);
          }}
        />
      </div>
      <div className="flex flex-wrap gap-1 pl-[74px]">
        {TILE_PALETTE.map((c) => (
          <button
            key={c.hex}
            title={c.name}
            aria-label={c.name}
            aria-pressed={c.hex.toUpperCase() === color.toUpperCase()}
            onClick={() => onColor(c.hex)}
            className={`h-4 w-4 rounded-sm border ${c.hex.toUpperCase() === color.toUpperCase() ? 'border-accent ring-1 ring-accent' : 'border-black/20'}`}
            style={{ background: c.hex }}
          />
        ))}
      </div>
    </div>
  );
}

/** A swatch that opens the browser's own colour picker. */
export function ColourInput({ value, onChange, label, testid }: { value: string; onChange: (hex: string) => void; label: string; testid: string }) {
  return (
    <label className="relative inline-flex h-6 w-8 cursor-pointer coarse:h-12 coarse:w-12 items-center justify-center rounded border border-hairline" style={{ background: value }} title={label}>
      <input
        type="color"
        aria-label={label}
        data-testid={testid}
        value={value.toLowerCase()}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </label>
  );
}
