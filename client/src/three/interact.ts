/**
 * 020 R7 — reading cuts in 3D: what a tile under the pointer is, and every
 * piece cut the same. The answers come from 014's cut list for the run, so a
 * letter in 3D is the letter in the drawer, the CSV and on the sheet.
 */
import * as THREE from 'three';
import type { Bucket, RunCutList, RunLayout, RunMesh } from '@tileflow/geometry';
import { cutLength, cutKindText } from '../hooks/useCutList';
import type { MeasurementSystem } from '../utils/measurements';
import type { RunObject } from './scene';

export interface TileHit {
  panelId: string;
  tileId: number;
  piece: number;
  /** The cut's letter, or null for a full tile */
  label: string | null;
  text: string;
}

const key = (panelId: string, tileId: number, piece: number) => `${panelId}:${tileId}:${piece}`;

/** piece key → its cut group's letter, from the run's cut list. */
export function labelIndex(cuts: RunCutList): Map<string, string> {
  const m = new Map<string, string>();
  for (const g of cuts.groups) for (const p of g.pieces) m.set(key(p.panelId, p.tileId, p.piece), g.label);
  return m;
}

/** The tile under a ray, worded for the tip (AC-7.1). */
export function describeHit(
  hit: THREE.Intersection,
  run: RunObject,
  cuts: RunCutList,
  labels: Map<string, string>,
  layout: RunLayout,
  system: MeasurementSystem,
  wallNo: (panelId: string) => number
): TileHit | null {
  const info = run.faceMeshes.get(hit.object as THREE.Mesh);
  if (!info || hit.faceIndex == null) return null;
  const ref = info.mesh.tiles[info.mesh.faces[info.bucket].triTile[hit.faceIndex]];
  if (!ref) return null;
  const unit = system === 'metric' ? 'mm' : 'in';
  const wall = `Wall ${wallNo(ref.panelId)}`;
  const hole = cuts.holes.find((h) => h.panelId === ref.panelId && h.tileId === ref.tileId);
  if (hole) {
    const size = hole.round ? `⌀ ${cutLength(hole.width, system)} ${unit}` : `${cutLength(hole.width, system)} × ${cutLength(hole.height, system)} ${unit}`;
    return { ...ref, label: null, text: `${hole.label} — ${size}, centre ${cutLength(hole.fromLeft, system)} / ${cutLength(hole.fromBottom, system)} · ${wall}` };
  }
  const label = labels.get(key(ref.panelId, ref.tileId, ref.piece)) ?? null;
  if (!label) {
    const tile = layout.panels.find((p) => p.panelId === ref.panelId)?.result.tiles.find((t) => t.id === ref.tileId);
    return { ...ref, label: null, text: tile?.isFull ? `Full tile · ${wall}` : `Cut · ${wall}` };
  }
  const g = cuts.groups.find((x) => x.label === label)!;
  return {
    ...ref,
    label,
    text: `${label} — ${cutLength(g.width, system)} × ${cutLength(g.height, system)} ${unit}, ${cutKindText(g, system).toLowerCase()} · ${g.count} ${g.count === 1 ? 'piece' : 'pieces'} · ${wall}`,
  };
}

/**
 * Every piece cut to `label`, on every wall, as one overlay mesh drawn just
 * in front of the tiles (AC-7.2). Returns the overlay and how many pieces it
 * covers, or null when the label has none.
 */
export function highlightMesh(run: RunObject, labels: Map<string, string>, label: string): { mesh: THREE.Mesh; pieces: number } | null {
  const pos: number[] = [];
  const seen = new Set<string>();
  for (const info of run.faceMeshes.values()) {
    const b: Bucket = info.bucket;
    const data: RunMesh = info.mesh;
    const face = data.faces[b];
    const P = face.positions;
    for (let t = 0; t < face.triTile.length; t++) {
      const ref = data.tiles[face.triTile[t]];
      const k = key(ref.panelId, ref.tileId, ref.piece);
      if (labels.get(k) !== label) continue;
      seen.add(k);
      for (let c = 0; c < 3; c++) {
        const i = face.indices[t * 3 + c] * 3;
        pos.push(P[i], P[i + 1], P[i + 2]);
      }
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const m = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = `highlight-${label}`;
  mesh.renderOrder = 5;
  return { mesh, pieces: seen.size };
}
