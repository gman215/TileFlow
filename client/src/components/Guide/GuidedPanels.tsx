import React from 'react';
import RoomPanel from '../Controls/RoomPanel';
import ShapePanel from '../Controls/ShapePanel';
import ShowerFloorPanel, { ShowerSlot } from '../Controls/ShowerFloorPanel';
import HeatPanel from '../Controls/HeatPanel';
import DoorStripsPanel from '../Controls/DoorStripsPanel';
import PlanPanel from '../Controls/PlanPanel';
import WallPanel from '../Controls/WallPanel';
import { NodePanel } from '../Controls/WallFraming';
import TilePanel from '../Controls/TilePanel';
import WallRunPanel from '../Controls/WallRunPanel';
import StartChoices from './StartChoices';
import SetOutStep from './SetOutStep';
import StairSetOut from '../Stairs/StairSetOut';
import CheckStep from './CheckStep';
import StairPanel from '../Stairs/StairPanel';
import { selectStairsView, selectWallsView } from '../../store/tileTarget';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useGuideStore } from '../../store/guideStore';
import { STEP_IDS, nextLabel, stepDo, stepShort, stepTitle, type SpaceKind, type StepId } from '../../utils/guide';
import { TOUCH } from '../../utils/device';
import { useShell } from '../Shell/ShellContext';

/** What the steps are about right now: an open wall run or flight of stairs, a floor plan, or one room. */
export function useSpaceKind(): SpaceKind {
  const walls = useTileFlowStore(selectWallsView);
  const stairs = useTileFlowStore(selectStairsView);
  const inPlan = useTileFlowStore((s) => s.plan !== null);
  return stairs ? 'stairs' : walls ? 'walls' : inPlan ? 'plan' : 'room';
}

/**
 * 023 R1 — the panels as five steps: a rail that shows where you are and jumps,
 * one sentence of what to do, the step's own controls, and Next. A selection
 * (a plan wall or junction) still shows first, whatever the step (AC-1.4).
 */
export default function GuidedPanels() {
  const step = useGuideStore((s) => s.step);
  const kind = useSpaceKind();
  const inPlan = kind === 'plan';
  const wallSelected = useTileFlowStore((s) => s.selectedWallId !== null);
  const nodeSelected = useTileFlowStore((s) => s.selectedNodeId !== null);

  // A new step starts at its top, in whichever container scrolls (sidebar, drawer, sheet).
  const root = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    for (let el = root.current?.parentElement; el; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) {
        el.scrollTop = 0;
        break;
      }
    }
  }, [step]);

  return (
    <div ref={root} className="guided divide-y divide-divider" data-testid="guided-panels">
      {inPlan && wallSelected && <WallPanel />}
      {inPlan && nodeSelected && <NodePanel />}
      <StepRail step={step} kind={kind} />
      <div data-guide-step={step} className="divide-y divide-divider">
        <StepBody step={step} kind={kind} />
      </div>
      <StepNav step={step} kind={kind} />
    </div>
  );
}

function StepRail({ step, kind }: { step: StepId; kind: SpaceKind }) {
  const setStep = useGuideStore((s) => s.setStep);
  // A phone's sheet opens a third of the way up: the hint line already says
  // what to do, so the sentence gives its room to the step's controls.
  const phone = useShell().mode === 'phone';
  return (
    <nav aria-label="Steps" className={`px-4 ${phone ? 'pt-0 pb-2' : 'pt-3 pb-3'}`} data-testid="step-rail">
      <ol className="grid grid-cols-5 gap-1">
        {STEP_IDS.map((id) => {
          const current = id === step;
          const done = id < step;
          return (
            <li key={id}>
              <button
                onClick={() => setStep(id)}
                aria-current={current ? 'step' : undefined}
                title={stepTitle(id, kind)}
                className={`flex w-full flex-col items-center gap-1 rounded-lg px-0.5 py-1 text-[10px] font-medium transition-colors coarse:min-h-12 ${
                  current ? 'text-ink' : 'text-ink-muted hover:bg-[#F7F6F3] hover:text-ink'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                    current ? 'bg-ink text-white' : done ? 'bg-[#E5E3DD] text-ink' : 'border border-hairline bg-white text-ink-muted'
                  }`}
                >
                  {id}
                </span>
                <span className="leading-none">{stepShort(id, kind)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold text-ink" data-testid="step-title">
          {stepTitle(step, kind)}
        </h2>
        <span className="shrink-0 text-[11px] text-ink-muted" data-testid="step-count">
          Step {step} of 5
        </span>
      </div>
      {!phone && <p className="mt-0.5 text-[12px] leading-snug text-ink-secondary">{stepDo(step, kind, TOUCH)}</p>}
    </nav>
  );
}

function StepBody({ step, kind }: { step: StepId; kind: SpaceKind }) {
  switch (step) {
    case 1:
      return (
        <div className="px-4 py-4">
          <StartChoices />
        </div>
      );
    case 2:
      return kind === 'stairs' ? (
        <StairPanel />
      ) : kind === 'walls' ? (
        <WallRunPanel />
      ) : kind === 'plan' ? (
        <>
          <PlanPanel />
          <ShowerFloorPanel />
          <HeatPanel />
          <DoorStripsPanel />
        </>
      ) : (
        <>
          <RoomPanel />
          <ShowerSlot where="top" />
          <ShapePanel />
          <ShowerSlot where="bottom" />
          <HeatPanel />
          <DoorStripsPanel />
        </>
      );
    case 3:
      return <TilePanel />;
    case 4:
      return kind === 'stairs' ? <StairSetOut /> : <SetOutStep walls={kind === 'walls'} />;
    case 5:
      return <CheckStep kind={kind} />;
  }
}

function StepNav({ step, kind }: { step: StepId; kind: SpaceKind }) {
  const next = useGuideStore((s) => s.next);
  const back = useGuideStore((s) => s.back);
  const setMode = useGuideStore((s) => s.setMode);
  const label = nextLabel(step, kind);
  return (
    <div className="px-4 py-3" data-testid="step-nav">
      <div className="flex items-center gap-2">
      {step > 1 && (
        <button onClick={back} className="btn-secondary px-3 py-1.5 text-[12px] coarse:min-h-12">
          ← Back
        </button>
      )}
      {label && (
        <button onClick={next} className="btn-primary flex-1 py-1.5 text-[13px] coarse:min-h-12" data-testid="step-next">
          {label} →
        </button>
      )}
      </div>
      {/* Experts: every panel at once, remembered (AC-1.5). */}
      <button
        onClick={() => setMode('all')}
        className="mt-2 text-[11px] text-ink-muted underline-offset-2 hover:text-ink hover:underline coarse:min-h-12"
        title="Show every panel at once, as one long sidebar"
        data-testid="show-all"
      >
        Show all controls
      </button>
    </div>
  );
}

/** "Show all controls" mode: a one-line way back to the steps above today's sidebar. */
export function AllControlsBar() {
  const setMode = useGuideStore((s) => s.setMode);
  return (
    <div className="flex items-center justify-between px-4 py-2 text-[11px] text-ink-muted" data-testid="all-controls-bar">
      <span>All controls</span>
      <button onClick={() => setMode('guided')} className="font-medium text-ink-secondary hover:text-ink hover:underline coarse:min-h-12" data-testid="show-guided">
        Guided steps
      </button>
    </div>
  );
}
