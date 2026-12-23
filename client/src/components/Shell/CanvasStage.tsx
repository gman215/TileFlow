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
import { selectWallsView } from '../../store/tileTarget';
import { useTileFlowStore } from '../../store/tileFlowStore';
import RestoredNotice from './RestoredNotice';
import InstallHint from './InstallHint';

/** What sits on the stage, the same on every viewport (018 D2). */
export default function CanvasStage() {
  useUndoKeys();
  const inPlan = useTileFlowStore((s) => s.plan !== null);
  const elevationOpen = useTileFlowStore((s) => s.elevationWallId !== null);
  const walls = useTileFlowStore(selectWallsView);
  // 024 — the floor standing in its room; flat when the browser cannot draw 3D.
  const floor3d = useTileFlowStore((s) => s.floorView === '3d') && hasWebGL();
  return (
    <>
      {/* A wall run replaces the floor canvas: its toolbar, legend and tools are the floor's. */}
      {walls ? <WallRunView /> : floor3d ? <FloorView3D /> : <TileCanvas />}
      {/* Floating stats card (bottom-left over the stage): the floor's, or the open run's */}
      {walls ? <RunStatsPanel /> : <StatsPanel />}
      {inPlan && elevationOpen && !walls && !floor3d && <ElevationView />}
      <StartCard />
      <RestoredNotice />
      <InstallHint />
    </>
  );
}
