const BASE = '/api';

/** The server answered, and the answer is no (or makes no sense): always shown. `gone`: no project with that id. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly gone = false) {
    super(message);
  }
}

/** 030 — nothing behind `/api/projects`: a static host's 404, or a page where data should be. */
export class NoBackendError extends Error {
  constructor() {
    super('This site has no server to save to.');
  }
}

/** Long enough for a project with photos on a slow uplink; a read is small. */
const SEND_TIMEOUT_MS = 120_000;
const READ_TIMEOUT_MS = 20_000;

/** The first thing a validation refusal names, so it can be acted on. */
function detail(details: unknown): string {
  const d = Array.isArray(details) ? (details[0] as { path?: unknown; message?: unknown } | undefined) : undefined;
  if (!d || typeof d.message !== 'string') return '';
  return ` (${Array.isArray(d.path) && d.path.length ? `${d.path.join('.')}: ` : ''}${d.message})`;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(options?.body ? SEND_TIMEOUT_MS : READ_TIMEOUT_MS),
    ...options,
  });
  const isJson = /\bjson\b/i.test(res.headers.get('content-type') ?? '');
  if (!res.ok) {
    const body = isJson ? ((await res.json().catch(() => null)) as { error?: unknown; details?: unknown } | null) : null;
    // Our API always words its error; a host's own 404 page (even a JSON one) does not.
    const ours = typeof body?.error === 'string' ? body.error : null;
    if ((res.status === 404 || res.status === 405) && ours === null) throw new NoBackendError();
    throw new ApiError(ours !== null ? ours + detail(body?.details) : `The server could not do that (${res.status}).`, res.status, res.status === 404);
  }
  if (res.status === 204) return undefined as unknown as T;
  if (!isJson) throw new NoBackendError();
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError('The server sent an answer that could not be read.', res.status);
  }
}

const unreadable = () => new ApiError('The server sent an answer that could not be read.', 200);
/** A project answer must at least name itself: adopting a missing id would lose track of the project. */
const asProject = <T extends { id?: unknown }>(p: T): T => {
  if (!p || typeof p !== 'object' || typeof p.id !== 'string') throw unreadable();
  return p;
};

import type { MixPayload } from '../utils/mix';
import type { Plan, RoomShape, CurbTile, ShowerFloor, WallRun } from '@tileflow/geometry';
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
    /** 039 — its curb's tile */
    curbTile?: CurbTile | null;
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
  /** 022 — the customer proposal draft; absent on older projects (checked with `readDraft` on load) */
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
  listProjectSummaries: () => request<ProjectSummaryDTO[]>('/projects?view=summary').then((list) => {
      if (!Array.isArray(list)) throw unreadable();
      return list.map(asProject);
    }),

  getProject: (id: string) => request<ProjectDTO>(`/projects/${encodeURIComponent(id)}`).then(asProject),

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
    /** 039 — its curb's tile */
    curbTile?: CurbTile | null;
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
    }).then(asProject),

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
    /** 039 — its curb's tile */
    curbTile?: CurbTile | null;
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
    request<ProjectDTO>(`/projects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }).then(asProject),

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
