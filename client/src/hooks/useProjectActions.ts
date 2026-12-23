import { useState } from 'react';
import type { Unit } from '@tileflow/geometry';
import { useTileFlowStore } from '../store/tileFlowStore';
import { mixPayload, parseMix } from '../utils/mix';
import { api, type ProjectDTO } from '../api/client';
import { systemForUnit } from '../utils/measurements';
import { useOrderStore, orderSettingsOf, parseOrderSettings, SINGLE_ROOM } from '../store/orderStore';
import { finishesPayload, validFinishes } from '../utils/finish';
import { parseDraft, proposalPayload, useProposalStore } from '../store/proposalStore';
import { isNetworkFailure, markPending, markSynced } from '../offline/localProject';
import { validShower } from '../utils/shower';

/**
 * Save / load logic for the current project, shared by the header Save
 * button and the sidebar ProjectPanel. Purely a presentation-layer helper —
 * it reads/writes the existing store and API client only.
 */
export function useProjectActions() {
  const projectId = useTileFlowStore((s) => s.projectId);
  const projectName = useTileFlowStore((s) => s.projectName);
  const setProjectId = useTileFlowStore((s) => s.setProjectId);
  const setProjectName = useTileFlowStore((s) => s.setProjectName);

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const handleSave = async () => {
    setSaving(true);
    setMessage('');
    const data = projectPayload();
    try {
      // 018 R5 — no network: keep it on this device, and say what happens next.
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new TypeError('offline');
      if (projectId) {
        await api.updateProject(projectId, data);
        await markSynced(data, projectId);
        setMessage('Saved!');
      } else {
        const project = await api.createProject(data);
        setProjectId(project.id);
        await markSynced(data, project.id);
        setMessage('Created!');
      }
    } catch (err: any) {
      if (isNetworkFailure(err)) {
        await markPending(data, projectId);
        // An update is sent when the network is back; a new project is only
        // ever created on the server by pressing Create (AC-5.6).
        setMessage(projectId ? 'Offline — saved on this device; it syncs when you are back online.' : 'Offline — saved on this device. Press Create when you are back online.');
      } else {
        setMessage(`Error: ${err.message}`);
      }
    } finally {
      setSaving(false);
      setTimeout(() => setMessage(''), 3000);
    }
  };

  const handleLoad = async () => {
    try {
      // 028 R4 — the light list, then the one project in full.
      const projects = await api.listProjectSummaries();
      if (projects.length === 0) {
        setMessage('No saved projects');
        setTimeout(() => setMessage(''), 3000);
        return;
      }
      // Load most recent project
      const latest = await api.getProject(projects[0].id);
      const outcome = applyProject(latest);
      if (!outcome.ok) {
        setMessage(outcome.message);
        setTimeout(() => setMessage(''), 3000);
        return;
      }
      await markSynced(projectPayload(), latest.id);
      setMessage(`Loaded: ${latest.name}`);
      setTimeout(() => setMessage(''), 3000);
    } catch (err: any) {
      setMessage(`Error: ${err.message}`);
      setTimeout(() => setMessage(''), 3000);
    }
  };

  return {
    projectId,
    projectName,
    setProjectName,
    saving,
    message,
    handleSave,
    handleLoad,
  };
}

// ─── 018 D12 — one payload, one loader ───────────────────────────────────────
// Save and Load go through these, and so does the copy kept on this device
// (offline/localProject.ts): a project restored from IndexedDB is opened by
// exactly the code that opens one from the server.

/** The open project, as it is saved — to the server or to this device. */
export function projectPayload() {
  const { projectName, room, system, tileConfig, optimizationConfig, alignment, plan, boxSizes, wallRuns, finishes, mix } =
    useTileFlowStore.getState();
  return {
    name: projectName,
    // Persist a representative unit for the chosen system (dims are in mm)
    room: {
      width: room.width,
      height: room.height,
      unit: system === 'imperial' ? 'feet' : 'm',
      // null rather than undefined so saving a room that used to have an
      // outline actually clears it server-side.
      shape: room.shape ?? null,
      // A point anchor on a plain rectangle (011); null clears an old one.
      anchor: room.anchor ?? null,
      // 016 — a shower floor; null clears one the project used to have.
      shower: room.shower ?? null,
    },
    tileConfig: {
      width: tileConfig.width,
      height: tileConfig.height,
      grout: tileConfig.grout,
      pattern: tileConfig.pattern,
      alpha: optimizationConfig.weights.alpha,
      beta: optimizationConfig.weights.beta,
      alignment,
    },
    // In a plan, room/tileConfig above are the active room's; the plan is
    // the source of truth. null clears a plan the project used to have.
    plan: plan ?? null,
    // 012 — pieces per box per tile product; null clears an old value.
    boxes: Object.keys(boxSizes).length > 0 ? boxSizes : null,
    // 014 — wall runs; null clears runs the project used to have.
    walls: wallRuns.length > 0 ? wallRuns : null,
    // 015 — always an object, so a project saved now is never read as pre-015.
    ordering: prunedOrdering(plan?.rooms.map((r) => r.id) ?? [SINGLE_ROOM], wallRuns.map((r) => r.id)),
    // 019 — tile looks; null clears looks the project used to have.
    finishes: finishesPayload(finishes),
    // 022 — the proposal's options, prices and terms; null for none.
    proposal: proposalPayload(useProposalStore.getState()),
    // 017 — a single room's border, rug, angle and shuffle (a plan's rooms keep theirs in the plan); null for none.
    mix: plan ? null : mixPayload(tileConfig, mix),
  };
}

export type ProjectPayload = ReturnType<typeof projectPayload>;

