const BASE = '/api';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Request failed');
  }
  if (res.status === 204) return undefined as unknown as T;
  return res.json();
}

import type { MixPayload } from '../utils/mix';
import type { Plan, RoomShape, ShowerFloor, WallRun } from '@tileflow/geometry';
import type { OrderSettings } from '../store/orderStore';
import type { FinishState } from '../utils/finish';
import type { ProposalDraft } from '../components/Proposal/types';

export interface ProjectDTO {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  room: {
    width: number;
    height: number;
    unit: string;
    /** Drawn outline; absent for a plain rectangular room */
    shape?: RoomShape | null;
    /** A point anchor on a plain rectangle (011) */
    anchor?: { kind: 'point'; at: { x: number; y: number } } | null;
    /** 016 — the floor is a shower pan; null or absent for a flat floor */
    shower?: ShowerFloor | null;
  } | null;
  tileConfig: {
    width: number;
    height: number;
    grout: number;
    pattern: string;
    alpha: number;
    beta: number;
    /** 011 — saved since anchors depend on it; absent on older projects */
    alignment?: 'optimize' | 'center-tile' | 'center-grout';
  } | null;
  /** Floor plan (008); null or absent for a single-room project */
  plan?: Plan | null;
  /** 012 — pieces per box by tile product; absent on older projects */
  boxes?: Record<string, number> | null;
  /** 014 — tiled wall runs; absent on older projects */
  walls?: WallRun[] | null;
  /** 015 — buffers and attic stock; null or absent on a project saved before 015 */
  ordering?: OrderSettings | null;
  /** 019 — tile looks; absent on older projects (checked with `validFinishes` on load) */
  finishes?: unknown;
  /** 022 — the customer proposal draft; absent on older projects (checked with `parseDraft` on load) */
  proposal?: unknown;
  /** 017 — border, rug, angle, shuffle; absent on older projects (checked with `parseMix` on load) */
  mix?: unknown;
}

/**
 * 028 R4 — one line of the projects list: no plan, walls, looks or proposal.
 * Its own type, so a summary cannot be opened as a project by mistake.
 */
export interface ProjectSummaryDTO {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  room: { width: number; height: number; unit: string } | null;
  tileConfig: { width: number; height: number; pattern: string } | null;
}

export const api = {
  /** Every project with its full payload — heavy; kept for older callers. Prefer `listProjectSummaries`. */
  listProjects: () => request<ProjectDTO[]>('/projects'),

  /** Most recently changed first; open one with `getProject`. */
  listProjectSummaries: () => request<ProjectSummaryDTO[]>('/projects?view=summary'),

  getProject: (id: string) => request<ProjectDTO>(`/projects/${id}`),

  createProject: (data: {
    name: string;
    room: {
      width: number;
      height: number;
      unit: string;
      shape?: RoomShape | null;
    /** A point anchor on a plain rectangle (011) */
    anchor?: { kind: 'point'; at: { x: number; y: number } } | null;
    /** 016 — the floor is a shower pan; null or absent for a flat floor */
    shower?: ShowerFloor | null;
    };
    tileConfig: {
      width: number;
      height: number;
      grout: number;
      pattern: string;
      alpha: number;
      beta: number;
    /** 011 — saved since anchors depend on it; absent on older projects */
    alignment?: 'optimize' | 'center-tile' | 'center-grout';
    };
    plan?: Plan | null;
    boxes?: Record<string, number> | null;
    walls?: WallRun[] | null;
    ordering?: OrderSettings;
    finishes?: FinishState | null;
    proposal?: ProposalDraft | null;
    mix?: MixPayload | null;
  }) =>
    request<ProjectDTO>('/projects', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateProject: (
    id: string,
    data: Partial<{
      name: string;
      room: {
      width: number;
      height: number;
      unit: string;
      shape?: RoomShape | null;
    /** A point anchor on a plain rectangle (011) */
    anchor?: { kind: 'point'; at: { x: number; y: number } } | null;
    /** 016 — the floor is a shower pan; null or absent for a flat floor */
    shower?: ShowerFloor | null;
    };
      tileConfig: {
        width: number;
        height: number;
        grout: number;
        pattern: string;
        alpha: number;
        beta: number;
    /** 011 — saved since anchors depend on it; absent on older projects */
    alignment?: 'optimize' | 'center-tile' | 'center-grout';
      };
      plan: Plan | null;
      boxes: Record<string, number> | null;
      walls: WallRun[] | null;
      ordering: OrderSettings;
      finishes: FinishState | null;
      proposal: ProposalDraft | null;
      mix: MixPayload | null;
    }>
  ) =>
    request<ProjectDTO>(`/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteProject: (id: string) =>
    request<void>(`/projects/${id}`, { method: 'DELETE' }),

  saveLayout: (
    projectId: string,
    data: { layoutData: unknown; configData: unknown; score: number; label?: string }
  ) =>
    request(`/projects/${projectId}/layouts`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};
