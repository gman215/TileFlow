import { useEffect, useRef, useCallback } from 'react';
import type {
  WorkerRequest,
  WorkerResponse,
  Room,
  TileConfig,
  OptimizationConfig,
  AlignmentMode,
  Plan,
  DerivedFloors,
  LayoutResult,
} from '@tileflow/geometry';
import { toLayoutRoom, groupFrame, resolveRun } from '@tileflow/geometry';
import { workerFailed } from '../offline/updates';
import { useTileFlowStore, layoutRoom } from '../store/tileFlowStore';
import { settingsOf } from '../store/planHelpers';

let requestCounter = 0;

/** 044 — the tiles are laid the same over heating: turning it on or moving a keep-out is not a new layout. */
const unheated = ({ heat: _heat, ...room }: Room): Room => room;

/** The single-room pipeline's key; plan jobs are keyed by room or group id. */
const SINGLE = 'single';
const keyOf = (requestId: string) => requestId.slice(0, requestId.lastIndexOf('::'));

/**
 * One unit of layout work in a plan: a room on its own, or a pattern group.
 * `fingerprint` is everything that affects the result, so an edit dispatches
 * only the jobs whose inputs actually changed (008 AC-7.5).
 */
interface PlanJob {
  key: string;
  fingerprint: string;
  roomIds: string[];
  build: (requestId: string, fast: boolean) => WorkerRequest;
}

function planJobs(
  plan: Plan,
  derived: DerivedFloors,
  base: OptimizationConfig,
  roomLayouts: Record<string, LayoutResult>
): { jobs: PlanJob[]; idle: string[] } {
  const jobs: PlanJob[] = [];
  const idle: string[] = [];
  const grouped = new Set<string>();

  for (const g of plan.groups) {
    const members = g.roomIds
      .map((id) => {
        const room = plan.rooms.find((r) => r.id === id);
        const d = derived.rooms.get(id);
        const lr = room && d ? toLayoutRoom(d, room) : null;
        return lr ? { roomId: id, room: unheated(lr.room), origin: lr.origin } : null;
      })
      .filter((m): m is NonNullable<typeof m> => m !== null);
    g.roomIds.forEach((id) => grouped.add(id));
    g.roomIds.filter((id) => !members.some((m) => m.roomId === id)).forEach((id) => idle.push(id));
    const frame = groupFrame(plan, g, derived.rooms);
    if (members.length === 0 || !frame) continue;

    const optimizationConfig = { ...base, weights: g.weights };
    const inputs = { members, tileConfig: g.tileConfig, optimizationConfig, alignment: g.alignment, frame };
    jobs.push({
      key: `group:${g.id}`,
      fingerprint: JSON.stringify(inputs),
      roomIds: members.map((m) => m.roomId),
      build: (requestId, fast) => {
        const prev = roomLayouts[members[0].roomId];
        return {
          type: 'optimize-group',
          ...inputs,
          offset: fast && prev ? { x: prev.offsetX, y: prev.offsetY } : undefined,
          requestId,
        };
      },
    });
  }

  for (const room of plan.rooms) {
    if (grouped.has(room.id)) continue;
    const d = derived.rooms.get(room.id);
    const laid = d ? toLayoutRoom(d, room) : null;
    const lr = laid && { ...laid, room: unheated(laid.room) };
    if (!lr) {
      idle.push(room.id);
      continue;
    }
    const s = settingsOf(plan, room);
    const optimizationConfig = { ...base, weights: s.weights };
    jobs.push({
      key: room.id,
      fingerprint: JSON.stringify([lr.room, s]),
      roomIds: [room.id],
      build: (requestId, fast) => {
        const prev = roomLayouts[room.id];
        return fast && prev
          ? {
              type: 'compute-layout',
              room: lr.room,
              tileConfig: s.tileConfig,
              optimizationConfig,
              offset: { x: prev.offsetX, y: prev.offsetY },
              requestId,
            }
          : {
              type: 'optimize',
              room: lr.room,
              tileConfig: s.tileConfig,
              optimizationConfig,
              alignment: s.alignment,
              requestId,
            };
      },
    });
  }

  return { jobs, idle };
}

/**
 * Hook that manages the layout Web Worker lifecycle.
 *
 * Automatically dispatches optimization requests when
 * room/tile/optimization config changes, with debouncing.
 */
