import React, { useEffect, useRef } from 'react';
import SidebarResizer from './components/SidebarResizer';
import SidebarPanels from './components/Shell/SidebarPanels';
import CanvasStage from './components/Shell/CanvasStage';
import CompactShell from './components/Shell/CompactShell';
import SettingsMenu from './components/Shell/SettingsMenu';
import { LogoMark, UnitToggle } from './components/Shell/TopBar';
import ProposalButton, { ProposalHost } from './components/Proposal/ProposalButton';
import { useTileFlowStore } from './store/tileFlowStore';
import { saveProject, useProjects } from './offline/projects';
import ProjectsHost, { openProjects, ProjectMessage } from './components/Projects/ProjectsHost';
import { useLayoutWorker } from './hooks/useLayoutWorker';
import { useLayoutMode } from './hooks/useLayoutMode';
import LengthKeypad from './components/Keypad/LengthKeypad';
import { registerServiceWorker } from './offline/registerSW';
import { useLocalAutosave } from './offline/useLocalAutosave';
import SaveBadge from './components/Shell/SaveBadge';
import Announcer from './components/Shell/Announcer';
import AppBoundary from './components/Shell/AppBoundary';

// 018 R5 — the app shell and every chunk cached for offline use (production builds only).
registerServiceWorker();

/** 028 R5 — the one live region sits above the shell split, so a shell swap keeps it. */
export default function App() {
  return (
    <>
      <Announcer />
      {/* 036 — in this file, so that the client's page (main.tsx) does not load it. */}
      <AppBoundary>
        <AppShell />
      </AppBoundary>
    </>
  );
}

function AppShell() {
  // Initialize worker — auto-computes on state changes
  useLayoutWorker();

  // 018: phone and tablet get their own shell; desktop is the layout below, unchanged.
  const mode = useLayoutMode();
  // 018 R5: the open project kept on this device, restored on the next visit.
  useLocalAutosave();

  const projectName = useTileFlowStore((s) => s.projectName);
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
  const saving = useProjects((s) => s.saving);

  if (mode !== 'desktop') {
    return (
      <>
        <CompactShell mode={mode} saveLabel="Save" saving={saving} onSave={saveProject} badge={<SaveBadge compact />} />
        {/* 022 — the same place in both shells, so an open proposal keeps its tab across a shell swap (018). */}
        <ProposalHost />
        <ProjectsHost />
      </>
    );
  }

  return (
    <>
      {/* A touch laptop or a landscape iPad is "desktop": its keypad shortens the app too (018). */}
      <div className="relative flex flex-col h-screen bg-shell" style={{ height: 'calc(100vh - var(--keypad-h, 0px))' }}>
        <LengthKeypad />
        <ProjectMessage />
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
            <SaveBadge />
            <button
              onClick={() => setHelpOpen(true)}
              title="How it works and keyboard shortcuts (?)"
              aria-label="Help"
              className="h-8 w-8 rounded-full border border-hairline text-[13px] font-semibold text-ink-secondary hover:bg-[#F0EFEB]"
            >
              ?
            </button>
            <UnitToggle />
            <button onClick={openProjects} title="Open, copy, import or export a project" className="btn-secondary py-1.5" data-testid="open-projects">
              Projects
            </button>
            <ProposalButton />
            <SettingsMenu desktop />
            <button
              onClick={() => void saveProject()}
              disabled={saving}
              className="btn-primary py-1.5"
            >
              {saving ? 'Saving…' : 'Save'}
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
            <SidebarPanels />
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
            <CanvasStage />
          </main>
        </div>
      </div>
      <ProposalHost />
      <ProjectsHost />
    </>
  );
}
