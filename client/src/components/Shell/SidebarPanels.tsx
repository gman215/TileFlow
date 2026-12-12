import React from 'react';
import RoomPanel from '../Controls/RoomPanel';
import ShapePanel from '../Controls/ShapePanel';
import PlanPanel from '../Controls/PlanPanel';
import WallPanel from '../Controls/WallPanel';
import { NodePanel } from '../Controls/WallFraming';
import TakeoffPanel from '../Controls/TakeoffPanel';
import TilePanel from '../Controls/TilePanel';
import OptimizationPanel from '../Controls/OptimizationPanel';
import AssistantPanel from '../AI/AssistantPanel';
import EstimatePanel from '../AI/EstimatePanel';
import ProjectPanel from '../Controls/ProjectPanel';
import WallRunPanel from '../Controls/WallRunPanel';
import { selectWallsView } from '../../store/tileTarget';
import { useTileFlowStore } from '../../store/tileFlowStore';

/**
 * The sidebar's panels, in order (010 R6): what is selected first, then the
 * steps. 018 D2 — one list, mounted in exactly one container per viewport:
 * the desktop sidebar, the tablet drawer or the phone's bottom sheet.
 */
export default function SidebarPanels() {
  const inPlan = useTileFlowStore((s) => s.plan !== null);
  const wallSelected = useTileFlowStore((s) => s.selectedWallId !== null);
  const nodeSelected = useTileFlowStore((s) => s.selectedNodeId !== null);
  // 014: a wall run is open — the canvas shows its elevation, the sidebar its steps.
  const walls = useTileFlowStore(selectWallsView);

  return (
    <>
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
    </>
  );
}
