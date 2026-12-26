/**
 * 020 R7 — reading cuts in 3D: what a tile under the pointer is, and every
 * piece cut the same. The answers come from 014's cut list for the run, so a
 * letter in 3D is the letter in the drawer, the CSV and on the sheet.
 */
import * as THREE from 'three';
import { BENCH_MESH, CAP_MESH, type MeshTile, type RunCutList, type RunLayout } from '@tileflow/geometry';
import { cutLength, cutKindText } from '../hooks/useCutList';
import { BENCH_FACES, FACE_NAMES, nicheFaces } from '../components/Controls/RunStatsPanel';
import type { MeasurementSystem } from '../utils/measurements';
import type { RunObject } from './scene';

export interface TileHit {
  panelId: string;
  tileId: number;
  piece: number;
  /** The cut's letter, or null for a full tile */
  label: string | null;
  text: string;
  interior?: MeshTile['interior'];
  band?: true;
}

/** A piece's key; inside a niche (032) its face is part of it, since tile ids start again on each; the band's (038) are its own too. */
const key = (t: MeshTile) => `${t.panelId}:${t.band ? 'band:' : ''}${t.interior ? `${t.interior.featureId}:${t.interior.faceId}:` : ''}${t.tileId}:${t.piece}`;

/** piece key → its cut group's letter, from the run's cut list. */
export function labelIndex(cuts: RunCutList): Map<string, string> {
  const m = new Map<string, string>();
  for (const g of cuts.groups) for (const p of g.pieces) m.set(key(p), g.label);
  for (const g of cuts.band) for (const p of g.pieces) m.set(key({ ...p, band: true }), g.label);
  for (const n of cuts.niches) for (const g of n.groups) for (const p of g.pieces) m.set(key({ ...p, panelId: n.panelId, interior: { featureId: n.featureId, faceId: p.faceId } }), g.label);
  for (const n of cuts.bench) for (const g of n.groups) for (const p of g.pieces) m.set(key({ ...p, interior: { featureId: BENCH_MESH, faceId: p.faceId } }), g.label);
  for (const n of cuts.caps ?? []) for (const g of n.groups) for (const p of g.pieces) m.set(key({ ...p, interior: { featureId: CAP_MESH, faceId: p.faceId } }), g.label);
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
  const ref = info.mesh.tiles[info.faces[info.bucket].triTile[hit.faceIndex]];
  if (!ref) return null;
  const unit = system === 'metric' ? 'mm' : 'in';
  const wall = `Wall ${wallNo(ref.panelId)}`;
  if (ref.interior?.featureId === BENCH_MESH || ref.interior?.featureId === CAP_MESH) {
    // 039 — on a bench: its own letters, on the face under the pointer. 043 — or on a cap.
    const cap = ref.interior.featureId === CAP_MESH ? layout.caps?.find((c) => c.panelId === ref.panelId) : undefined;
    const { faceId } = ref.interior;
    const face = cap ? { id: 'top' as const, result: cap.result } : layout.benches?.find((b) => b.panelId === ref.panelId)?.faces.find((x) => x.id === faceId);
    const where = cap ? `cap · ${wall}` : `bench ${face ? BENCH_FACES[face.id] : ''} · ${wall}`;
    const label = labels.get(key(ref)) ?? null;
    const g = (cap ? cuts.caps ?? [] : cuts.bench).flatMap((n) => n.groups).find((x) => x.label === label);
    if (!g) return { ...ref, label: null, text: `${face?.result.tiles.find((t) => t.id === ref.tileId)?.isFull ? 'Full tile' : 'Cut'} · ${where}` };
    return { ...ref, label, text: `${label} — ${cutLength(g.width, system)} × ${cutLength(g.height, system)} ${unit}, ${cutKindText(g, system).toLowerCase()} · ${g.count} ${g.count === 1 ? 'piece' : 'pieces'} · ${where}` };
  }
  if (ref.interior) {
    const { featureId, faceId } = ref.interior;
    const face = layout.interiors?.find((n) => n.featureId === featureId)?.faces.find((x) => x.id === faceId);
    const where = `niche ${face ? FACE_NAMES[face.kind] : ''} · ${wall}`;
    const label = labels.get(key(ref)) ?? null;
    const g = cuts.niches.find((n) => n.featureId === featureId)?.groups.find((x) => x.label === label);
    if (!g) return { ...ref, label: null, text: `Full tile · ${where}` };
    return { ...ref, label, text: `${label} — ${cutLength(g.width, system)} × ${cutLength(g.height, system)} ${unit}, ${cutKindText(g, system).toLowerCase()} · ${g.count} ${g.count === 1 ? 'piece' : 'pieces'} (${nicheFaces(g)}) · niche · ${wall}` };
  }
  const hole = cuts.holes.find((h) => h.panelId === ref.panelId && h.tileId === ref.tileId && h.band === ref.band);
  const where = ref.band ? `band · ${wall}` : wall;
  if (hole) {
    const size = hole.round ? `⌀ ${cutLength(hole.width, system)} ${unit}` : `${cutLength(hole.width, system)} × ${cutLength(hole.height, system)} ${unit}`;
    return { ...ref, label: null, text: `${hole.label} — ${size}, centre ${cutLength(hole.fromLeft, system)} / ${cutLength(hole.fromBottom, system)} · ${where}` };
  }
  const label = labels.get(key(ref)) ?? null;
  if (!label) {
    const tile = (ref.band ? layout.band?.panels : layout.panels)?.find((p) => p.panelId === ref.panelId)?.result.tiles.find((t) => t.id === ref.tileId);
    return { ...ref, label: null, text: tile?.isFull ? `Full tile · ${where}` : `Cut · ${where}` };
  }
  const g = (ref.band ? cuts.band : cuts.groups).find((x) => x.label === label)!;
  return {
    ...ref,
    label,
    text: `${label} — ${cutLength(g.width, system)} × ${cutLength(g.height, system)} ${unit}, ${cutKindText(g, system).toLowerCase()} · ${g.count} ${g.count === 1 ? 'piece' : 'pieces'} · ${where}`,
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
    const data = info.mesh;
    const face = info.faces[info.bucket];
    const P = face.positions;
    for (let t = 0; t < face.triTile.length; t++) {
      const ref = data.tiles[face.triTile[t]];
      const k = key(ref);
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
