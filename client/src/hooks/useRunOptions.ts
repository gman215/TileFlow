import { useEffect, useMemo, useRef, useState } from 'react';
import type { RunOption, RunOptionsRequest, RunVariant, WallRun, WorkerResponse } from '@tileflow/geometry';
import { applyRunChange, runVariants } from '@tileflow/geometry';
import { useTileFlowStore } from '../store/tileFlowStore';
import { useResolvedActiveRun } from '../store/tileTarget';
import { usualGrouts } from '../utils/runCheck';
import { getWorker, listenSetOut, SETOUT_DEBOUNCE_MS } from './useSetOutOptions';

/**
 * 025 R2 — the open wall run laid once per variant (and once as it is), off
 * the main thread in 023's set-out worker. Asked only while step 4 or 5 shows a
 * run, 300 ms after the last change; an answer to anything but the latest
 * request is dropped. Never on the render path.
 */
let seq = 0;

export interface RunOptionsState {
  /** The resolved run (linked walls take the plan's widths) and the stored one the changes go to */
  run: WallRun | null;
  storedId: string | null;
  variants: RunVariant[];
  /** The latest answer — possibly for the settings before the last change while `computing` */
  options: Map<string, RunOption>;
  /** The run as it is, laid in the same batch as the variants; only when the answer is for the run on screen */
  current: RunOption | undefined;
  /** The answer is for the run on screen: fixes may be chosen from it */
  fresh: boolean;
  computing: boolean;
  failed: boolean;
}

export function useRunOptions(enabled: boolean): RunOptionsState {
  const resolved = useResolvedActiveRun();
  const run = resolved?.run ?? null;
  const storedId = resolved?.stored.id ?? null;
  const base = useTileFlowStore((s) => s.optimizationConfig);
  const system = useTileFlowStore((s) => s.system);
  const variants = useMemo(() => (run ? runVariants(run, { grouts: usualGrouts(system) }) : []), [run, system]);
  const [options, setOptions] = useState<Map<string, RunOption>>(new Map());
  const [computing, setComputing] = useState(false);
  const [failed, setFailed] = useState(false);
  const latest = useRef<string | null>(null);
  // Answers for another run's settings must not show against this one.
  const fingerprint = useMemo(() => (run ? JSON.stringify([run, base, system]) : null), [run, base, system]);
  const answered = useRef<string | null>(null);

  useEffect(
    () =>
      listenSetOut((r: WorkerResponse) => {
        if (r.requestId !== latest.current) return;
        latest.current = null;
        setComputing(false);
        if (r.type === 'run-options-result') {
          setOptions(new Map(r.options.map((o) => [o.id, o])));
          setFailed(false);
        } else if (r.type === 'error') {
          setOptions(new Map());
          setFailed(true);
        }
      }),
    []
  );

  useEffect(() => {
    // Whatever is in flight now answers a question nobody is asking any more.
    latest.current = null;
    if (!enabled || !run) {
      setComputing(false);
      return;
    }
    setComputing(true);
    const timer = setTimeout(() => {
      const w = getWorker();
      if (!w) {
        setComputing(false);
        setFailed(true);
        return;
      }
      const requestId = `run-options::${++seq}`;
      latest.current = requestId;
      answered.current = fingerprint;
      const request: RunOptionsRequest = {
        type: 'run-options',
        // The run's own weights, the app's search budget — as the main pipeline lays it.
        optimizationConfig: { ...base, weights: run.weights },
        variants: [{ id: 'current', run }, ...variants.map((v) => ({ id: v.id, run: applyRunChange(run, v.change) }))],
        requestId,
      };
      w.postMessage(request);
    }, SETOUT_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [enabled, run, variants, base, fingerprint]);

  const fresh = !computing && answered.current === fingerprint;
  return {
    run,
    storedId,
    variants,
    options,
    current: fresh ? options.get('current') : undefined,
    fresh,
    computing,
    failed,
  };
}