export function useLayoutWorker() {
  const workerRef = useRef<Worker | null>(null);
  /** Latest request per job key; anything older is stale and dropped */
  const latestRequestIdRef = useRef<Map<string, string>>(new Map());
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout>>();
  /** Plan mode: the inputs each job was last dispatched with */
  const fingerprintsRef = useRef<Map<string, string>>(new Map());

  const setLayout = useTileFlowStore((s) => s.setLayout);
  const setRoomLayouts = useTileFlowStore((s) => s.setRoomLayouts);
  const setIsComputing = useTileFlowStore((s) => s.setIsComputing);
  const setRunLayout = useTileFlowStore((s) => s.setRunLayout);
  /** 014: the inputs each wall run was last laid with */
  const runPrintsRef = useRef<Map<string, string>>(new Map());

  // Initialize worker
  useEffect(() => {
    const worker = new Worker(
      new URL('../workers/layout.worker.ts', import.meta.url),
      { type: 'module' }
    );

    worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;

      // Ignore stale responses
      const key = keyOf(response.requestId);
      if (latestRequestIdRef.current.get(key) !== response.requestId) return;
      latestRequestIdRef.current.delete(key);
      const settled = latestRequestIdRef.current.size === 0;

      if (response.type === 'error') {
        console.error('Layout worker failed:', response.message);
        // Forget the inputs so the next edit retries this job.
        fingerprintsRef.current.delete(key);
        if (key.startsWith('run:')) runPrintsRef.current.delete(key.slice(4));
        if (settled) setIsComputing(false);
      } else if (response.type === 'run-result') {
        setRunLayout(response.layout.runId, response.layout);
        if (!settled) setIsComputing(true);
      } else if (response.type === 'group-result') {
        setRoomLayouts(
          Object.fromEntries(response.results.map((r) => [r.roomId, r.result])),
          response.computeTimeMs
        );
        if (!settled) setIsComputing(true);
      } else if (response.type === 'setout-options-result' || response.type === 'run-options-result') {
        // 023's set-out cards and 025's wall check ask their own worker; this one never sends them.
      } else if (key === SINGLE) {
        setLayout(response.result, response.computeTimeMs);
      } else {
        setRoomLayouts({ [key]: response.result }, response.computeTimeMs);
        if (!settled) setIsComputing(true);
      }
    });

    worker.addEventListener('error', (err) => {
      console.error('Layout worker error:', err);
      workerFailed(err);
      setIsComputing(false);
    });

    workerRef.current = worker;

    // Project loads replace the result maps, even when the new inputs match
    // the previous project. Its queued work and completed-job cache expire together.
    const resetJobs = () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      latestRequestIdRef.current.clear();
      fingerprintsRef.current.clear();
      runPrintsRef.current.clear();
    };
    const unsubscribe = useTileFlowStore.subscribe((s) => s.viewEpoch, () => {
      resetJobs();
      setIsComputing(false);
    });

    return () => {
      unsubscribe();
      resetJobs();
      worker.terminate();
      workerRef.current = null;
    };
  }, [setLayout, setRoomLayouts, setIsComputing, setRunLayout]);

  // Dispatch a computation request
  const dispatch = useCallback(
    (
      room: Room,
      tileConfig: TileConfig,
      optimizationConfig: OptimizationConfig,
      alignment: AlignmentMode
    ) => {
      if (!workerRef.current || useTileFlowStore.getState().plan) return;

      const requestId = `${SINGLE}::${++requestCounter}`;
      latestRequestIdRef.current.set(SINGLE, requestId);
      setIsComputing(true);

      // While a corner is being dragged, keep the last offset and just re-clip
      // — the full search runs again the moment the drag ends.
      const { interacting, layout } = useTileFlowStore.getState();
      const request: WorkerRequest =
        interacting && layout
          ? {
              type: 'compute-layout',
              room,
              tileConfig,
              optimizationConfig,
              offset: { x: layout.offsetX, y: layout.offsetY },
              requestId,
            }
          : {
              type: 'optimize',
              room,
              tileConfig,
              optimizationConfig,
              alignment,
              requestId,
            };

      workerRef.current.postMessage(request);
    },
    [setIsComputing]
  );

  /** Plan mode: dispatch every job whose inputs changed since last time. */
  const dispatchPlan = useCallback(() => {
    const worker = workerRef.current;
    const { plan, derived, interacting, optimizationConfig, roomLayouts } =
      useTileFlowStore.getState();
    if (!worker || !plan || !derived) return;

    const { jobs, idle } = planJobs(plan, derived, optimizationConfig, roomLayouts);
    const live = new Set(jobs.map((j) => j.key));

    // Rooms with nothing to tile (not enclosed, redundant) lose their layout.
    const cleared = Object.fromEntries(
      idle.filter((id) => id in roomLayouts).map((id) => [id, null])
    );
    if (Object.keys(cleared).length > 0) setRoomLayouts(cleared, 0);
    for (const key of [...fingerprintsRef.current.keys()]) {
      if (!live.has(key)) fingerprintsRef.current.delete(key);
    }

    let sent = 0;
    for (const job of jobs) {
      // Mid-drag results are provisional, so they never count as "done": the
      // fingerprint is only kept for a full search.
      const fp = `${job.fingerprint}|${interacting}`;
      if (fingerprintsRef.current.get(job.key) === fp) continue;
      fingerprintsRef.current.set(job.key, fp);
      const requestId = `${job.key}::${++requestCounter}`;
      latestRequestIdRef.current.set(job.key, requestId);
      worker.postMessage(job.build(requestId, interacting));
      sent++;
    }
    if (sent > 0) setIsComputing(true);
  }, [setIsComputing, setRoomLayouts]);

  /**
   * 014: lay every wall run whose inputs changed. Runs are independent of the
   * floor, so they have their own fingerprints and never wait on it — and an
   * edit to one run lays only that run (AC-8.3).
   */
  const dispatchRuns = useCallback(() => {
    const worker = workerRef.current;
    const { wallRuns, optimizationConfig, runLayouts, plan, derived } = useTileFlowStore.getState();
    if (!worker) return;
    const live = new Set(wallRuns.map((r) => r.id));
    for (const id of [...runPrintsRef.current.keys()]) {
      if (!live.has(id)) runPrintsRef.current.delete(id);
    }
    for (const id of Object.keys(runLayouts)) if (!live.has(id)) setRunLayout(id, null);
    let sent = 0;
    for (const stored of wallRuns) {
      // Linked panels read from the plan (R5): the worker lays a plain run, and a
      // moved window or wall changes the fingerprint, so the run is laid again.
      const run = resolveRun(stored, plan, derived).run;
      // The run's own weights; the search budget is the app's.
      const config = { ...optimizationConfig, weights: run.weights };
      const fp = JSON.stringify([run, config]);
      if (runPrintsRef.current.get(run.id) === fp) continue;
      runPrintsRef.current.set(run.id, fp);
      const key = `run:${run.id}`;
      const requestId = `${key}::${++requestCounter}`;
      latestRequestIdRef.current.set(key, requestId);
      worker.postMessage({ type: 'layout-run', run, optimizationConfig: config, requestId } satisfies WorkerRequest);
      sent++;
    }
    if (sent > 0) setIsComputing(true);
  }, [setIsComputing, setRunLayout]);

  // Debounced dispatch — called when config changes
  const debouncedDispatch = useCallback(
    (
      room: Room,
      tileConfig: TileConfig,
      optimizationConfig: OptimizationConfig,
      alignment: AlignmentMode,
      delay = 100
    ) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        dispatch(room, tileConfig, optimizationConfig, alignment);
      }, delay);
    },
    [dispatch]
  );

  // Drop any dispatch still queued when the hook goes away.
  useEffect(
    () => () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    },
    []
  );

  // Auto-recompute when store values change. `interacting` is included so
  // that letting go of a corner re-runs the full search.
  useEffect(() => {
    const unsub = useTileFlowStore.subscribe(
      (state) => ({
        viewEpoch: state.viewEpoch,
        inPlan: Boolean(state.plan),
        // 017 — with the border and rug attached (single room)
        room: unheated(layoutRoom(state)),
        tileConfig: state.tileConfig,
        optimizationConfig: state.optimizationConfig,
        alignment: state.alignment,
        interacting: state.interacting,
      }),
      ({ room, tileConfig, optimizationConfig, alignment, interacting }) => {
        // In a plan the per-room pipeline below owns the worker.
        if (useTileFlowStore.getState().plan) return;
        debouncedDispatch(
          room,
          tileConfig,
          optimizationConfig,
          alignment,
          interacting ? 40 : 150
        );
      },
      { equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b) }
    );

    return unsub;
  }, [debouncedDispatch]);

  // Plan mode: re-dispatch changed rooms whenever the plan or its derivation
  // changes. Same debounce as the single-room path.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = useTileFlowStore.subscribe(
      (state) => ({ plan: state.plan, derived: state.derived, interacting: state.interacting }),
      ({ plan, interacting }) => {
        if (!plan) {
          fingerprintsRef.current.clear();
          return;
        }
        if (timer) clearTimeout(timer);
        timer = setTimeout(dispatchPlan, interacting ? 40 : 150);
      },
      { equalityFn: (a, b) => a.plan === b.plan && a.derived === b.derived && a.interacting === b.interacting }
    );
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [dispatchPlan]);

  // Wall runs: same debounce as the floor (shorter while a feature is dragged).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = useTileFlowStore.subscribe(
      (state) => ({ viewEpoch: state.viewEpoch, runs: state.wallRuns, derived: state.derived, interacting: state.interacting }),
      ({ interacting }) => {
        // Mid-drag, throttle rather than debounce: mouse moves come faster
        // than 40 ms, and a timer reset on every one would never fire — the
        // wall would only re-lay once the drag stopped (AC-8.3).
        if (interacting && timer) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = undefined;
          dispatchRuns();
        }, interacting ? 40 : 150);
      },
      { equalityFn: (a, b) => a.viewEpoch === b.viewEpoch && a.runs === b.runs && a.derived === b.derived && a.interacting === b.interacting }
    );
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [dispatchRuns]);

  // Trigger initial computation
  useEffect(() => {
    const st = useTileFlowStore.getState();
    const { plan, tileConfig, optimizationConfig, alignment } = st;
    if (plan) dispatchPlan();
    else dispatch(unheated(layoutRoom(st)), tileConfig, optimizationConfig, alignment);
    dispatchRuns();
  }, [dispatch, dispatchPlan, dispatchRuns]);

  return { dispatch, debouncedDispatch };
}
