import React from 'react';
import { UNIT_LABELS, type Unit } from '@tileflow/geometry';
import {
  formatDisplayFromMM,
  isImperialUnit,
  isLengthDisplay,
  parseDisplayToMM,
  parseFieldInput,
  type ImperialFormat,
} from '../../utils/measurements';
import { TOUCH } from '../../utils/device';
import { nextLengthField, useKeypadStore, type KeypadAction } from '../../store/keypadStore';
import { useSiteStore } from '../../store/siteStore';

/** Default arrow-key step per unit, in mm. */
const DEFAULT_STEP_MM: Record<Unit, number> = {
  mm: 1,
  cm: 10,
  m: 100,
  inches: 25.4,
  feet: 25.4,
};

/**
 * Compact inspector-style dimension input:
 * inline label, unit suffix, commit on blur/Enter,
 * Esc to revert, ↑/↓ to nudge (Shift = ×10).
 *
 * Values are always communicated in mm; display follows the unit
 * and imperial format passed in by the parent panel.
 */
export default function DimensionField({
  label,
  mm,
  unit,
  imperialFormat,
  onChangeMM,
  minMM = 0,
  stepMM,
  placeholder,
  title,
  className = '',
  keypadLabel,
  keypadActions,
}: {
  label: string;
  /** 026 — null shows an empty field (a size still to give); its placeholder can say more. */
  mm: number | null;
  unit: Unit;
  imperialFormat: ImperialFormat;
  onChangeMM: (mm: number) => void;
  minMM?: number;
  stepMM?: number;
  placeholder?: string;
  title?: string;
  className?: string;
  /** 018 — what the keypad calls this field when the visible label is empty (a wall row). */
  keypadLabel?: string;
  /** 026 — keypad keys that replace Next / Done for this field. */
  keypadActions?: KeypadAction[];
}) {
  const formatted = mm === null ? '' : formatDisplayFromMM(mm, unit, imperialFormat);
  const [text, setText] = React.useState(formatted);

  React.useEffect(() => {
    setText(formatted);
  }, [formatted]);

  const commitMM = React.useCallback(
    (value: number) => {
      const clamped = Math.max(minMM, value);
      onChangeMM(clamped);
      setText(formatDisplayFromMM(clamped, unit, imperialFormat));
    },
    [minMM, onChangeMM, unit, imperialFormat]
  );

  // 018: what a field on site reads — keypad entries rounded (R3), a laser
  // meter's bare number in its unit (R4). With a mouse and the meter off this
  // is exactly `parseDisplayToMM`.
  const meterUnit = useSiteStore((s) => s.meterUnit);
  const roundTo = useSiteStore((s) => s.roundTo);
  const display = React.useMemo(() => ({ unit, imperialFormat }), [unit, imperialFormat]);
  const length = isLengthDisplay(display);
  const parse = React.useCallback(
    (raw: string) =>
      parseFieldInput(raw, display, {
        meterUnit,
        roundTo: length && (TOUCH || meterUnit !== 'off') ? roundTo : undefined,
      }),
    [display, meterUnit, roundTo, length]
  );

  const commit = React.useCallback(() => {
    // 033 — nothing typed: leaving the field must not write its rounded text back.
    if (text === formatted) return;
    const parsed = parse(text);
    if (parsed !== null) {
      commitMM(parsed);
    } else {
      setText(formatted);
    }
  }, [text, parse, commitMM, formatted]);

  const nudge = React.useCallback(
    (dir: 1 | -1, big: boolean) => {
      const step = (stepMM ?? DEFAULT_STEP_MM[unit]) * (big ? 10 : 1);
      const current = parseDisplayToMM(text, unit, imperialFormat) ?? mm ?? 0;
      commitMM(current + dir * step);
    },
    [stepMM, unit, text, imperialFormat, mm, commitMM]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // 018 R4 — a laser meter types a number then Enter (or Tab): commit and go
    // on to the next length, so a room is measured wall after wall without a
    // touch. The last field keeps focus. Off, Enter and Tab are as they were.
    if (meterUnit !== 'off' && (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey))) {
      e.preventDefault();
      commit();
      nextLengthField(e.currentTarget)?.focus();
      return;
    }
    if (e.key === 'Enter') {
      commit();
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      setText(formatted);
      e.currentTarget.blur();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      nudge(1, e.shiftKey);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      nudge(-1, e.shiftKey);
    }
  };

  // ─── 018 R3 — the keypad, on a touch device ───────────────────────────
  const id = React.useId();
  React.useEffect(() => useKeypadStore.getState().sync(id, text), [id, text]);
  React.useEffect(() => () => useKeypadStore.getState().release(id), [id]);
  const openKeypad = (el: HTMLInputElement) =>
    useKeypadStore.getState().open(
      {
        id,
        label: label || keypadLabel || title || 'Length',
        display,
        input: el,
        setText,
        next: () => {
          // Focus moving on commits this field (onBlur); the last one just commits.
          const after = nextLengthField(el);
          if (after) after.focus();
          else el.blur();
        },
        done: () => el.blur(),
        actions: keypadActions,
      },
      text
    );

  // Imperial formats embed "ft"/"in" in the text itself.
  const suffix = isImperialUnit(unit) ? null : UNIT_LABELS[unit];

  return (
    <div
      title={title}
      className={`flex items-center bg-[#F7F6F3] border border-hairline rounded-lg
                  focus-within:border-accent focus-within:ring-1 focus-within:ring-accent
                  transition-colors ${className}`}
    >
      <span className="pl-2.5 pr-1.5 text-[10px] font-semibold text-ink-muted select-none shrink-0">
        {label}
      </span>
      <input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          commit();
          useKeypadStore.getState().release(id);
        }}
        onKeyDown={handleKeyDown}
        onFocus={(e) => {
          // Selected, so a laser meter's number replaces the value (the keypad's
          // first key does the same).
          e.target.select();
          if (TOUCH) openKeypad(e.target);
        }}
        inputMode={TOUCH ? 'none' : undefined}
        aria-label={keypadLabel || label || title || undefined}
        data-length-field=""
        data-typed={text !== formatted || undefined}
        placeholder={placeholder}
        spellCheck={false}
        className="w-full min-w-0 bg-transparent py-1.5 font-mono text-sm text-ink outline-none"
      />
      {suffix && (
        <span className="pr-2.5 pl-1 text-[10px] text-ink-muted select-none shrink-0">
          {suffix}
        </span>
      )}
    </div>
  );
}
