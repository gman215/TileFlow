import { Suspense } from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import PartBoundary, { lazyPart } from '../Shell/PartBoundary';

/**
 * 024 R4 — the floor in 3D, loaded only when first opened (its own chunk,
 * with three.js), like 020's wall view. CanvasStage shows this instead of the
 * flat canvas; it is only mounted when WebGL is there (the 3D button says why
 * when it is not, AC-4.6).
 */
const Floor3D = lazyPart(() => import('../../three/Floor3D'));

export default function FloorView3D() {
  return (
    <div className="absolute inset-0" style={{ background: '#1B1A18' }}>
      <PartBoundary what="The 3D view" onClose={() => useTileFlowStore.getState().setFloorView('flat')} closeLabel="Flat view" dark>
        <Suspense fallback={<p className="p-4 text-[12px] text-white/60" data-testid="loading-3d">Loading 3D…</p>}>
          <Floor3D />
        </Suspense>
      </PartBoundary>
    </div>
  );
}
