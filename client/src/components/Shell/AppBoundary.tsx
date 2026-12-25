import React, { useEffect, useState } from 'react';
import { exportProject } from '../../offline/projectFile';
import { keepNow, newProject } from '../../offline/projects';
import { ProjectMessage } from '../Projects/ProjectsHost';
import { canReload } from './PartBoundary';

/**
 * 036 AC-3.2, 3.3 — the planner itself failed. The autosave is gone with it, so the
 * work is written here first, and "saved" is said only when that worked. If the
 * project is what breaks the app, a reload opens it again: hence the way to a new one.
 */
function AppFailed({ again }: { again: () => void }) {
  const [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => void keepNow().then(setKept), []);
  const button = 'btn-secondary min-h-12 px-4 text-[14px]';
  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-shell p-6 text-ink" data-testid="app-failed">
      <ProjectMessage />
      <div role="alert" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-sm">
        <h1 className="text-[17px] font-bold">TileFlow stopped working</h1>
        <p className="mt-2 min-h-[3em] text-[14px] text-ink-secondary" data-testid="app-failed-kept" data-kept={String(kept)}>
          {kept === null
            ? 'Saving your work on this device…'
            : kept
              ? 'Your work is saved on this device. Reload to go on with it.'
              : 'Your last changes could not be saved on this device. Save the project to a file before you reload.'}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {canReload() && (
            <button onClick={() => window.location.reload()} disabled={kept === null} className="btn-primary min-h-12 px-4 text-[14px]">
              Reload
            </button>
          )}
          <button onClick={() => void exportProject(null)} className={button}>
            Save to a file
          </button>
          {kept && (
            <button onClick={async () => (await newProject()) && again()} title="If it stops again after a reload. This project stays in Projects." className={button}>
              Start a new project
            </button>
          )}
        </div>
      </div>
    </main>
  );
}

export default class AppBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <AppFailed again={() => this.setState({ failed: false })} /> : this.props.children;
  }
}
