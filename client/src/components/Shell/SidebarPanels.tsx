import RoomPanel from '../Controls/RoomPanel';
import ShapePanel from '../Controls/ShapePanel';
import ShowerFloorPanel, { ShowerSlot } from '../Controls/ShowerFloorPanel';
import HeatPanel from '../Controls/HeatPanel';
import DoorStripsPanel from '../Controls/DoorStripsPanel';
import PlanPanel from '../Controls/PlanPanel';
import WallPanel from '../Controls/WallPanel';
import { NodePanel } from '../Controls/WallFraming';
import MaterialsPanel from '../Controls/MaterialsPanel';
import TakeoffPanel from '../Controls/TakeoffPanel';
import TilePanel from '../Controls/TilePanel';
import OptimizationPanel from '../Controls/OptimizationPanel';
import AssistantPanel from '../AI/AssistantPanel';
import EstimatePanel from '../AI/EstimatePanel';
import ProjectPanel from '../Controls/ProjectPanel';
import WallRunPanel from '../Controls/WallRunPanel';
import StairPanel from '../Stairs/StairPanel';
import StairSetOut from '../Stairs/StairSetOut';
import { selectStairsView, selectWallsView } from '../../store/tileTarget';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useGuideStore } from '../../store/guideStore';
import PartBoundary from './PartBoundary';
import GuidedPanels, { AllControlsBar } from '../Guide/GuidedPanels';

/**
 * The sidebar's panels, in order (010 R6): what is selected first, then the
 * steps. 018 D2 — one list, mounted in exactly one container per viewport:
 * the desktop sidebar, the tablet drawer or the phone's bottom sheet.
 * 023 — as five guided steps by default; "Show all controls" is the list below.
 */
export default function SidebarPanels() {
  const guided = useGuideStore((s) => s.mode === 'guided');
  return <PartBoundary what="This panel">{guided ? <GuidedPanels /> : <AllPanels />}</PartBoundary>;
}

/** Today's sidebar, every panel at once (023 AC-1.5). */
function AllPanels() {
  const inPlan = useTileFlowStore((s) => s.plan !== null);
  const wallSelected = useTileFlowStore((s) => s.selectedWallId !== null);
  const nodeSelected = useTileFlowStore((s) => s.selectedNodeId !== null);
  // 014: a wall run is open — the canvas shows its elevation, the sidebar its steps.
  const walls = useTileFlowStore(selectWallsView);
  const stairs = useTileFlowStore(selectStairsView);

  return (
    <>
      <AllControlsBar />
      {stairs ? (
        <StairPanel />
      ) : walls ? (
        <WallRunPanel />
      ) : inPlan ? (
        <>
          {wallSelected && <WallPanel />}
          {nodeSelected && <NodePanel />}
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
      )}
      <TilePanel />
      {stairs ? <StairSetOut /> : <OptimizationPanel />}
      {!walls && !stairs && <WallRunPanel />}
      {!stairs && <StairPanel />}
      <PartBoundary what="The assistant">
        <AssistantPanel />
      </PartBoundary>
      <MaterialsPanel />
      <PartBoundary what="The cost estimate">
        <EstimatePanel />
      </PartBoundary>
      {inPlan && <TakeoffPanel />}
      <ProjectPanel />
    </>
  );
}
