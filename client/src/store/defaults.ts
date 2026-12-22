import type { Room, TileConfig } from '@tileflow/geometry';
import { toMM } from '@tileflow/geometry';

// Defaults are round imperial numbers so the app opens on clean fields
// (10 ft × 8 ft, 12" tile, 1/8" grout) rather than converted metric values.
export const DEFAULT_ROOM: Room = {
  width: toMM(10, 'feet'),
  height: toMM(8, 'feet'),
};

export const DEFAULT_TILE: TileConfig = {
  width: toMM(12, 'inches'),
  height: toMM(12, 'inches'),
  grout: toMM(1 / 8, 'inches'),
  pattern: 'grid',
};
