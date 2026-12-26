import { useTileFlowStore } from '../../store/tileFlowStore';

/** The floor, each wall run and each flight of stairs: what the steps, the drawing and the tile are about. */
export default function SpaceSwitch() {
  const runs = useTileFlowStore((s) => s.wallRuns);
  const stairs = useTileFlowStore((s) => s.stairs);
  const view = useTileFlowStore((s) => s.view);
  const runId = useTileFlowStore((s) => s.activeRunId);
  const stairId = useTileFlowStore((s) => s.activeStairId);
  const setActiveRun = useTileFlowStore((s) => s.setActiveRun);
  const setActiveStair = useTileFlowStore((s) => s.setActiveStair);
  if (!runs.length && !stairs.length) return null;
  const run = view === 'walls' ? runId : null;
  const stair = view === 'stairs' ? stairId : null;
  const button = (key: string, name: string, on: boolean, open: () => void) => (
    <button key={key} onClick={open} aria-pressed={on} className={`seg px-2.5 py-1 text-[11px] coarse:min-h-12 ${on ? 'seg-active' : 'seg-idle'}`}>
      {name}
    </button>
  );
  return (
    <div className="space-y-1" data-testid="space-switch">
      <div className="text-[11px] text-ink-muted">Now tiling</div>
      <div className="flex flex-wrap gap-1">
        {button('floor', 'Floor', !run && !stair, () => setActiveRun(null))}
        {runs.map((r) => button(r.id, r.name, run === r.id, () => setActiveRun(r.id)))}
        {stairs.map((f) => button(f.id, f.name, stair === f.id, () => setActiveStair(f.id)))}
      </div>
    </div>
  );
}
