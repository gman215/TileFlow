import { STRIP_KINDS, stripsOf, type StripKind } from '@tileflow/geometry';
import { MAX_STRIPS } from '../../store/strips';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { doorName, STRIP_HELP, STRIP_NAMES, stripLength } from '../../utils/strips';
import DimensionField from './DimensionField';

const SELECT = 'w-full rounded border border-hairline bg-[#F7F6F3] px-2 py-1.5 text-[12px] text-ink coarse:min-h-12';
const BUTTON = 'seg seg-idle px-2 py-1.5 text-[11px] coarse:min-h-12 coarse:min-w-12 coarse:px-3';
const muted = 'text-[10px] leading-snug text-ink-muted';

/** The strip of one plan door: none, or which. */
export function DoorStripSelect({ openingId, label }: { openingId: string; label: string }) {
  const strip = useTileFlowStore((s) => s.strips.find((x) => x.openingId === openingId));
  const { addStrip, setStrip, deleteStrip } = useTileFlowStore.getState();
  return (
    <select
      className={SELECT}
      aria-label={label}
      value={strip?.kind ?? ''}
      onChange={(e) => {
        const kind = e.target.value as StripKind | '';
        if (!kind) strip && deleteStrip(strip.id);
        else if (strip) setStrip(strip.id, { kind });
        else addStrip({ openingId, kind });
      }}
    >
      <option value="">No strip</option>
      {STRIP_KINDS.map((k) => <option key={k} value={k}>{STRIP_NAMES[k]}</option>)}
    </select>
  );
}

/**
 * 045 — the strips where the tile ends at a doorway. On a plan each door is
 * listed; without one, or for a doorway the plan has not, a width is typed.
 */
export default function DoorStripsPanel() {
  const plan = useTileFlowStore((s) => s.plan);
  const derived = useTileFlowStore((s) => s.derived);
  const strips = useTileFlowStore((s) => s.strips);
  const system = useTileFlowStore((s) => s.system);
  const { addStrip, setStrip, deleteStrip } = useTileFlowStore.getState();
  const imperial = system === 'imperial';
  const doors = (plan?.openings ?? []).filter((o) => o.kind !== 'window');
  const typed = strips.filter((s) => s.openingId === undefined);
  const inUse = new Set(stripsOf(strips, plan).map((s) => s.kind));

  const length = (id: string, mm: number, name: string) => (
    <DimensionField
      label=""
      keypadLabel={`${name}: strip length`}
      title="Strip length: measure between the door jambs"
      mm={mm}
      unit={imperial ? 'inches' : 'mm'}
      imperialFormat={imperial ? 'fraction-inches' : 'decimal'}
      minMM={100}
      onChangeMM={(v) => setStrip(id, { length: v })}
      className="w-28 shrink-0 coarse:[&_input]:min-h-12"
    />
  );

  return (
    <section className="space-y-2 px-4 py-4" aria-label="Doorway strips" data-testid="door-strips">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="section-header">Doorway strips</h3>
          <p className={`mt-0.5 ${muted}`}>The strip that finishes the tile’s edge where another floor starts.</p>
        </div>
        <button className={`shrink-0 ${BUTTON}`} data-testid="strip-add" disabled={strips.length >= MAX_STRIPS} onClick={() => addStrip({ length: imperial ? 32 * 25.4 : 800 })}>
          + Doorway
        </button>
      </div>
      {doors.map((o) => {
        const strip = strips.find((s) => s.openingId === o.id);
        const name = doorName({ plan, derived }, o);
        return (
          <div key={o.id} className="space-y-1" data-testid="strip-door">
            <div className="text-[11px] text-ink">
              {name} <span className="text-ink-muted">· opening {stripLength(o.roughWidth, system)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1"><DoorStripSelect openingId={o.id} label={`Strip at ${name}`} /></div>
              {strip && length(strip.id, strip.length ?? o.roughWidth, name)}
            </div>
            {strip?.length !== undefined && (
              <button className="text-[11px] text-ink-muted underline coarse:min-h-12" onClick={() => setStrip(strip.id, { length: undefined })}>
                Use the opening’s width
              </button>
            )}
          </div>
        );
      })}
      {typed.map((s, i) => (
        <div key={s.id} className="flex items-center gap-1.5" data-testid="strip-row">
          <select className={`min-w-0 flex-1 ${SELECT}`} aria-label={`Strip at doorway ${i + 1}`} value={s.kind} onChange={(e) => setStrip(s.id, { kind: e.target.value as StripKind })}>
            {STRIP_KINDS.map((k) => <option key={k} value={k}>{STRIP_NAMES[k]}</option>)}
          </select>
          {length(s.id, s.length!, `Doorway ${i + 1}`)}
          <button className={BUTTON} aria-label={`Remove doorway ${i + 1}`} onClick={() => deleteStrip(s.id)}>×</button>
        </div>
      ))}
      {STRIP_KINDS.filter((k) => inUse.has(k)).map((k) => (
        <p key={k} className={muted}><b>{STRIP_NAMES[k]}.</b> {STRIP_HELP[k]}</p>
      ))}
      {inUse.size > 0 && (
        <p className={muted}>
          Measure between the door jambs{doors.length > 0 && '; the opening in the plan is a little wider'}. What to buy is in Materials.{typed.length > 0 && (plan ? ' A doorway added by its width is counted there, but not drawn or on a room’s sheet.' : ' It is counted there, not drawn.')}
        </p>
      )}
    </section>
  );
}
