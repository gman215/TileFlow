import React, { useEffect, useRef, useState } from 'react';
import { api, NoBackendError, type ProjectSummaryDTO } from '../../api/client';
import { useOnline } from '../../hooks/useOnline';
import { isNetworkFailure, useLocalStore, type ProjectMeta } from '../../offline/localProject';
import { exportProject, importFile } from '../../offline/projectFile';
import { deleteProject, dismissMessage, newProject, openProject, refreshList, renameProject, saveCopy, useProjects } from '../../offline/projects';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { announce } from '../Shell/Announcer';

const BTN = 'btn-secondary px-3 py-1.5 text-[13px] coarse:min-h-12';

/**
 * A native modal: focus stays in it, Esc closes it, and it is above every
 * sheet and drawer. Keys pressed in it never reach the canvas shortcuts.
 */
function Modal({ label, onClose, children, testId }: { label: string; onClose: () => void; children: React.ReactNode; testId: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    // Focus falls to the page when the button that had it is disabled or goes:
    // a key pressed then belongs to the canvas no more than one pressed in here.
    const onKey = (e: KeyboardEvent) => {
      if (!(e.target as Element | null)?.closest?.('dialog')) e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      d.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      data-testid={testId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto max-h-[92dvh] w-[calc(100vw-16px)] max-w-[600px] overflow-y-auto rounded-2xl bg-white p-0 text-ink shadow-2xl backdrop:bg-black/40"
    >
      <div className="p-4 sm:p-5">{children}</div>
    </dialog>
  );
}

/** What the last action did. An error stays until it is dismissed (AC-2.3). */
function MessageLine({ inDialog = false }: { inDialog?: boolean }) {
  const message = useProjects((s) => s.message);
  useEffect(() => {
    if (!message) return;
    // Behind a modal the app's live region is inert, so the line in the dialog is its own.
    if (!inDialog) announce(message.text);
    if (message.kind === 'error') return;
    const t = setTimeout(dismissMessage, 8000);
    return () => clearTimeout(t);
  }, [message, inDialog]);
  const body = message && (
    <div
      data-testid="project-message"
      data-kind={message.kind}
      className={`flex items-center gap-2 rounded-xl border py-1 pl-3 pr-1 text-[13px] ${message.kind === 'error' ? 'border-red-300 bg-red-50 text-red-800' : 'border-green-300 bg-green-50 text-green-900'}`}
    >
      <span className="min-w-0 flex-1 break-words py-1">{message.text}</span>
      <button onClick={dismissMessage} aria-label="Dismiss message" className="h-8 w-8 shrink-0 rounded-full text-[16px] hover:bg-black/5 coarse:h-12 coarse:w-12">
        ×
      </button>
    </div>
  );
  if (inDialog)
    return (
      <div role="status" className={message ? 'mt-3' : ''}>
        {body}
      </div>
    );
  return body && <div className="absolute left-1/2 top-16 z-[55] w-[min(520px,calc(100vw-16px))] -translate-x-1/2 rounded-xl shadow-xl">{body}</div>;
}

const when = (t: number | string) => {
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

/** Where a project is kept, in plain words (AC-2.1). */
export function whereKept(m: Pick<ProjectMeta, 'projectId' | 'status'>): string {
  if (!m.projectId) return 'On this device only';
  if (m.status === 'synced') return 'On the server and on this device';
  return m.status === 'pending' ? 'On this device — sent to the server when you are back online' : 'On this device, with changes the server does not have';
}

function DeviceRow({ m, isOpen, busy }: { m: ProjectMeta; isOpen: boolean; busy: boolean }) {
  const [mode, setMode] = useState<'row' | 'rename' | 'delete'>('row');
  const [name, setName] = useState(m.name);
  const both = m.projectId ? { projectId: m.projectId } : {};
  const open = async (serverVersion = false) => {
    if (await openProject({ localId: m.id, ...both, serverVersion })) useProjects.getState().setDialogOpen(false);
  };
  return (
    <li className="rounded-xl border border-hairline px-3 py-2.5" data-testid="project-row">
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 break-words text-[14px] font-semibold">{m.name}</span>
        {isOpen && <span className="shrink-0 rounded-full bg-ink px-2 py-0.5 text-[11px] font-medium text-white">Open now</span>}
      </div>
      <div className="mt-0.5 text-[12px] text-ink-muted">
        {whereKept(m)} · changed {when(m.savedAt)}
      </div>
      {mode === 'rename' ? (
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void renameProject(m.id, name);
            setMode('row');
          }}
        >
          <input autoFocus aria-label="New name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} className="input-field min-w-0 flex-1 basis-40 coarse:min-h-12" />
          <button type="submit" disabled={!name.trim()} className="btn-primary px-3 py-1.5 text-[13px] coarse:min-h-12">
            Rename
          </button>
          <button type="button" onClick={() => setMode('row')} className={BTN}>
            Cancel
          </button>
        </form>
      ) : mode === 'delete' ? (
        <div className="mt-2">
          <p className="text-[13px]">
            Delete “{m.name}” from this device? This cannot be undone.
            {m.status === 'synced' ? ' The one on the server stays.' : m.projectId ? ' The one on the server stays, without the changes made here.' : ''}
            {isOpen && ' A new, empty project opens in its place.'}
          </p>
          <div className="mt-2 flex gap-2">
            <button autoFocus onClick={() => setMode('row')} className={BTN}>
              Keep it
            </button>
            <button onClick={() => void deleteProject(m)} className="btn bg-red-700 px-3 py-1.5 text-[13px] text-white hover:bg-red-800 coarse:min-h-12" data-testid="confirm-delete">
              Delete
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {!isOpen && (
            <button onClick={() => void open()} disabled={busy} className="btn-primary px-3 py-1.5 text-[13px] coarse:min-h-12">
              Open
            </button>
          )}
          <button
            onClick={() => {
              setName(m.name);
              setMode('rename');
            }}
            className={BTN}
          >
            Rename
          </button>
          <button onClick={() => void exportProject(m.id)} className={BTN}>
            Export
          </button>
          <button onClick={() => setMode('delete')} disabled={busy} className={BTN}>
            Delete
          </button>
          {m.projectId && m.status !== 'synced' && (
            <button onClick={() => void open(true)} disabled={busy} title="The one with your changes stays, as its own project" className={BTN}>
              Open the server’s version
            </button>
          )}
        </div>
      )}
    </li>
  );
}

type ServerList = { kind: 'loading' } | { kind: 'list'; items: ProjectSummaryDTO[] } | { kind: 'none' } | { kind: 'offline' } | { kind: 'error'; text: string };

function useServerList(online: boolean, attempt: number): ServerList {
  const [state, setState] = useState<ServerList>({ kind: 'loading' });
  useEffect(() => {
    let alive = true;
    const set = (s: ServerList) => alive && setState(s);
    if (!online) {
      set({ kind: 'offline' });
      return;
    }
    set({ kind: 'loading' });
    api.listProjectSummaries().then(
      (items) => {
        useProjects.setState({ server: 'yes' });
        set({ kind: 'list', items });
      },
      (err) => {
        if (err instanceof NoBackendError) {
          useProjects.setState({ server: 'none' });
          set({ kind: 'none' });
        } else if (isNetworkFailure(err)) set({ kind: 'offline' });
        else set({ kind: 'error', text: err instanceof Error ? err.message : 'Something went wrong.' });
      }
    );
    return () => {
      alive = false;
    };
  }, [online, attempt]);
  return state;
}

function ServerSection({ devices, busy }: { devices: ProjectMeta[]; busy: boolean }) {
  const online = useOnline();
  const [attempt, setAttempt] = useState(0);
  const s = useServerList(online, attempt);
  const here = new Set(devices.map((d) => d.projectId));
  const again = (
    <button onClick={() => setAttempt((n) => n + 1)} className={`${BTN} mt-2 block`}>
      Try again
    </button>
  );
  return (
    <section className="mt-5" data-testid="server-projects" data-state={s.kind}>
      <h3 className="text-[13px] font-semibold">Only on the server</h3>
      {s.kind === 'loading' && <p className="mt-1 text-[13px] text-ink-muted">Looking for projects on the server…</p>}
      {s.kind === 'none' && <p className="mt-1 text-[13px] text-ink-muted">This site has no server. Your projects are kept in this browser only — export the ones you want to back up or move to another device.</p>}
      {s.kind === 'offline' && (
        <div className="mt-1 text-[13px] text-ink-muted">
          The server cannot be reached just now. The projects on this device work as usual.
          {online && again}
        </div>
      )}
      {s.kind === 'error' && (
        <div className="mt-1 text-[13px] text-red-700" role="alert">
          The server’s projects could not be listed: {s.text}
          {again}
        </div>
      )}
      {s.kind === 'list' && s.items.every((p) => here.has(p.id)) && <p className="mt-1 text-[13px] text-ink-muted">Nothing else there.</p>}
      {s.kind === 'list' && (
        <ul className="mt-2 space-y-2">
          {s.items
            .filter((p) => !here.has(p.id))
            .map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-hairline px-3 py-2.5" data-testid="server-row">
                <div className="min-w-0">
                  <div className="break-words text-[14px] font-semibold">{p.name}</div>
                  <div className="mt-0.5 text-[12px] text-ink-muted">On the server · changed {when(p.updatedAt)}</div>
                </div>
                <button
                  onClick={async () => {
                    if (await openProject({ projectId: p.id })) useProjects.getState().setDialogOpen(false);
                  }}
                  disabled={busy}
                  className="btn-primary shrink-0 px-3 py-1.5 text-[13px] coarse:min-h-12"
                >
                  Open
                </button>
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}

function ProjectsDialog() {
  const close = () => useProjects.getState().setDialogOpen(false);
  const devices = useProjects((s) => s.devices);
  const busy = useProjects((s) => s.switching);
  const localId = useLocalStore((s) => s.localId);
  const name = useTileFlowStore((s) => s.projectName);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => void refreshList(), []);

  return (
    <Modal label="Projects" onClose={close} testId="projects-dialog">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[18px] font-bold">Projects</h2>
        <button onClick={close} aria-label="Close" className="h-9 w-9 rounded-full text-[20px] text-ink-muted hover:bg-[#F0EFEB] coarse:h-12 coarse:w-12">
          ×
        </button>
      </div>
      <p className="mt-1 text-[13px] text-ink-secondary">
        Open now: <span className="font-semibold text-ink">{name}</span>. Changes are kept as you make them.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button onClick={async () => (await newProject()) && close()} disabled={busy} className={BTN}>
          New project
        </button>
        <button onClick={() => void saveCopy()} disabled={busy} className={BTN}>
          Save a copy
        </button>
        <button onClick={() => picker.current?.click()} disabled={busy} className={BTN}>
          Import a file
        </button>
        <button onClick={() => void exportProject(null)} className={BTN}>
          Export to a file
        </button>
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          className="hidden"
          data-testid="import-input"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            // The same file can be picked again after a refusal.
            e.target.value = '';
            if (file && (await importFile(file))) close();
          }}
        />
      </div>
      <p className="mt-2 text-[12px] text-ink-muted">A project file holds everything in the project, your prices and your client’s details included.</p>
      <MessageLine inDialog />

      <section className="mt-4" data-testid="device-projects">
        <h3 className="text-[13px] font-semibold">On this device</h3>
        {devices.length === 0 ? (
          <p className="mt-1 text-[13px] text-ink-muted">Nothing yet. A project is listed here once you change something in it.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {devices.map((m) => (
              <DeviceRow key={m.id} m={m} isOpen={m.id === localId} busy={busy} />
            ))}
          </ul>
        )}
      </section>
      <ServerSection devices={devices} busy={busy} />
    </Modal>
  );
}

/** Only when the open project could not be kept (AC-3.1): nothing else needs asking. */
function LeavingDialog({ answer }: { answer: (goOn: boolean) => void }) {
  const name = useTileFlowStore((s) => s.projectName);
  return (
    <Modal label="This project is not kept" onClose={() => answer(false)} testId="leaving-dialog">
      <h2 className="text-[16px] font-bold">“{name}” could not be kept</h2>
      <p className="mt-1 text-[13px] text-ink-secondary">This browser’s storage is full or blocked. If you go on, the last changes to this project are lost. Export it to a file first to keep them.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={() => answer(false)} className="btn-primary px-3 py-1.5 text-[13px] coarse:min-h-12">
          Stay here
        </button>
        <button onClick={() => void exportProject(null)} className={BTN}>
          Export to a file
        </button>
        <button onClick={() => answer(true)} className={BTN}>
          Go on without it
        </button>
      </div>
    </Modal>
  );
}

/**
 * The message outside the dialog. Each shell mounts it (one shows at a time), so
 * that it is over the panels and under the settings menu, which it would cover.
 */
export function ProjectMessage() {
  const covered = useProjects((s) => s.dialogOpen || s.leaving !== null);
  return covered ? null : <MessageLine />;
}

/** The list and its one question, above whichever shell is showing (018). */
export default function ProjectsHost() {
  const open = useProjects((s) => s.dialogOpen);
  const leaving = useProjects((s) => s.leaving);
  return (
    <>
      {open && <ProjectsDialog />}
      {leaving && <LeavingDialog answer={leaving} />}
    </>
  );
}

export const openProjects = () => useProjects.getState().setDialogOpen(true);
