import React from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { roomDisplay } from '../../utils/measurements';
import DimensionField from './DimensionField';
import SketchUpload from '../AI/SketchUpload';

export default function RoomPanel() {
  const room = useTileFlowStore((s) => s.room);
  const system = useTileFlowStore((s) => s.system);
  const setRoomWidthMM = useTileFlowStore((s) => s.setRoomWidthMM);
  const setRoomHeightMM = useTileFlowStore((s) => s.setRoomHeightMM);

  const display = roomDisplay(system);
  const imperial = system === 'imperial';
  // With an outline drawn, these report its extents and the outline rules.
  const drawn = Boolean(room.shape);
  const sizes = React.useRef<HTMLDivElement>(null);
  // 026 AC-3.1 — the way that always works: the width field (on touch, its keypad).
  const typeSizes = () => sizes.current?.querySelector<HTMLInputElement>('input')?.focus();

  return (
    <div className="px-4 py-4 space-y-2.5">
      <div className="flex items-center justify-between">
        <h3 className="section-header">
          <span className="step">1</span>Room
        </h3>
        {drawn && (
          <span className="text-[10px] text-ink-muted" title="Width and depth follow the drawn outline">
            outline · extents
          </span>
        )}
      </div>

      <div
        ref={sizes}
        data-room-sizes=""
        className={`flex items-center gap-1.5 ${drawn ? 'opacity-55' : ''}`}
        title={drawn ? 'Edit the wall lengths under Shape, or reset to a rectangle' : undefined}
      >
        <DimensionField
          label="W"
          mm={room.width}
          unit={display.unit}
          imperialFormat={display.imperialFormat}
          onChangeMM={setRoomWidthMM}
          minMM={100}
          className="flex-1"
          title={imperial ? 'Width — e.g. 12 ft 6 in' : 'Width in metres'}
        />
        <span className="text-ink-muted text-xs select-none">×</span>
        <DimensionField
          label="H"
          mm={room.height}
          unit={display.unit}
          imperialFormat={display.imperialFormat}
          onChangeMM={setRoomHeightMM}
          minMM={100}
          className="flex-1"
          title={imperial ? 'Depth — e.g. 10 ft 0 in' : 'Depth in metres'}
        />
      </div>

      <p className="text-[10px] text-ink-muted">
        {drawn
          ? 'Extents of the drawn outline — edit wall lengths under Shape.'
          : imperial
          ? 'Type like 12 ft 6 in · ↑↓ nudges by 1 in (Shift ×10)'
          : '↑↓ nudges by 10 cm (Shift ×10) · or drag the room edges'}
      </p>

      {/* 026 R1 — sizes from the installer's own paper sketch, checked before use. */}
      <SketchUpload onTypeInstead={typeSizes} />
    </div>
  );
}
