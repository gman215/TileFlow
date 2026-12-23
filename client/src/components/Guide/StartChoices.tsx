import React, { useState } from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { TEMPLATES, type TemplateId } from '../../store/templates';
import { RUN_PRESETS, MAX_RUNS } from '../../store/wallRuns';
import { useOrderStore } from '../../store/orderStore';
import { useGuideStore } from '../../store/guideStore';
import { startNew } from '../../offline/projects';
import { openProjects } from '../Projects/ProjectsHost';

/**
 * 023 — "What are you tiling?": the ways to start, shared by the Start card and
 * step 1 so the two never disagree (AC-2.4). Picking one moves to step 2 and,
 * on a phone or tablet, opens the panels there.
 */
export default function StartChoices({ inCard = false, onPicked }: { inCard?: boolean; onPicked?: () => void }) {
  const inPlan = useTileFlowStore((s) => s.plan !== null);
  const runs = useTileFlowStore((s) => s.wallRuns);
  const view = useTileFlowStore((s) => s.view);
  const activeRunId = useTileFlowStore((s) => s.activeRunId);
  const loadTemplate = useTileFlowStore((s) => s.loadTemplate);
  const startEmptyPlan = useTileFlowStore((s) => s.startEmptyPlan);
  const addRun = useTileFlowStore((s) => s.addRun);
  const setView = useTileFlowStore((s) => s.setView);
  const setActiveRun = useTileFlowStore((s) => s.setActiveRun);
  const [wallsOpen, setWallsOpen] = useState(false);

  const pick = (action: () => void) => {
    action();
    const g = useGuideStore.getState();
    g.setStep(2);
    g.requestPanels();
    onPicked?.();
  };
  // 030 — a new project: the open one is kept first, and stays in Projects.
  const pickNew = async (name: string, action: () => void) => {
    if (await startNew(name, action)) pick(() => undefined);
  };
  // Nothing is replaced: the floor on screen is the room (010's "Tile one room").
  const oneRoom = () => {
    if (useTileFlowStore.getState().view === 'walls') setView('floor');
    // 029 R4 — asked for by name, so it counts even at the size the app opened with.
    useOrderStore.getState().setFloor(true);
    // The size fields are the first thing step 2 shows: put the cursor in the
    // width — on a phone or tablet that opens the keypad on it, so the first
    // size is the next tap (026 AC-4.3). The sheet or drawer mounts the panel a
    // frame or two after this, so look for a few frames.
    let tries = 0;
    const focusWidth = () => {
      // Every shell mounts its own panels; only the one on screen takes focus.
      for (const el of document.querySelectorAll<HTMLInputElement>('[data-room-sizes] input')) {
        if (el.offsetParent === null) continue;
        el.focus();
        if (document.activeElement === el) return;
      }
      if (++tries < 20) window.requestAnimationFrame(focusWidth);
    };
    window.requestAnimationFrame(focusWidth);
  };

  const choice = (title: string, body: string, onClick: () => void, accent = false, testId?: string) => (
    <button
      onClick={onClick}
      data-testid={testId}
      className={`flex-1 rounded-xl border text-left transition-colors coarse:min-h-12 ${inCard ? 'p-4' : 'px-3 py-2.5'} ${
        accent ? 'border-ink bg-ink text-white hover:bg-[#333230]' : 'border-hairline bg-white hover:bg-[#F7F6F3]'
      }`}
    >
      <div className={`${inCard ? 'text-[14px]' : 'text-[13px]'} font-semibold`}>{title}</div>
      <div className={`mt-1 text-[12px] leading-snug ${accent ? 'text-white/75' : 'text-ink-muted'}`}>{body}</div>
    </button>
  );

  const examples = (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Or open an example to change</div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            onClick={() => void pickNew(t.name, () => loadTemplate(t.id as TemplateId))}
            className="rounded-lg border border-hairline px-3 py-2 text-left hover:bg-[#F7F6F3] coarse:min-h-12"
          >
            <div className="text-[13px] font-medium text-ink">{t.name}</div>
            <div className="text-[11px] text-ink-muted">{t.blurb}</div>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* What is open now, when there is more than the floor to choose from (step 1 only). */}
      {!inCard && runs.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] text-ink-muted">Now tiling</div>
          <div className="flex flex-wrap gap-1">
            <button
              onClick={() => setActiveRun(null)}
              className={`seg px-2.5 py-1 text-[11px] coarse:min-h-12 ${view !== 'walls' || !activeRunId ? 'seg-active' : 'seg-idle'}`}
            >
              Floor
            </button>
            {runs.map((r) => (
              <button
                key={r.id}
                onClick={() => setActiveRun(r.id)}
                className={`seg px-2.5 py-1 text-[11px] coarse:min-h-12 ${view === 'walls' && activeRunId === r.id ? 'seg-active' : 'seg-idle'}`}
              >
                {r.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={`flex flex-col gap-2 ${inCard ? 'sm:flex-row sm:gap-3' : ''}`}>
        {(inCard || !inPlan) &&
          choice(
            inCard ? 'Tile one room' : 'Tile the floor',
            'A floor: type its size, pick a tile. Draw an L-shape or add an island or tub any time.',
            () => pick(oneRoom),
            true,
            'start-room'
          )}
        {/* A new project — in step 1 it waits under "Start something new". */}
        {inCard &&
          choice(
            'Draw a floor plan',
            'Several rooms with real walls — studs, drywall, doors — and a materials list.',
            () => void pickNew('Floor plan', startEmptyPlan),
            false,
            'start-plan'
          )}
        {/* 016 — a shower pan: drain, slope and curb on a 60 × 36 in floor. One undo step; not in a plan. */}
        {!inPlan &&
          choice(
            'Shower floor',
            'A sloped shower pan: centre or linear drain, ¼ in per ft, the cuts to the drain and the curb.',
            () => pick(() => {
              if (useTileFlowStore.getState().view === 'walls') setView('floor');
              useTileFlowStore.getState().makeShowerFloor();
            }),
            false,
            'start-shower'
          )}
        {choice('Tile walls', 'A shower, a tub surround or a backsplash: the walls laid out flat, on their own or with the floor.', () => setWallsOpen((v) => !v), false, 'start-walls')}
      </div>

      {wallsOpen && (
        <div className="grid grid-cols-2 gap-1.5" data-testid="start-wall-presets">
          {RUN_PRESETS.map((p) => (
            <button
              key={p.id}
              disabled={runs.length >= MAX_RUNS}
              onClick={() => pick(() => addRun(p.id))}
              className="rounded-md border border-hairline px-2 py-1.5 text-left hover:bg-[#F0EFEB] disabled:opacity-40 coarse:min-h-12"
            >
              <span className="block text-[12px] font-medium text-ink">{p.name}</span>
              <span className="block text-[10px] text-ink-muted">{p.blurb}</span>
            </button>
          ))}
        </div>
      )}

      <button
        onClick={() => {
          openProjects();
          onPicked?.();
        }}
        className="btn-secondary w-full py-2 text-[13px] coarse:min-h-12"
        data-testid="start-saved"
      >
        Open or import a project
      </button>

      {inCard ? (
        examples
      ) : (
        <details data-testid="start-new">
          <summary className="cursor-pointer text-[12px] font-medium text-ink-secondary hover:text-ink coarse:min-h-12">
            Start something new
          </summary>
          <div className="mt-2 space-y-3">
            {choice(
              'Draw a floor plan',
              'Several rooms with real walls, doors and a materials list.',
              () => void pickNew('Floor plan', startEmptyPlan),
              false,
              'start-plan'
            )}
            {examples}
            <p className="text-[11px] text-ink-muted">
              This starts a new project. The one you have open stays in Projects.
            </p>
          </div>
        </details>
      )}
    </div>
  );
}
