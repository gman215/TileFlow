import React, { useEffect, useRef, useState } from 'react';
import LengthKeypad from '../Keypad/LengthKeypad';
import { useKeypadStore } from '../../store/keypadStore';
import { ProjectMessage } from '../Projects/ProjectsHost';
import TopBar from './TopBar';
import BottomSheet from './BottomSheet';
import Drawer from './Drawer';
import SidebarPanels from './SidebarPanels';
import CanvasStage from './CanvasStage';
import { ShellContext } from './ShellContext';
import { useVisualViewport } from '../../hooks/useVisualViewport';
import { useGuideStore } from '../../store/guideStore';
import { useSheetStore } from './sheetStore';

/**
 * 018 R1 — the app on a phone or a tablet. The canvas gets the screen; the
 * panels (the same components as the desktop sidebar, mounted once) open in a
 * bottom sheet on a phone and a drawer on a tablet. The whole shell follows the
 * visual viewport so the top bar — and Save — stays on screen with a keyboard up.
 */
export default function CompactShell({
  mode,
  saveLabel,
  saving,
  onSave,
  badge,
}: {
  mode: 'phone' | 'tablet';
  saveLabel: string;
  saving: boolean;
  onSave: () => void;
  badge?: React.ReactNode;
}) {
  useVisualViewport(true);
  const phone = mode === 'phone';
  const [stop, setStop] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toolsSlot, setToolsSlot] = useState<HTMLElement | null>(null);

  // A field in the sheet opening the keypad: the sheet goes to its top stop,
  // so the field shows between the bar and the keypad.
  const sheetBox = useRef<HTMLDivElement>(null);
  const keypadField = useKeypadStore((s) => s.field);
  useEffect(() => {
    if (phone && keypadField && sheetBox.current?.contains(keypadField.input)) setStop((s) => Math.max(s, 2));
  }, [phone, keypadField]);

  // 023 — the hint line's Next and a Start card choice open the panels at the step.
  const panelsRequest = useGuideStore((s) => s.panelsRequest);
  const seenRequest = useRef(panelsRequest);
  useEffect(() => {
    if (panelsRequest === seenRequest.current) return;
    seenRequest.current = panelsRequest;
    if (phone) setStop((s) => Math.max(s, 1));
    else setDrawerOpen(true);
  }, [panelsRequest, phone]);

  // 028 R1 — the notes over the stage step aside from the open drawer.
  useEffect(() => {
    useSheetStore.setState({ drawer: !phone && drawerOpen });
    return () => useSheetStore.setState({ drawer: false });
  }, [phone, drawerOpen]);

  return (
    <ShellContext.Provider value={{ mode, toolsSlot }}>
      <div
        className="fixed inset-x-0 flex flex-col overflow-hidden bg-shell"
        // Above the keypad, when it is up (018 R3): it covers nothing.
        style={{ top: 'var(--vv-top, 0px)', height: 'calc(var(--vv-height, 100dvh) - var(--keypad-h, 0px))' }}
        data-testid={`shell-${mode}`}
      >
        <TopBar
          mode={mode}
          saveLabel={saveLabel}
          saving={saving}
          onSave={onSave}
          onPanels={() => setDrawerOpen((v) => !v)}
          panelsOpen={drawerOpen}
          badge={badge}
        />
        <ProjectMessage />
        <div className="relative flex-1 overflow-hidden">
          <main className="absolute inset-0 overflow-hidden bg-stage">
            <CanvasStage />
          </main>
          <LengthKeypad />
          {phone ? (
            <div ref={sheetBox} className="contents">
              <BottomSheet stop={stop} onStop={setStop}>
                <SidebarPanels />
              </BottomSheet>
            </div>
          ) : (
            <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
              <SidebarPanels />
            </Drawer>
          )}
        </div>
        {phone && (
          <nav
            aria-label="Phone toolbar"
            data-testid="phone-toolbar"
            className="flex shrink-0 items-stretch gap-1 border-t border-white/10 bg-[#242321] px-1.5 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))]"
          >
            <button
              onClick={() => setStop((s) => (s > 0 ? 0 : 1))}
              aria-expanded={stop > 0}
              aria-label={stop > 0 ? 'Close controls' : 'Open controls'}
              className={`flex min-h-14 min-w-14 shrink-0 flex-col items-center justify-center rounded-xl px-2 text-[11px] font-semibold ${
                stop > 0 ? 'bg-white text-ink' : 'text-white/85 hover:bg-white/10'
              }`}
              data-testid="controls-button"
            >
              <span className="text-[20px] leading-none">☰</span>
              Controls
            </button>
            {/* The canvas portals its tools here (018 T3). */}
            <div ref={setToolsSlot} className="flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto" />
          </nav>
        )}
      </div>
    </ShellContext.Provider>
  );
}
