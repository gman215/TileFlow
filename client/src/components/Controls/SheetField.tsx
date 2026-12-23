import React from 'react';
import { MAX_SHEET_PIECES, MAX_SHEETS_PER_BOX, sheetArea, sheetPieces, sheetsFit, SHEET_SIDE_MM, smallTile, suggestSheet, type SheetSetting, type TileConfig } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useOrderStore } from '../../store/orderStore';
import { productKey } from '../../utils/boxes';
import { formatArea, formatDisplayFromMM, parseFieldInput, tileDisplay, type FieldDisplay } from '../../utils/measurements';

/** Text that is stored on blur or Enter; a value it refuses goes back to what was there. */
function Text({ label, shown, onCommit, placeholder, className }: { label: string; shown: string; onCommit: (text: string) => unknown; placeholder?: string; className: string }) {
  const [text, setText] = React.useState(shown);
  React.useEffect(() => setText(shown), [shown]);
  return (
    <input
      type="text"
      aria-label={label}
      value={text}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => {
        onCommit(text.trim());
        // What is stored, or what was: a new value arrives with `shown`.
        setText(shown);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      className={`min-w-0 rounded border border-hairline bg-white px-1.5 py-1 font-mono text-[12px] text-ink outline-none focus:border-accent coarse:min-h-12 ${className}`}
    />
  );
}

/** "12 x 12", "300 × 300": two sides in the tile's units. Null when it is not a sheet's size. */
function parseSize(text: string, d: FieldDisplay): { width: number; height: number } | null {
  const [a, b, ...rest] = text.split(/\s*[x×]\s*/i);
  if (!a || !b || rest.length) return null;
  // Metric sheets are quoted in mm as often as cm: a bare 100 or more is mm.
  const side = (t: string) => (d.unit === 'cm' && /^\d+(\.\d+)?$/.test(t.trim()) && Number(t) >= 100 ? Number(t) : parseFieldInput(t, d));
  const width = side(a);
  const height = side(b);
  const ok = (n: number | null): n is number => n !== null && n >= SHEET_SIDE_MM.min && n <= SHEET_SIDE_MM.max;
  return ok(width) && ok(height) ? { width, height } : null;
}

/**
 * 035 — "sold on sheets" for a tile product: pieces on a sheet, its size, and
 * sheets in a box. Suggested for small tile, never on until it is ticked.
 */
export default function SheetField({ tile, label = 'Tile' }: { tile: TileConfig; label?: string }) {
  const key = productKey(tile);
  const sheet = useOrderStore((s) => s.sheets?.[key]);
  const setSheet = useOrderStore((s) => s.setSheet);
  const system = useTileFlowStore((s) => s.system);
  const perBox = useTileFlowStore((s) => s.boxSizes[key]);
  const [note, setNote] = React.useState<string | null>(null);
  React.useEffect(() => setNote(null), [key]);
  if (!sheetsFit(tile) || (!sheet && !smallTile(tile))) return null;

  const d = tileDisplay(system);
  const len = (mm: number) => formatDisplayFromMM(mm, d.unit, d.imperialFormat);
  const size = (s: SheetSetting) => (s.width && s.height ? `${len(s.width).replace(/ in$/, '')} × ${len(s.height)}` : '');
  const start = suggestSheet(tile, system);
  const put = (p: Partial<SheetSetting>, said: string | null = null) => {
    setSheet(key, { ...sheet!, ...p });
    setNote(said);
    return true;
  };
  const whole = (text: string, max: number) => (/^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= max ? Number(text) : null);
  // The two figures should describe one sheet; well apart, one of them is wrong.
  const apart = sheet?.width ? sheetArea(tile, { pieces: sheet.pieces }) / sheetArea(tile, sheet) : 1;

  return (
    <div className="space-y-1.5 rounded-lg border border-hairline bg-[#F7F6F3] px-2.5 py-1.5" data-testid="sheet-field">
      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-ink coarse:min-h-12">
        <input
          type="checkbox"
          checked={!!sheet}
          aria-label={`${label} sold on sheets`}
          onChange={(e) => {
            // A box size already typed in pieces carries over when it is whole sheets.
            const boxed = perBox && perBox % start.pieces === 0 ? { perBox: perBox / start.pieces } : {};
            setSheet(key, e.target.checked ? { ...start, ...boxed } : null);
            setNote(null);
          }}
        />
        Sold on sheets
        {!sheet && <span className="text-[10px] text-ink-muted">— small tile often is</span>}
      </label>
      {sheet && (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-ink-muted">
            <span className="flex items-center gap-1">
              <Text
                label={`${label} pieces per sheet`}
                shown={String(sheet.pieces)}
                className="w-12"
                onCommit={(t) => {
                  const pieces = whole(t, MAX_SHEET_PIECES);
                  return pieces === null ? false : pieces === sheet.pieces || put({ pieces });
                }}
              />
              pcs
            </span>
            <span className="flex items-center gap-1">
              on
              <Text
                label={`${label} sheet size`}
                shown={size(sheet)}
                placeholder={system === 'imperial' ? '12 × 12' : '30 × 30'}
                className="w-28"
                onCommit={(t) => {
                  if (t === size(sheet)) return true;
                  if (t === '') return put({ width: undefined, height: undefined }, 'Size worked out from the pieces.');
                  const s = parseSize(t, d);
                  if (!s) {
                    setNote(`Two sides, such as ${len(start.width!)} × ${len(start.height!)}`);
                    return false;
                  }
                  const pieces = sheetPieces(tile, s.width, s.height);
                  return put({ ...s, pieces }, `${pieces} pieces worked out — count them on the sheet.`);
                }}
              />
              {system === 'metric' && d.unit}
            </span>
            <span className="flex items-center gap-1">
              <Text
                label={`${label} sheets per box`}
                shown={sheet.perBox ? String(sheet.perBox) : ''}
                placeholder="–"
                className="w-10"
                onCommit={(t) => {
                  if (t === '') return put({ perBox: undefined });
                  const n = whole(t, MAX_SHEETS_PER_BOX);
                  return n === null ? false : put({ perBox: n });
                }}
              />
              sheets/box
            </span>
          </div>
          <p className="text-[10px] leading-snug text-ink-muted" data-testid="sheet-note">
            {note ?? `A sheet covers ${formatArea(sheetArea(tile, sheet), system)}. Check both figures against the product.`}
          </p>
          {(apart > 1.3 || apart < 0.77) && (
            <p className="rounded bg-amber-50 px-1.5 py-1 text-[10px] leading-snug text-amber-800">
              {sheet.pieces} pieces with this joint cover {formatArea(sheetArea(tile, { pieces: sheet.pieces }), system)}, not {formatArea(sheetArea(tile, sheet), system)}. Check the pieces and the size.
            </p>
          )}
        </>
      )}
    </div>
  );
}
