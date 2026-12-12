import { BUFFER_MAX } from '../../utils/order';

/**
 * 015 AC-1.2 — the order's overage, chosen where the order is read. Auto is the
 * pattern's default (or a pre-015 project's 10 %); a number overrides it for
 * this room or run only. Changing it never re-lays the tiles (AC-1.6).
 */
export default function BufferControl({
  pct,
  override,
  auto,
  onChange,
  label = 'Order overage',
}: {
  pct: number;
  override?: number;
  auto: number;
  onChange: (pct: number | null) => void;
  label?: string;
}) {
  return (
    <select
      aria-label={label}
      title="Extra tile on top of what is laid, for breakage, offcuts and the dye lot. Auto follows the pattern."
      value={override === undefined ? 'auto' : String(override)}
      onChange={(e) => onChange(e.target.value === 'auto' ? null : Number(e.target.value))}
      data-testid="buffer-control"
      data-pct={pct}
      className="cursor-pointer rounded border border-white/15 bg-transparent px-0.5 text-[11px] text-white/85 hover:bg-white/10 focus:outline-none focus:ring-1 focus:ring-white/40 [&>option]:bg-[#242321]"
    >
      <option value="auto">{auto} % auto</option>
      {Array.from({ length: BUFFER_MAX + 1 }, (_, n) => (
        <option key={n} value={n}>
          {n} %
        </option>
      ))}
    </select>
  );
}
