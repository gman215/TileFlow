import { layoutStair, type StairFlight } from '@tileflow/geometry';
import { stairLayout } from '../../store/stairs';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { selectActiveStair } from '../../store/tileTarget';
import type { Tone } from '../../utils/guide';
import { sideText, stairHeadline, stairRows } from '../../utils/stairText';

const DOT: Record<Tone, string> = { good: 'bg-green-600', warn: 'bg-amber-500', bad: 'bg-red-600' };

/** 042 — step 5 for stairs: what the cuts are like, and the other set-out where it avoids thin ones. */
export default function StairCheck() {
  const f = useTileFlowStore(selectActiveStair);
  const system = useTileFlowStore((s) => s.system);
  const setStair = useTileFlowStore((s) => s.setStair);
  if (!f) return null;
  const rows = stairRows(f, stairLayout(f), system);
  const head = stairHeadline(rows);
  // Back on the middle, the better of the two, if that is what cures it.
  const better: StairFlight = { ...f, align: 'auto', shift: undefined };
  const fixed = sideText(layoutStair(better), system);
  return (
    <section className="space-y-2 px-4 py-4" aria-label="Stairs check" data-testid="stair-check">
      <div className={`text-[14px] font-semibold ${head.tone === 'good' ? 'text-green-700' : 'text-amber-800'}`} data-testid="check-headline">
        {head.text}
      </div>
      <div className="text-[11px] text-ink-muted">For {f.name}. Every step is the same, so a thin piece is on all of them.</div>
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={i} className="text-[12px] leading-snug text-ink" data-testid={`check-${r.id}`}>
            <div className="flex items-start gap-2">
              <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${DOT[r.tone]}`} aria-hidden />
              <span>{r.text}</span>
            </div>
            {r.id === 'side' && r.tone !== 'good' &&
              (fixed.tone === 'good' ? (
                <button onClick={() => setStair(f.id, { align: 'auto', shift: undefined })} className="ml-4 mt-1 block rounded-lg border border-hairline bg-white px-2.5 py-1.5 text-left text-[11px] hover:bg-[#F7F6F3] coarse:min-h-12" data-testid="fix-stair-side">
                  <span className="font-semibold text-ink">Try “Widest side cuts”</span>
                  <span className="block text-green-700">{fixed.text}</span>
                </button>
              ) : (
                <p className="ml-4 mt-1 text-[11px] text-ink-muted">Neither a tile nor a joint in the middle avoids them. Try turning the tile, or another size.</p>
              ))}
            {(r.id === 'back' || r.id === 'foot') && r.tone !== 'good' && <p className="ml-4 mt-1 text-[11px] text-ink-muted">It is at the inside corner, where it shows least. Turning the tile or another size avoids it.</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
