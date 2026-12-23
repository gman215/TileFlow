import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { canRedo, canUndo } from '../../store/history';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useShell } from '../Shell/ShellContext';
import ToolIcon from './ToolIcon';

/**
 * 033 R2 — undo and redo where the floor's toolbar is not: the wall view and
 * the floor in 3D. On a phone they are in the bottom bar, as the floor's are.
 */
export default function UndoRedo() {
  const { toolsSlot } = useShell();
  const undoable = useTileFlowStore(canUndo);
  const redoable = useTileFlowStore(canRedo);
  const undo = useTileFlowStore((s) => s.undoShape);
  const redo = useTileFlowStore((s) => s.redoShape);
  const button = (name: 'undo' | 'redo', act: () => void, can: boolean) => {
    const label = name === 'undo' ? 'Undo' : 'Redo';
    return (
      <button
        onClick={act}
        disabled={!can}
        title={name === 'undo' ? 'Undo (Ctrl+Z)' : 'Redo (Ctrl+Shift+Z)'}
        aria-label={label}
        className={
          toolsSlot
            ? 'flex min-h-14 min-w-14 shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold text-white/85 disabled:opacity-30'
            : 'rounded-full p-1.5 text-white/75 hover:bg-white/10 hover:text-white disabled:opacity-30 coarse:flex coarse:min-h-12 coarse:min-w-12 coarse:items-center coarse:justify-center'
        }
      >
        <ToolIcon name={name} />
        {toolsSlot && label}
      </button>
    );
  };
  const pair = (
    <div role="toolbar" aria-label="History" className={toolsSlot ? 'flex items-stretch gap-1' : 'flex items-center'} data-testid="undo-redo">
      {button('undo', undo, undoable)}
      {button('redo', redo, redoable)}
    </div>
  );
  return toolsSlot ? createPortal(pair, toolsSlot) : pair;
}

/** A focused control whose own undo would do nothing, so Ctrl+Z is the project's. */
function noTextUndo(el: HTMLElement): boolean {
  if (el.tagName === 'SELECT') return true;
  if (el.tagName !== 'INPUT') return false;
  const input = el as HTMLInputElement;
  if (['checkbox', 'radio', 'color', 'range'].includes(input.type)) return true;
  // The length box has the focus all the while a wall is drawn (008).
  return (el.hasAttribute('data-draw-length') && input.value === '') || (el.hasAttribute('data-length-field') && !el.hasAttribute('data-typed'));
}

/** Ctrl/⌘+Z, Ctrl/⌘+Shift+Z and Ctrl/⌘+Y, whichever view is on the stage. */
export function useUndoKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || e.altKey || (key !== 'z' && key !== 'y')) return;
      const el = e.target as HTMLElement | null;
      if (el && (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) || el.isContentEditable) && !noTextUndo(el)) return;
      // Job mode, the sheet, the proposal and dialogs cover the design: nothing changes
      // unseen. (The Start card covers only the stage; the panels beside it work.)
      if (document.querySelector('.fixed[aria-modal="true"], .print-root, dialog[open]')) return;
      e.preventDefault();
      const s = useTileFlowStore.getState();
      if (key === 'y' || e.shiftKey) s.redoShape();
      else s.undoShape();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
