import React, { useEffect, useRef } from 'react';
import TileCanvas from './components/Canvas/TileCanvas';
import RoomPanel from './components/Controls/RoomPanel';
import ShapePanel from './components/Controls/ShapePanel';
import PlanPanel from './components/Controls/PlanPanel';
import WallPanel from './components/Controls/WallPanel';
import { NodePanel } from './components/Controls/WallFraming';
import TakeoffPanel from './components/Controls/TakeoffPanel';
import ElevationView from './components/Canvas/ElevationView';
import StartCard from './components/StartCard';
import TilePanel from './components/Controls/TilePanel';
import OptimizationPanel from './components/Controls/OptimizationPanel';
import AssistantPanel from './components/AI/AssistantPanel';
import EstimatePanel from './components/AI/EstimatePanel';
import SidebarResizer from './components/SidebarResizer';
import StatsPanel from './components/Controls/StatsPanel';
import ProjectPanel from './components/Controls/ProjectPanel';
import WallRunPanel from './components/Controls/WallRunPanel';
import WallRunView from './components/Canvas/WallRunView';
import RunStatsPanel from './components/Controls/RunStatsPanel';
import ProposalButton from './components/Proposal/ProposalButton';
import { selectWallsView } from './store/tileTarget';
import { useTileFlowStore } from './store/tileFlowStore';
import { useProjectActions } from './hooks/useProjectActions';
import { useLayoutWorker } from './hooks/useLayoutWorker';
import type { MeasurementSystem } from './utils/measurements';

const SYSTEMS: { value: MeasurementSystem; label: string }[] = [
  { value: 'imperial', label: 'Imperial' },
  { value: 'metric', label: 'Metric' },
];

/** 2×2 tile-grid logo mark. */
function LogoMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
      <rect x="0" y="0" width="22" height="22" rx="5" fill="#1B1B19" />
      <rect x="5" y="5" width="5" height="5" rx="1" fill="#8FB3D9" />
      <rect x="12" y="5" width="5" height="5" rx="1" fill="#FFFFFF" />
      <rect x="5" y="12" width="5" height="5" rx="1" fill="#FFFFFF" />
      <rect x="12" y="12" width="5" height="5" rx="1" fill="#E0A074" />
    </svg>
  );
}

function UnitToggle() {
  const system = useTileFlowStore((s) => s.system);
  const setSystem = useTileFlowStore((s) => s.setSystem);

  return (
    <div className="flex rounded-lg overflow-hidden border border-hairline">
      {SYSTEMS.map(({ value, label }) => (
        <button
          key={value}
          onClick={() => setSystem(value)}
          className={`px-3 py-1.5 text-[12px] font-medium transition-colors ${
            system === value
              ? 'bg-ink text-white'
              : 'bg-[#F0EFEB] text-[#57554F] hover:bg-hairline'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export default function App() {
  // Initialize worker — auto-computes on state changes
  useLayoutWorker();

  const projectName = useTileFlowStore((s) => s.projectName);
  const inPlan = useTileFlowStore((s) => s.plan !== null);
  const wallSelected = useTileFlowStore((s) => s.selectedWallId !== null);
  const nodeSelected = useTileFlowStore((s) => s.selectedNodeId !== null);
  const elevationOpen = useTileFlowStore((s) => s.elevationWallId !== null);
  // 014: a wall run is open — the canvas shows its elevation, the sidebar its steps.
  const walls = useTileFlowStore(selectWallsView);
  const setHelpOpen = useTileFlowStore((s) => s.setHelpOpen);
  const selectionKey = useTileFlowStore((s) => s.selectedWallId ?? s.selectedNodeId);
  const sidebarWidth = useTileFlowStore((s) => s.sidebarWidth);
  const sidebarHidden = useTileFlowStore((s) => s.sidebarHidden);
  const toggleSidebar = useTileFlowStore((s) => s.toggleSidebar);

  // A new selection shows at the top of the sidebar; bring it into view.
  const asideRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (selectionKey) asideRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [selectionKey]);
  const { saving, projectId, handleSave } = useProjectActions();

  return (
    <div className="flex flex-col h-screen bg-shell">
      {/* App bar */}
      <header className="flex items-center justify-between h-14 px-4 bg-white border-b border-hairline shrink-0">
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <span className="text-[15px] font-bold tracking-tight text-ink">
            TileFlow
          </span>
          <span className="text-ink-muted text-sm select-none">/</span>
          <span className="text-sm text-ink-secondary truncate max-w-[220px]">
            {projectName}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setHelpOpen(true)}
            title="How it works and keyboard shortcuts (?)"
            aria-label="Help"
            className="h-8 w-8 rounded-full border border-hairline text-[13px] font-semibold text-ink-secondary hover:bg-[#F0EFEB]"
          >
            ?
          </button>
          <UnitToggle />
          <ProposalButton />
          <button
            onClick={handleSave}
            disabled={saving}
            className="btn-primary py-1.5"
          >
            {saving ? 'Saving…' : projectId ? 'Save' : 'Create'}
          </button>
        </div>
      </header>

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar — grouped sections split by hairline dividers */}
        {/* Resizable and hideable (011 R1); hidden, the canvas takes the full width. */}
        <aside
          ref={asideRef}
          hidden={sidebarHidden}
          style={{ width: sidebarWidth }}
          className="flex-shrink-0 overflow-y-auto bg-white border-r border-hairline divide-y divide-divider"
        >
          {/* What is selected comes first, then the steps in order (010 R6). */}
          {walls ? (
            <WallRunPanel />
          ) : inPlan ? (
            <>
              {wallSelected && <WallPanel />}
              {nodeSelected && <NodePanel />}
              <PlanPanel />
            </>
          ) : (
            <>
              <RoomPanel />
              <ShapePanel />
            </>
          )}
          <TilePanel />
          <OptimizationPanel />
          {!walls && <WallRunPanel />}
          <AssistantPanel />
          <EstimatePanel />
          {inPlan && <TakeoffPanel />}
          <ProjectPanel />
        </aside>
        {!sidebarHidden && <SidebarResizer />}

        {/* Canvas area */}
        <main className="flex-1 relative overflow-hidden bg-stage">
          <button
            onClick={toggleSidebar}
            aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
            title={sidebarHidden ? 'Show sidebar ([)' : 'Hide sidebar ([)'}
            className="absolute left-0 top-1/2 z-20 -translate-y-1/2 rounded-r-md border border-l-0 border-white/10 bg-[rgba(36,35,33,.86)] px-1 py-3 text-[11px] leading-none text-white/60 hover:text-white"
          >
            {sidebarHidden ? '›' : '‹'}
          </button>
          {/* A wall run replaces the floor canvas: its toolbar, legend and tools are the floor's. */}
          {walls ? <WallRunView /> : <TileCanvas />}
          {/* Floating stats card (bottom-left over the stage): the floor's, or the open run's */}
          {walls ? <RunStatsPanel /> : <StatsPanel />}
          {inPlan && elevationOpen && !walls && <ElevationView />}
          <StartCard />
        </main>
      </div>
    </div>
  );
}
