/**
 * Layout Web Worker — runs inside Vite's worker pipeline.
 *
 * Import paths resolve through Vite aliases, so we can use
 * the geometry package directly.
 */

/// <reference lib="webworker" />

import {
  type WorkerRequest,
  type WorkerResponse,
  computeLayout,
  computeAlignmentOffset,
  optimize,
  optimizeGroup,
  layoutGroup,
  layoutRun,
  evaluateSetOut,
  evaluateRunOption,
  withMix,
} from '@tileflow/geometry';

declare const self: DedicatedWorkerGlobalScope;
const ctx = self;

ctx.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  const start = performance.now();

  try {
    switch (request.type) {
      case 'compute-layout': {
        // 017 — the border and rug ride along with the field.
        const result = withMix(
          computeLayout(
            request.room,
            request.tileConfig,
            request.offset?.x ?? 0,
            request.offset?.y ?? 0,
            request.optimizationConfig.weights
          ),
          request.room,
          request.tileConfig
        );
        const elapsed = performance.now() - start;

        const response: WorkerResponse = {
          type: 'layout-result',
          result,
          requestId: request.requestId,
          computeTimeMs: elapsed,
        };
        ctx.postMessage(response);
        break;
      }

      case 'optimize': {
        const alignment = request.alignment ?? 'optimize';

        let result;
        let candidatesEvaluated;

        if (alignment === 'optimize') {
          const optimized = optimize(
            request.room,
            request.tileConfig,
            request.optimizationConfig
          );
          result = optimized.bestLayout;
          candidatesEvaluated = optimized.candidatesEvaluated;
        } else {
          // Fixed alignment — position the grid deterministically, no search.
          const { offsetX, offsetY } = computeAlignmentOffset(
            request.room,
            request.tileConfig,
            alignment
          );
          result = computeLayout(
            request.room,
            request.tileConfig,
            offsetX,
            offsetY,
            request.optimizationConfig.weights
          );
          candidatesEvaluated = 1;
        }
        result = withMix(result, request.room, request.tileConfig);

        const elapsed = performance.now() - start;

        const response: WorkerResponse = {
          type: 'optimize-result',
          result,
          requestId: request.requestId,
          computeTimeMs: elapsed,
          candidatesEvaluated,
        };
        ctx.postMessage(response);
        break;
      }

      case 'optimize-group': {
        const { members, tileConfig, optimizationConfig, alignment, frame } = request;
        let layouts;
        let offset;
        let candidatesEvaluated;
        if (request.offset) {
          offset = request.offset;
          layouts = layoutGroup(members, tileConfig, optimizationConfig.weights, frame, offset);
          candidatesEvaluated = 1;
        } else {
          const r = optimizeGroup(members, tileConfig, optimizationConfig, alignment, frame);
          ({ layouts, offset, candidatesEvaluated } = r);
        }

        const response: WorkerResponse = {
          type: 'group-result',
          // 031 — a grouped room's own border and rug go round and in the shared field.
          results: members.map((m, i) => ({ roomId: m.roomId, result: withMix(layouts[i], m.room, tileConfig) })),
          offset,
          requestId: request.requestId,
          computeTimeMs: performance.now() - start,
          candidatesEvaluated,
        };
        ctx.postMessage(response);
        break;
      }

      case 'setout-options': {
        // 023 — one layout per set-out card, for its picture and its check.
        const response: WorkerResponse = {
          type: 'setout-options-result',
          options: request.variants.map((v) =>
            evaluateSetOut(v.id, v.room, v.tileConfig ?? request.tileConfig, request.optimizationConfig, v.alignment)
          ),
          requestId: request.requestId,
          computeTimeMs: performance.now() - start,
        };
        ctx.postMessage(response);
        break;
      }

      case 'run-options': {
        // 025 — a wall run laid once per variant, for the check's fixes and the cards.
        const response: WorkerResponse = {
          type: 'run-options-result',
          options: request.variants.map((v) => evaluateRunOption(v.id, v.run, request.optimizationConfig)),
          requestId: request.requestId,
          computeTimeMs: performance.now() - start,
        };
        ctx.postMessage(response);
        break;
      }

      case 'layout-run': {
        // 014 — a wall run: surfaces, set-out, search and drilled holes in one go.
        const response: WorkerResponse = {
          type: 'run-result',
          layout: layoutRun(request.run, request.optimizationConfig),
          requestId: request.requestId,
          computeTimeMs: performance.now() - start,
        };
        ctx.postMessage(response);
        break;
      }
    }
  } catch (err) {
    // Always answer. A silent failure leaves the UI spinning on "computing…"
    // with no way back short of a reload.
    console.error('Worker error:', err);
    const response: WorkerResponse = {
      type: 'error',
      requestId: request.requestId,
      message: err instanceof Error ? err.message : String(err),
    };
    ctx.postMessage(response);
  }
});
