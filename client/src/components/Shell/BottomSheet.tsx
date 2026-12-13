import React, { useEffect, useRef, useState } from 'react';
import { sheetStops, snapSheet } from '../../utils/sheet';
import { useSheetStore } from './sheetStore';

/**
 * 018 R1 / D3 — the phone's controls: a sheet over the canvas that rests closed,
 * at ~30 % or at ~90 % of the space between the top bar and the tools bar. The
 * handle follows the finger and snaps on release (a fling goes one step);
 * tapping it steps up, and from the top back down. The canvas behind keeps its
 * size, so the layout does not refit as the sheet moves.
 */
export default function BottomSheet({
  stop,
  onStop,
  children,
}: {
  stop: number;
  onStop: (i: number) => void;
  children: React.ReactNode;
}) {
  const area = useRef<HTMLDivElement>(null);
  const [areaH, setAreaH] = useState(0);
  const [dragH, setDragH] = useState<number | null>(null);
  const drag = useRef<{ y0: number; h0: number; t: number; y: number; v: number; moved: boolean } | null>(null);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver((e) => setAreaH(e[0].contentRect.height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const stops = sheetStops(areaH);
  const height = dragH ?? stops[stop] ?? 0;

  // 028 R1 — the notes over the stage move above the sheet's top.
  useEffect(() => {
    useSheetStore.setState({ height, area: areaH });
  }, [height, areaH]);
  useEffect(() => () => useSheetStore.setState({ height: 0, area: 0 }), []);

  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y0: e.clientY, h0: height, t: e.timeStamp, y: e.clientY, v: 0, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dt = Math.max(1, e.timeStamp - d.t);
    // Upward is a taller sheet: positive velocity.
    d.v = (d.y - e.clientY) / dt;
    d.t = e.timeStamp;
    d.y = e.clientY;
    if (Math.abs(e.clientY - d.y0) > 6) d.moved = true;
    if (d.moved) setDragH(Math.max(0, Math.min(areaH, d.h0 + (d.y0 - e.clientY))));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!d) return;
    if (!d.moved) {
      // A tap: one step up, and from the top back to the middle.
      onStop(stop >= stops.length - 1 ? 1 : stop + 1);
    } else {
      onStop(snapSheet(dragH ?? height, d.v, stops));
    }
    setDragH(null);
  };

  const open = height > 0;
  return (
    // The area the sheet may cover: the canvas, between the bars. Clicks pass through it.
    <div ref={area} className="pointer-events-none absolute inset-0 z-[45]" data-testid="sheet-area">
      <section
        aria-label="Controls"
        data-testid="bottom-sheet"
        data-stop={stop}
        className={`pointer-events-auto absolute inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_-8px_30px_rgba(0,0,0,.35)] ${
          dragH === null ? 'transition-[height] duration-200 ease-out' : ''
        } ${open ? '' : 'invisible'}`}
        style={{ height }}
      >
        <div
          role="button"
          tabIndex={0}
          aria-label="Resize controls"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') onStop(Math.min(stops.length - 1, stop + 1));
            if (e.key === 'ArrowDown') onStop(Math.max(0, stop - 1));
          }}
          className="flex h-12 shrink-0 cursor-grab touch-none items-center justify-center"
          data-testid="sheet-handle"
        >
          <span className="h-1.5 w-12 rounded-full bg-ink/25" />
        </div>
        <div className="flex-1 divide-y divide-divider overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
          {children}
        </div>
      </section>
    </div>
  );
}
