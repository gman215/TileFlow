import React, { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { createPortal } from 'react-dom';
import { readyToReload } from '../../offline/projects';

/** A file of the app that did not arrive, in the words of Chrome, Firefox and Safari, and of Vite for a stylesheet. */
export const isLoadError = (err: unknown): boolean =>
  /dynamically imported module|importing a module script failed|unable to preload css/i.test(err instanceof Error ? err.message : String(err));

/** Offline with no service worker yet (a first visit), a reload would lose the app that is still on screen. */
export const canReload = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false || Boolean(navigator.serviceWorker?.controller);

/** Reload once the work is written; stays when the user would rather (AC-4.3). */
export async function reloadSafely(): Promise<void> {
  if (await readyToReload()) window.location.reload();
}

// ─── Loading a part again ────────────────────────────────────────────────────

/** Goes up with every "Try again". */
let attempt = 0;

/**
 * `React.lazy` remembers a failure for good. This asks for the file again, but only
 * after a "Try again": on every render it would ask without end.
 */
export function lazyPart<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): ComponentType<P> {
  let part: LazyExoticComponent<ComponentType<P>> | null = null;
  let failedAt: number | null = null;
  return function LazyPart(props: P) {
    if (!part || (failedAt !== null && failedAt !== attempt)) {
      failedAt = null;
      part = lazy(() =>
        load().catch((err) => {
          failedAt = attempt;
          throw err;
        })
      );
    }
    const Part = part as unknown as ComponentType<P>;
    return <Part {...props} />;
  };
}

/** Tests: what "Try again" does. */
export const countAttempt = () => void attempt++;

// ─── The boundary ────────────────────────────────────────────────────────────

interface Props {
  /** The part, as a sentence starts: "The 3D view", "Job mode". */
  what: string;
  /** A way back, where there is one. */
  onClose?: () => void;
  closeLabel?: string;
  /** Over the whole screen, as the part itself is. */
  overlay?: boolean;
  /** On the dark stage. */
  dark?: boolean;
  children: React.ReactNode;
}

export function partMessage(what: string, err: unknown, online: boolean): string {
  if (!isLoadError(err)) return `${what} stopped working. The rest of the app still works.`;
  return online ? `${what} could not be loaded. Reload to get the latest version of the app.` : `${what} could not be loaded: you are offline. Try again when you have a connection.`;
}

/** 036 R3 — one part of the planner: when it fails, it says so in its own place and the rest goes on. */
export default class PartBoundary extends React.Component<Props, { error: unknown; failed: boolean }> {
  state = { error: null as unknown, failed: false };
  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }
  retry = () => {
    countAttempt();
    this.setState({ error: null, failed: false });
  };
  render() {
    if (!this.state.failed) return this.props.children;
    const { what, onClose, closeLabel = 'Close', overlay, dark } = this.props;
    const button = 'btn-secondary px-3 py-1.5 text-[13px] coarse:min-h-12 coarse:min-w-12';
    const box = (
      <div role="alert" data-testid="part-failed" className={`p-4 text-[13px] ${dark ? 'text-white/85' : 'text-ink'} ${overlay ? 'w-full max-w-md rounded-2xl bg-white shadow-2xl' : ''}`}>
        <p>{partMessage(what, this.state.error, navigator.onLine !== false)}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={this.retry} className={button}>
            Try again
          </button>
          {canReload() && (
            <button onClick={() => void reloadSafely()} className={button}>
              Reload
            </button>
          )}
          {onClose && (
            <button onClick={onClose} className={button}>
              {closeLabel}
            </button>
          )}
        </div>
      </div>
    );
    return overlay ? createPortal(<div className="print-chrome fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4">{box}</div>, document.body) : box;
  }
}
