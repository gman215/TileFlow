import React from 'react';
import TileCanvas from '../Canvas/TileCanvas';
import ElevationView from '../Canvas/ElevationView';
import WallRunView from '../Canvas/WallRunView';
import { useUndoKeys } from '../Canvas/UndoRedo';
import FloorView3D from '../Canvas/FloorView3D';
import { hasWebGL } from '../../utils/webgl';
import StartCard from '../StartCard';
import StatsPanel from '../Controls/StatsPanel';
import RunStatsPanel from '../Controls/RunStatsPanel';
import StairView from '../Stairs/StairView';
import StairStatsPanel from '../Stairs/StairStatsPanel';
import { selectStairsView, selectWallsView } from '../../store/tileTarget';
import { useTileFlowStore } from '../../store/tileFlowStore';
import RestoredNotice from './RestoredNotice';
import PartBoundary from './PartBoundary';
import UpdateNotice from './UpdateNotice';
import InstallHint from './InstallHint';

/** What sits on the stage, the same on every viewport (018 D2). */
export default function CanvasStage() {
  useUndoKeys();
  const inPlan = useTileFlowStore((s) => s.plan !== null);
  const elevationOpen = useTileFlowStore((s) => s.elevationWallId !== null);
  const walls = useTileFlowStore(selectWallsView);
  const stairs = useTileFlowStore(selectStairsView);
  // 024 — the floor standing in its room; flat when the browser cannot draw 3D.
  const floor3d = useTileFlowStore((s) => s.floorView === '3d') && hasWebGL();
  return (
    <>
      {/* A wall run replaces the floor canvas: its toolbar, legend and tools are the floor's. */}
      {/* 036 — by view, so that one failing is over when another is chosen. */}
      <PartBoundary key={stairs ? 'stairs' : walls ? 'walls' : floor3d ? '3d' : 'flat'} what="The drawing" dark>
        {stairs ? <StairView /> : walls ? <WallRunView /> : floor3d ? <FloorView3D /> : <TileCanvas />}
      </PartBoundary>
      {/* Floating stats card (bottom-left over the stage): the floor's, or the open run's */}
      {stairs ? <StairStatsPanel /> : walls ? <RunStatsPanel /> : <StatsPanel />}
      {inPlan && elevationOpen && !walls && !stairs && !floor3d && <ElevationView />}
      <StartCard />
      <RestoredNotice />
      <UpdateNotice />
      <InstallHint />
    </>
  );
}
