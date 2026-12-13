import React, { useEffect, useMemo, useRef, useState } from 'react';
import { summarizeShape, rectShape, type AxisCheck } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useAiAvailability } from '../../hooks/useAiAvailability';
import { ai } from '../../api/ai';
import { downscaleToJpeg } from '../../utils/image';
import { formatArea, formatDisplayFromMM, roomDisplay } from '../../utils/measurements';
import {
  reviewSketch,
  rowsFromSketch,
  sketchFromResponse,
  type RowFlag,
  type SketchDir,
  type SketchRow,
} from '../../utils/sketch';
import { messageFor } from './PlanUpload';
import DimensionField from '../Controls/DimensionField';
import OutlinePreview from '../Controls/OutlinePreview';

const ARROW: Record<SketchDir, string> = { right: '→', down: '↓', left: '←', up: '↑', angled: '↗' };
const WAY: Record<SketchDir, string> = { right: 'right', down: 'down', left: 'left', up: 'up', angled: 'on a slant' };

interface Reading {
  rows: SketchRow[];
  notes: string;
  demoMode: boolean;
  photo: string;
}

/**
 * 026 R1–R3 — measure a room from a photo of the installer's own sketch.
 *
 * The model transcribes the walls and the sizes as written; this screen parses
 * each size, lets the user correct every one of them next to the photo, and
 * asks the engine whether the walls close. Nothing is applied until **Use these
 * sizes** — and that is enabled only when the engine can build the room.
 */
