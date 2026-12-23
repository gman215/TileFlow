import React, { useEffect, useRef, useState } from 'react';
import { useSiteStore } from '../../store/siteStore';
import { useTileFlowStore } from '../../store/tileFlowStore';
import type { MeterUnit } from '../../utils/measurements';
import { UnitToggle } from './TopBar';
import { openProjects } from '../Projects/ProjectsHost';
import { openProposal } from '../Proposal/ProposalButton';

const METERS: { value: MeterUnit; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'm', label: 'm' },
  { value: 'mm', label: 'mm' },
  { value: 'ft', label: 'ft (decimal)' },
  { value: 'in', label: 'in' },
];

/**
 * 018 — the settings for working on site: laser meter unit (R4), keypad
 * rounding (R3), sun mode (R6). On a phone it is also where the units and help
 * live (AC-1.4), since the bar has room only for Save.
 */
export default function SettingsMenu({ phone = false, desktop = false }: { phone?: boolean; desktop?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { meterUnit, roundTo, sun, set } = useSiteStore();
  const system = useTileFlowStore((s) => s.system);
  const setHelpOpen = useTileFlowStore((s) => s.setHelpOpen);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const seg = (active: boolean) =>
    `min-h-11 coarse:min-h-12 flex-1 rounded-lg border px-2 text-[13px] font-medium ${
      active ? 'border-ink bg-ink text-white' : 'border-hairline bg-[#F0EFEB] text-[#57554F] hover:bg-hairline'
    }`;

  return (
    <div ref={box} className="relative shrink-0">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={phone ? 'Menu' : 'Settings'}
        aria-expanded={open}
        title="Settings — laser meter, rounding, sun mode"
        className={
          desktop
            ? 'h-8 w-8 rounded-full border border-hairline text-[14px] text-ink-secondary hover:bg-[#F0EFEB]'
            : 'h-12 w-12 rounded-full border border-hairline text-[18px] text-ink-secondary hover:bg-[#F0EFEB]'
        }
      >
        {phone ? '⋯' : '⚙'}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Settings"
          className="absolute right-0 top-full z-[60] mt-2 w-[min(340px,calc(100vw-16px))] space-y-4 rounded-xl border border-hairline bg-white p-4 text-ink shadow-2xl"
        >
          {phone && (
            <>
              <div>
                <div className="mb-1.5 text-[13px] font-semibold">Units</div>
                <UnitToggle large />
              </div>
              <button
                onClick={() => {
                  setOpen(false);
                  setHelpOpen(true);
                }}
                className="min-h-12 w-full rounded-lg border border-hairline text-[15px] font-medium hover:bg-[#F0EFEB]"
              >
                Help and examples
              </button>
            </>
          )}
          {!desktop && (
            // 030 — the bar has room for Save only.
            <button
              onClick={() => {
                setOpen(false);
                openProjects();
              }}
              className="min-h-12 w-full rounded-lg border border-hairline text-[15px] font-medium hover:bg-[#F0EFEB]"
              data-testid="menu-projects"
            >
              Your projects
            </button>
          )}
          {!desktop && (
            // 022 — the proposal, where the bar has no room for its button (a phone; a tablet under 768 px).
            <button
              onClick={() => {
                setOpen(false);
                openProposal();
              }}
              className={`min-h-12 w-full rounded-lg border border-hairline text-[15px] font-medium hover:bg-[#F0EFEB] ${phone ? '' : 'md:hidden'}`}
              data-testid="menu-proposal"
            >
              Proposal for your client
            </button>
          )}
          <label className="flex min-h-12 items-center justify-between gap-3">
            <span>
              <span className="block text-[13px] font-semibold">Sun mode</span>
              <span className="block text-[12px] text-ink-muted">High contrast, larger text for outdoors</span>
            </span>
            <input
              type="checkbox"
              checked={sun}
              onChange={(e) => set({ sun: e.target.checked })}
              className="h-6 w-6 accent-ink"
              data-testid="sun-toggle"
            />
          </label>
          <div>
            <div className="text-[13px] font-semibold">Laser meter</div>
            <p className="mb-1.5 text-[12px] leading-snug text-ink-muted">
              Pair the meter as a Bluetooth keyboard (Leica DISTO keyboard mode, or SerialMagic Keys),
              tap a length and measure: the number fills it and Enter moves to the next wall. Pick the
              unit the meter is set to.
            </p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Laser meter unit">
              {METERS.map((m) => (
                <button key={m.value} onClick={() => set({ meterUnit: m.value })} aria-pressed={meterUnit === m.value} className={seg(meterUnit === m.value)}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          {system === 'imperial' && (
            <div>
              <div className="mb-1.5 text-[13px] font-semibold">Round keypad and meter lengths to</div>
              <div className="flex gap-1.5" role="group" aria-label="Round to">
                {([8, 16, 32] as const).map((d) => (
                  <button key={d} onClick={() => set({ roundTo: d })} aria-pressed={roundTo === d} className={seg(roundTo === d)}>
                    1/{d} in
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
