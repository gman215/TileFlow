import React, { useMemo } from 'react';
import { Group, Text } from 'react-konva';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { regionCutLists, useCutList } from '../../hooks/useCutList';

/** Never larger than this on screen, px — a label, not a watermark. */
const MAX_PX = 22;
/** Below this on screen a letter is noise; leave it out (it is still in the list). */
const MIN_PX = 7;

/**
 * 012 AC-1.6 — each cut piece's cut-list letter, at the point deepest inside
 * the piece, sized to fit it. Same list as the drawer (`useCutList`), so a
 * letter on the plan is always the row of that letter. Follows hand-moved
 * tiles; in a floor plan, the active room's pieces. 034 — a border's, rug's
 * and frame's too: only the field's tiles move by hand.
 */
export default function CutLabels({ scale }: { scale: number }) {
  const show = useTileFlowStore((s) => s.showCutLabels);
  // 019 AC-3.5 — on a tile of any colour, a light halo keeps the letter readable.
  const halo = useTileFlowStore((s) => s.look === 'finish');
  const manualOffsets = useTileFlowStore((s) => s.manualOffsets);
  const origin = useTileFlowStore((s) => (s.plan && s.activeRoomId ? s.roomOrigins[s.activeRoomId] : null));
  const list = useCutList();
  const layout = useTileFlowStore((s) => s.layout);
  const system = useTileFlowStore((s) => s.system);
  const regions = useMemo(() => (show ? regionCutLists(layout, system) : []), [show, layout, system]);
  if (!show || !list) return null;

  const labels: React.ReactNode[] = [];
  const groups = [...list.groups.map((g) => ({ g, region: '' })), ...regions.flatMap((r) => r.groups.map((g) => ({ g, region: r.id as string })))];
  for (const { g, region } of groups) {
    for (const p of g.pieces) {
      const size = Math.min(p.labelSize * 0.75, MAX_PX / scale);
      if (size * scale < MIN_PX) continue;
      const off = region ? undefined : manualOffsets[p.tileId];
      const box = size * g.label.length;
      labels.push(
        <Text
          key={`${region}:${p.tileId}:${p.piece}`}
          x={p.labelAt.x + (off?.dx ?? 0)}
          y={p.labelAt.y + (off?.dy ?? 0)}
          width={box * 1.4}
          offsetX={(box * 1.4) / 2}
          offsetY={size / 2}
          align="center"
          text={g.label}
          fontSize={size}
          fontStyle="bold"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fill="#5B2A0E"
          {...(halo ? { stroke: '#FFFFFF', strokeWidth: size * 0.22, fillAfterStrokeEnabled: true, lineJoin: 'round' as const } : {})}
          listening={false}
          perfectDrawEnabled={false}
        />
      );
    }
  }
  return (
    <Group x={origin?.x ?? 0} y={origin?.y ?? 0} listening={false}>
      {labels}
    </Group>
  );
}
