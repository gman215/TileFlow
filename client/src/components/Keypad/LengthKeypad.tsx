import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useKeypadStore } from '../../store/keypadStore';
import { useSiteStore } from '../../store/siteStore';
import { FRACTIONS_COMMON, FRACTIONS_ODD, keypadKey, type KeypadKey } from '../../utils/keypad';
import { formatWithUnit, isImperialUnit, isLengthDisplay, parseFieldInput } from '../../utils/measurements';

/**
 * 018 R3 — the length keypad: feet, inches and sixteenths (or m / cm / mm) in
 * big keys, instead of a phone keyboard for `9 ft 2 3/4 in`. Opened by a
 * focused length field on a touch device; portalled to `body` so it works over
 * anything. Keys never take focus from the field (D9), so a laser meter or a
 * hardware keyboard keeps typing into it. While it is up the app shell is
 * shortened by its height (`--keypad-h`), so it covers nothing.
 */
export default function LengthKeypad() {
  const field = useKeypadStore((s) => s.field);
  const text = useKeypadStore((s) => s.text);
  const fresh = useKeypadStore((s) => s.fresh);
  const roundTo = useSiteStore((s) => s.roundTo);
  const meterUnit = useSiteStore((s) => s.meterUnit);
  const [odd, setOdd] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Publish the keypad's height so the shell above it shrinks (AC-3.6), then
  // bring the field into view in whatever scrolls it.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const el = box.current;
    if (!field || !el) {
      root.style.removeProperty('--keypad-h');
      return;
    }
    root.style.setProperty('--keypad-h', `${el.offsetHeight}px`);
    const t = window.setTimeout(() => field.input.scrollIntoView({ block: 'center', behavior: 'smooth' }), 260);
    return () => window.clearTimeout(t);
  }, [field]);
  useEffect(() => () => {
    document.documentElement.style.removeProperty('--keypad-h');
  }, []);

  if (!field) return null;
  const imperial = isImperialUnit(field.display.unit);
  const system = imperial ? 'imperial' : 'metric';
  const length = isLengthDisplay(field.display);
  const mm = parseFieldInput(text, field.display, { meterUnit, roundTo: length ? roundTo : undefined });

  const press = (key: KeypadKey) => {
    const next = keypadKey(fresh ? '' : text, key, system);
    useKeypadStore.setState({ text: next, fresh: false });
    field.setText(next);
  };
  // Keep focus in the field: a key must never become the focused element.
  const hold = (e: React.SyntheticEvent) => e.preventDefault();
  const key = (k: KeypadKey, label: React.ReactNode = k, extra = '') => (
    <button
      key={k}
      type="button"
      tabIndex={-1}
      onPointerDown={hold}
      onMouseDown={hold}
      onClick={() => press(k)}
      aria-label={k === 'back' ? 'Backspace' : undefined}
      className={`min-h-[52px] rounded-xl bg-white text-[19px] font-semibold text-ink shadow-sm active:bg-[#E6E4DF] ${extra}`}
    >
      {label}
    </button>
  );
  const action = (label: string, onClick: () => void, primary = false, testId?: string) => (
    <button
      type="button"
      tabIndex={-1}
      data-testid={testId}
      onPointerDown={hold}
      onMouseDown={hold}
      onClick={onClick}
      className={`min-h-14 flex-1 rounded-xl text-[17px] font-bold ${primary ? 'bg-ink text-white' : 'bg-white text-ink shadow-sm'}`}
    >
      {label}
    </button>
  );

  return createPortal(
    <div
      ref={box}
      role="group"
      aria-label={`Keypad — ${field.label}`}
      data-testid="keypad"
      onPointerDown={hold}
      onMouseDown={hold}
      className="fixed inset-x-0 bottom-0 z-[200] select-none border-t border-hairline bg-[#DCDAD4] px-2 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] text-ink"
    >
      <div className="mx-auto max-w-[520px] space-y-1.5">
        <div className="flex min-h-12 items-center gap-2 rounded-xl bg-white px-3" aria-live="polite">
          <span className="shrink-0 text-[13px] font-semibold text-ink-secondary">{field.label}</span>
          <span className={`min-w-0 flex-1 truncate text-right font-mono text-[19px] ${fresh ? 'text-ink-muted' : ''}`} data-testid="keypad-text">
            {text || ' '}
          </span>
          <span className="shrink-0 text-[12px] text-ink-muted" data-testid="keypad-value">
            {mm !== null ? `= ${formatWithUnit(mm, field.display)}` : ''}
          </span>
        </div>
        {imperial ? (
          <div className="grid grid-cols-8 gap-1">
            {(odd ? FRACTIONS_ODD : FRACTIONS_COMMON).map((f) => key(f as KeypadKey, f, 'text-[15px]'))}
            {odd && (
              <span className="flex items-center justify-center text-[12px] text-ink-muted">16ths</span>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1">{(['m', 'cm', 'mm'] as const).map((u) => key(u))}</div>
        )}
        <div className="grid grid-cols-4 gap-1">
          {key('7')}
          {key('8')}
          {key('9')}
          {imperial ? key('ft') : key('back', '⌫')}
          {key('4')}
          {key('5')}
          {key('6')}
          {imperial ? key('in') : key('clear', 'Clear', 'text-[15px]')}
          {key('1')}
          {key('2')}
          {key('3')}
          {imperial ? (
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={hold}
              onMouseDown={hold}
              onClick={() => setOdd((v) => !v)}
              aria-pressed={odd}
              className="min-h-[52px] rounded-xl bg-white text-[15px] font-semibold shadow-sm"
            >
              {odd ? '⅛ths' : '16ths'}
            </button>
          ) : (
            <span />
          )}
          {key('.', '.')}
          {key('0')}
          {imperial ? key('back', '⌫') : <span />}
          {imperial ? key('clear', 'Clear', 'text-[15px]') : <span />}
        </div>
        <div className="flex gap-1.5 pt-0.5">
          {field.actions
            ? field.actions.map((a) => (
                <React.Fragment key={a.label}>{action(a.label, () => a.run(text), a.primary, a.testId)}</React.Fragment>
              ))
            : (
              <>
                {action('Next', field.next)}
                {action('Done', field.done, true)}
              </>
            )}
        </div>
      </div>
    </div>,
    document.body
  );
}