/** A saved project, from the server or from this device (whose id may be null: never created). */
export type LoadableProject = Omit<ProjectDTO, 'id' | 'createdAt' | 'updatedAt'> & { id: string | null };

/**
 * Open a saved project. Refuses — changing nothing — a plan from a newer
 * version or one that does not validate.
 */
export function applyProject(latest: LoadableProject): { ok: true } | { ok: false; message: string } {
    // Refuse before adopting its id: a later Save would otherwise overwrite
    // a newer plan with whatever is open now.
    if (latest.plan && ![1, 2].includes((latest.plan as { version?: unknown }).version as number)) {
      return { ok: false, message: 'This project was saved by a newer version of TileFlow.' };
    }
    const store0 = useTileFlowStore.getState();
    const project = {
      projectId: latest.id,
      projectName: latest.name,
      boxSizes: validBoxes(latest.boxes),
      wallRuns: Array.isArray(latest.walls) ? latest.walls : [],
      // A project saved before 019 has no looks: the defaults (AC-5.2).
      finishes: validFinishes(latest.finishes),
      system: latest.room ? systemForUnit(latest.room.unit as Unit) : store0.system,
    };
    if (latest.plan) {
      if (!store0.loadPlan(latest.plan, project)) {
        return { ok: false, message: 'This plan could not be opened.' };
      }
      // Only once the plan was accepted (AC-5.4).
      useTileFlowStore.setState({ mix: null });
      useOrderStore.getState().load(parseOrderSettings(latest.ordering));
      useProposalStore.getState().load(parseDraft(latest.proposal));
      return { ok: true };
    }
    store0.setProjectId(project.projectId);
    store0.setProjectName(project.projectName);
    useTileFlowStore.setState({ boxSizes: project.boxSizes, finishes: project.finishes });
    useOrderStore.getState().load(parseOrderSettings(latest.ordering));
    useProposalStore.getState().load(parseDraft(latest.proposal));
    // 029 R4 — an offer already made with the floor in it keeps it: leaving it out now
    // would call that option out of date.
    const quotedFloor = useProposalStore.getState().options.some((o) => o.surfaces.some((x) => x.kind === 'floor'));
    if (quotedFloor && useOrderStore.getState().floor === undefined) useOrderStore.getState().setFloor(true);
    store0.loadWallRuns(project.wallRuns);

    // A single-room project: leave any open plan first.
    if (store0.plan) useTileFlowStore.setState({ plan: null, derived: null, activeRoomId: null, roomLayouts: {}, roomOrigins: {} });

    if (latest.room) {
      // Server stores dimensions in mm
      const store = useTileFlowStore.getState();
      const shape = latest.room.shape;

      // Guard the payload: an outline needs at least a triangle to be a room.
      if (shape && (shape.boundary?.vertices?.length ?? 0) >= 3) {
        store.setRoomShape({
          boundary: shape.boundary,
          holes: shape.holes ?? [],
          referenceWall: shape.referenceWall,
          ...(shape.anchor ? { anchor: shape.anchor } : {}),
        });
      } else {
        // Back to a plain rectangle first — width/height are read-only while
        // an outline is in place.
        store.setRoomShape(undefined);
        store.setRoomWidthMM(latest.room.width);
        store.setRoomHeightMM(latest.room.height);
        if (latest.room.anchor?.kind === 'point') {
          const r = useTileFlowStore.getState().room;
          useTileFlowStore.setState({ room: { ...r, anchor: latest.room.anchor } });
        }
      }
      // 016 — the shower is the saved one, or none (the setters above carry the old one over).
      const shower = validShower(latest.room.shower);
      const { shower: _old, ...flat } = useTileFlowStore.getState().room;
      useTileFlowStore.setState({ room: shower ? { ...flat, shower } : flat });
      store.setSystem(project.system);
    }
    // 017 — a project saved before 017 has none: no border, no rug (AC-6.1).
    const mix = parseMix(latest.mix);
    useTileFlowStore.setState({ mix: mix?.border || mix?.inlay ? { ...(mix.border ? { border: mix.border } : {}), ...(mix.inlay ? { inlay: mix.inlay } : {}) } : null });
    if (latest.tileConfig) {
      const tc = latest.tileConfig;
      useTileFlowStore.setState({
        tileConfig: {
          width: tc.width,
          height: tc.height,
          grout: tc.grout,
          pattern: tc.pattern as any,
          ...(mix?.angle !== undefined ? { angle: mix.angle } : {}),
          ...(mix?.seed !== undefined ? { seed: mix.seed } : {}),
        },
      });
      useTileFlowStore.getState().setAlpha(tc.alpha);
      useTileFlowStore.getState().setBeta(tc.beta);
      if (tc.alignment === 'optimize' || tc.alignment === 'center-tile' || tc.alignment === 'center-grout') {
        useTileFlowStore.getState().setAlignment(tc.alignment);
      }
    }
    useTileFlowStore.setState({
      shapePast: [],
      shapeFuture: [],
      aiSnapshot: null,
      shapeProposal: null,
      manualOffsets: {},
      layout: null,
      viewEpoch: store0.viewEpoch + 1,
    });

    return { ok: true };
}

/** 015 — the order settings to save, without overrides for rooms or runs that are gone. */
function prunedOrdering(roomIds: string[], runIds: string[]) {
  const s = orderSettingsOf(useOrderStore.getState());
  const keep = (rec: Record<string, number>, ids: string[]) => Object.fromEntries(Object.entries(rec).filter(([k]) => ids.includes(k)));
  return { ...s, rooms: keep(s.rooms, roomIds), runs: keep(s.runs, runIds) };
}

/** Keep only well-formed entries — a stored value is still outside input. */
function validBoxes(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (/^(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/.test(k) && typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 10000) out[k] = v;
  }
  return out;
}