export default function SketchUpload({ onTypeInstead }: { onTypeInstead: () => void }) {
  const system = useTileFlowStore((s) => s.system);
  const setRoomShape = useTileFlowStore((s) => s.setRoomShape);
  const { configured, loading, reason } = useAiAvailability();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [applied, setApplied] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const aliveRef = useRef(true);
  const photoRef = useRef<string | null>(null);

  const setPhoto = (url: string | null) => {
    if (photoRef.current) URL.revokeObjectURL(photoRef.current);
    photoRef.current = url;
  };

  // Leaving the panel aborts a request in flight and frees the photo (AC-2.7).
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      abortRef.current?.abort();
      setPhoto(null);
    };
  }, []);

  const display = roomDisplay(system);
  const fmt = (mm: number) => formatDisplayFromMM(mm, display.unit, display.imperialFormat);
  const review = useMemo(() => (reading ? reviewSketch(reading.rows) : null), [reading]);

  async function handleFile(file: File) {
    setError(null);
    setRejected(null);
    setApplied(null);
    setReading(null);
    setPhoto(null);
    setBusy(true);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const image = await downscaleToJpeg(file);
      const body = await ai.roomFromSketch(
        { imageBase64: image.base64, mimeType: image.mimeType, system },
        controller.signal
      );
      if (!aliveRef.current || controller.signal.aborted) return;
      const dto = sketchFromResponse(body);
      if (!dto) {
        setError(messageFor(null, 'sketch'));
        return;
      }
      if (!dto.isSketch || dto.walls.length < 3) {
        setRejected(dto.notes || 'That photo does not look like a sketch with sizes on it.');
        return;
      }
      const url = URL.createObjectURL(file);
      setPhoto(url);
      setReading({ rows: rowsFromSketch(dto.walls, system), notes: dto.notes, demoMode: Boolean(dto.demoMode), photo: url });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (!aliveRef.current) return;
      setError(messageFor(err, 'sketch'));
    } finally {
      if (aliveRef.current && abortRef.current === controller) setBusy(false);
    }
  }

  function cancel() {
    abortRef.current?.abort();
    setBusy(false);
  }

  function discard() {
    setReading(null);
    setPhoto(null);
  }

  // Leaving a field commits it; only a changed size counts as the user's own.
  function edit(i: number, mm: number) {
    setReading((r) => {
      if (!r) return r;
      const row = r.rows[i];
      if (row.mm !== null && Math.abs(row.mm - mm) < 0.5) return r;
      return { ...r, rows: r.rows.map((x, j) => (j === i ? { ...x, mm, edited: true } : x)) };
    });
  }

  function apply() {
    const plan = review?.apply;
    if (!plan) return;
    if (plan.kind === 'rect') {
      // One undo step back to the room as it was, then the two sizes.
      setRoomShape(undefined);
      const s = useTileFlowStore.getState();
      s.setRoomWidthMM(plan.width);
      s.setRoomHeightMM(plan.height);
      setApplied(`Room set to ${fmt(plan.width)} × ${fmt(plan.height)}.`);
    } else {
      setRoomShape(plan.shape);
      setApplied(`Room outline set from your sketch — ${plan.shape.boundary.vertices.length} walls.`);
    }
    discard();
  }

  const unavailable = !loading && !configured;

  return (
    <div className="space-y-2" data-testid="sketch-upload">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        data-testid="sketch-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleFile(file);
        }}
      />

      {!reading && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy || loading || unavailable}
          data-testid="sketch-button"
          className="w-full rounded-lg border border-hairline bg-white px-2.5 py-2 text-left transition-colors
                     hover:bg-[#F7F6F3] disabled:cursor-not-allowed disabled:opacity-60 coarse:min-h-12"
        >
          <div className="text-[12px] font-semibold text-ink">
            {busy ? 'Reading your sketch…' : '📷 Measure from a sketch photo'}
          </div>
          <div className="text-[11px] text-ink-muted">
            Photograph your paper sketch with the sizes written on it — you check every size before it is used.
          </div>
        </button>
      )}

      {busy && (
        <button type="button" onClick={cancel} className="text-[11px] text-ink-muted underline coarse:min-h-12">
          Cancel
        </button>
      )}

      {/* AC-3.1 — say why, once, and offer the way that always works. */}
      {unavailable && (
        <div className="rounded-lg bg-[#F0EFEB] px-2.5 py-2 text-[11px] text-ink-secondary" data-testid="sketch-unavailable">
          Reading a sketch needs the AI connection. {reason}{' '}
          <button
            type="button"
            onClick={onTypeInstead}
            className="font-semibold text-ink underline coarse:min-h-12"
            data-testid="sketch-type-instead"
          >
            Type the sizes instead
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-red-50 px-2.5 py-2 text-[11px] text-red-700" data-testid="sketch-error">
          {error}
        </div>
      )}

      {rejected && (
        <div className="rounded-lg bg-[#F0EFEB] px-2.5 py-2 text-[11px] text-ink-secondary" data-testid="sketch-rejected">
          {rejected}{' '}
          <button type="button" onClick={onTypeInstead} className="font-semibold text-ink underline coarse:min-h-12">
            Type the sizes instead
          </button>
        </div>
      )}

      {applied && (
        <div className="rounded-lg bg-green-50 px-2.5 py-2 text-[11px] text-green-800" data-testid="sketch-applied">
          {applied} Undo puts the room back.
        </div>
      )}

      {reading && review && (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 p-2" data-testid="sketch-confirm">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-ink">Check the sizes</span>
            {reading.demoMode && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">demo mode</span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <img
              src={reading.photo}
              alt="Your sketch"
              className="max-h-48 w-full rounded-lg border border-hairline bg-white object-contain"
            />
            <OutlinePreview
              points={review.outline?.polygon?.vertices ?? []}
              closed
              className="max-h-48 min-h-[96px] w-full"
              label={review.outline?.ok ? 'The room these sizes make' : 'Not closed yet'}
            />
          </div>
          {reading.notes && <p className="text-[10px] italic text-ink-secondary">{reading.notes}</p>}

          <ol className="space-y-1">
            {reading.rows.map((row, i) => (
              <SketchField
                key={i}
                i={i}
                row={row}
                flags={review.flags[i]}
                inferred={review.outline?.inferred[i] ? review.outline.lengths[i] : null}
                display={display}
                fmt={fmt}
                onChange={(mm) => edit(i, mm)}
              />
            ))}
          </ol>

          <Closure review={review} fmt={fmt} system={system} />

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={apply}
              disabled={!review.apply}
              data-testid="sketch-apply"
              className="btn-primary flex-1 px-2 py-1.5 text-[12px] disabled:cursor-not-allowed disabled:opacity-50 coarse:min-h-12"
            >
              Use these sizes
            </button>
            <button type="button" onClick={discard} className="seg seg-idle flex-1 px-2 py-1.5 text-[12px] coarse:min-h-12" data-testid="sketch-discard">
              Discard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const FLAG_TEXT: Record<RowFlag, string> = {
  unsure: 'hard to read — check it',
  unparsed: 'could not read this size',
  assumed: '',
  missing: 'needs a length',
  inferred: '',
  mismatch: "doesn't add up",
};

function SketchField({
  i,
  row,
  flags,
  inferred,
  display,
  fmt,
  onChange,
}: {
  i: number;
  row: SketchRow;
  flags: RowFlag[];
  inferred: number | null;
  display: ReturnType<typeof roomDisplay>;
  fmt: (mm: number) => string;
  onChange: (mm: number) => void;
}) {
  const warn = flags.some((f) => f === 'unsure' || f === 'unparsed' || f === 'missing' || f === 'mismatch');
  const notes = flags
    .map((f) =>
      f === 'assumed' ? `no unit written — read as ${row.assumed}` : f === 'inferred' && inferred !== null ? `worked out from the other walls: ${fmt(inferred)}` : FLAG_TEXT[f]
    )
    .filter(Boolean);
  return (
    <li
      className={`rounded-md px-1.5 py-1 ${warn ? 'bg-amber-100' : 'bg-white/70'}`}
      data-testid={`sketch-row-${i}`}
      data-flags={flags.join(' ')}
    >
      <div className="flex items-center gap-1.5">
        <span className="w-12 shrink-0 font-mono text-[11px] text-ink-muted" title={`Wall ${i + 1} runs ${WAY[row.dir]} on the sketch`}>
          W{i + 1} {ARROW[row.dir]}
        </span>
        <DimensionField
          label=""
          keypadLabel={`W${i + 1} ${ARROW[row.dir]}`}
          mm={row.mm}
          unit={display.unit}
          imperialFormat={display.imperialFormat}
          onChangeMM={onChange}
          minMM={10}
          placeholder={inferred !== null ? fmt(inferred) : 'length'}
          className="flex-1"
          title={`Wall ${i + 1}`}
        />
        <span className="w-14 shrink-0 truncate text-right font-mono text-[10px] text-ink-muted" title="As written on the sketch">
          {row.label ?? '—'}
        </span>
      </div>
      {notes.length > 0 && (
        <div className={`mt-0.5 pl-[3.4rem] text-[10px] ${warn ? 'font-medium text-amber-900' : 'text-ink-muted'}`}>
          {notes.join(' · ')}
        </div>
      )}
    </li>
  );
}

function Closure({
  review,
  fmt,
  system,
}: {
  review: NonNullable<ReturnType<typeof reviewSketch>>;
  fmt: (mm: number) => string;
  system: 'imperial' | 'metric';
}) {
  if (review.angled) {
    return (
      <div className="rounded-lg bg-red-50 px-2.5 py-2 text-[11px] text-red-700" data-testid="sketch-closure">
        A wall on the sketch is on a slant, and a slanted room cannot be built from lengths alone. Use
        “Have a floor-plan photo? Let AI read it” under Room shape, or draw the room.
      </div>
    );
  }
  const o = review.outline!;
  if (o.ok && review.apply) {
    const shape = review.apply.kind === 'rect' ? rectShape(review.apply.width, review.apply.height) : review.apply.shape;
    const s = summarizeShape(shape);
    return (
      <div className="rounded-lg bg-green-50 px-2.5 py-2 text-[11px] text-green-800" data-testid="sketch-closure">
        The walls close. {s.wallCount} walls · {formatArea(s.area, system)} · perimeter {fmt(s.perimeter)}
      </div>
    );
  }
  const axisLine = (a: AxisCheck, fwd: string, back: string) =>
    a.status === 'mismatch'
      ? `Walls going ${fwd} total ${fmt(a.forward)}; going ${back} ${fmt(a.back)} — ${fmt(Math.abs(a.forward - a.back))} out.`
      : a.status === 'impossible'
      ? `The walls going ${fwd} and ${back} cannot close with the wall left blank.`
      : null;
  const lines = [axisLine(o.x, 'right', 'left'), axisLine(o.y, 'down', 'up')].filter(Boolean);
  return (
    <div className="rounded-lg bg-red-50 px-2.5 py-2 text-[11px] text-red-700" data-testid="sketch-closure">
      {lines.length ? lines.map((l) => <div key={l}>{l}</div>) : o.problem?.message}
    </div>
  );
}
