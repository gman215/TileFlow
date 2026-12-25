import { useEffect, useMemo, useRef, useState } from 'react';
import type { SetOutOption, SetOutOptionsRequest, WorkerResponse } from '@tileflow/geometry';
import { activeMix, useTileFlowStore } from '../store/tileFlowStore';
import { workerFailed } from '../offline/updates';
import { allVariants, turnedTile, variantRoom, type SetOutVariant } from '../components/Guide/setout';

/**
 * 023 R3 — the set-out cards' layouts, worked out off the main thread (AC-3.4).
 *
 * Its own worker (the same `layout.worker.ts`), created on first use, so the
 * main pipeline's request bookkeeping is untouched. Asked only while a step
 * that shows the cards is on screen, 300 ms after the last change; an answer to
 * anything but the latest request is dropped. Never on the render path: the
 * canvas keeps its own worker and its 150 ms debounce.
 */
let worker: Worker | null = null;
let seq = 0;
const listeners = new Set<(r: WorkerResponse) => void>();

/** 025 — the wall check shares this worker: its answers go to every listener, each keeps its own ids. */
export function listenSetOut(l: (r: WorkerResponse) => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new Worker(new URL('../workers/layout.worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', (e: MessageEvent<WorkerResponse>) => listeners.forEach((l) => l(e.data)));
    worker.addEventListener('error', workerFailed);
  } catch {
    worker = null;
  }
  return worker;
}

export const SETOUT_DEBOUNCE_MS = 300;

export interface SetOutOptionsState {
  /** The cards and the extra variants (current, turned tile) */
  variants: SetOutVariant[];
  options: Map<string, SetOutOption>;
  /** True from a change until its answer arrives */
  computing: boolean;
  /** In a floor plan, free-standing walls listed first among the layout room's holes */
  islands: number;
  /** 039 — cut-outs from this number on are benches */
  until: number;
  /** The room shares one layout with a pattern group: no cards (AC-3.6) */
  grouped: boolean;
  failed: boolean;
}

export function useSetOutOptions(enabled: boolean): SetOutOptionsState {
  const baseRoom = useTileFlowStore((s) => s.room);
  // 017 — the field round a border or rug, as the main pipeline lays it.
  const mix = useTileFlowStore(activeMix);
  const room = useMemo(() => (mix && (mix.border || mix.inlay) ? { ...baseRoom, mix } : baseRoom), [baseRoom, mix]);
  const tile = useTileFlowStore((s) => s.tileConfig);
  const alignment = useTileFlowStore((s) => s.alignment);
  const config = useTileFlowStore((s) => s.optimizationConfig);
  const islands = useTileFlowStore((s) => {
    if (!s.plan || !s.activeRoomId) return 0;
    const pr = s.plan.rooms.find((r) => r.id === s.activeRoomId);
    const d = s.derived?.rooms.get(s.activeRoomId);
    return pr && d ? d.holes.length - pr.holes.length : 0;
  });
  // 039 — after the room's own cut-outs come its benches, which are the walls'.
  const until = useTileFlowStore((s) => (s.plan && s.activeRoomId ? s.derived?.rooms.get(s.activeRoomId)?.holes.length ?? 0 : Infinity));
  const grouped = useTileFlowStore((s) => Boolean(s.plan && s.plan.rooms.find((r) => r.id === s.activeRoomId)?.groupId));

  const variants = useMemo(() => allVariants(room, tile, alignment, islands, until), [room, tile, alignment, islands, until]);
  const [options, setOptions] = useState<Map<string, SetOutOption>>(new Map());
  const [computing, setComputing] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef<string | null>(null);

  useEffect(() => {
    const onMessage = (r: WorkerResponse) => {
      if (r.requestId !== latest.current) return;
      latest.current = null;
      setComputing(false);
      if (r.type === 'setout-options-result') {
        setOptions(new Map(r.options.map((o) => [o.id, o])));
        setFailed(false);
      } else if (r.type === 'error') {
        setFailed(true);
      }
    };
    listeners.add(onMessage);
    return () => {
      listeners.delete(onMessage);
    };
  }, []);

  useEffect(() => {
    // Whatever is in flight now answers a question nobody is asking any more.
    latest.current = null;
    if (!enabled || grouped) return;
    setComputing(true);
    const timer = setTimeout(() => {
      const w = getWorker();
      if (!w) {
        setComputing(false);
        setFailed(true);
        return;
      }
      const requestId = `setout::${++seq}`;
      latest.current = requestId;
      const turned = turnedTile(tile);
      const request: SetOutOptionsRequest = {
        type: 'setout-options',
        tileConfig: tile,
        optimizationConfig: config,
        variants: variants.map((v) => ({
          id: v.id,
          alignment: v.alignment,
          room: variantRoom(room, v.anchor),
          ...(v.turned && turned ? { tileConfig: turned } : {}),
        })),
        requestId,
      };
      w.postMessage(request);
    }, SETOUT_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [enabled, grouped, variants, room, tile, config]);

  return { variants, options, computing, islands, until, grouped, failed };
}
