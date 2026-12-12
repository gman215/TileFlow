import React from 'react';
import TileCanvas from '../Canvas/TileCanvas';
import ElevationView from '../Canvas/ElevationView';
import WallRunView from '../Canvas/WallRunView';
import StartCard from '../StartCard';
import StatsPanel from '../Controls/StatsPanel';
import RunStatsPanel from '../Controls/RunStatsPanel';
import { selectWallsView } from '../../store/tileTarget';
import { useTileFlowStore } from '../../store/tileFlowStore';
import RestoredNotice from './RestoredNotice';
import InstallHint from './InstallHint';

/** What sits on the stage, the same on every viewport (018 D2). */
export default function CanvasStage() {
  const inPlan = useTileFlowStore((s) => s.plan !== null);
  const elevationOpen = useTileFlowStore((s) => s.elevationWallId !== null);
  const walls = useTileFlowStore(selectWallsView);
  return (
    <>
      {/* A wall run replaces the floor canvas: its toolbar, legend and tools are the floor's. */}
      {walls ? <WallRunView /> : <TileCanvas />}
      {/* Floating stats card (bottom-left over the stage): the floor's, or the open run's */}
      {walls ? <RunStatsPanel /> : <StatsPanel />}
      {inPlan && elevationOpen && !walls && <ElevationView />}
      <StartCard />
      <RestoredNotice />
      <InstallHint />
    </>
  );
}
