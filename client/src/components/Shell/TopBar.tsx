import React from 'react';
import { useTileFlowStore } from '../../store/tileFlowStore';
import type { MeasurementSystem } from '../../utils/measurements';
import ProposalButton from '../Proposal/ProposalButton';
import SettingsMenu from './SettingsMenu';

const SYSTEMS: { value: MeasurementSystem; label: string }[] = [
  { value: 'imperial', label: 'Imperial' },
  { value: 'metric', label: 'Metric' },
];

/** 2×2 tile-grid logo mark. */
export function LogoMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
      <rect x="0" y="0" width="22" height="22" rx="5" fill="#1B1B19" />
      <rect x="5" y="5" width="5" height="5" rx="1" fill="#8FB3D9" />
      <rect x="12" y="5" width="5" height="5" rx="1" fill="#FFFFFF" />
      <rect x="5" y="12" width="5" height="5" rx="1" fill="#FFFFFF" />
      <rect x="12" y="12" width="5" height="5" rx="1" fill="#E0A074" />
    </svg>
  );
}

export function UnitToggle({ large = false }: { large?: boolean }) {
  const system = useTileFlowStore((s) => s.system);
  const setSystem = useTileFlowStore((s) => s.setSystem);

  return (
    <div className="flex rounded-lg overflow-hidden border border-hairline">
      {SYSTEMS.map(({ value, label }) => (
        <button
          key={value}
          onClick={() => setSystem(value)}
          aria-pressed={system === value}
          className={`${large ? 'min-h-12 flex-1 px-4 text-[15px]' : 'px-3 py-1.5 text-[12px]'} font-medium transition-colors ${
            system === value
              ? 'bg-ink text-white'
              : 'bg-[#F0EFEB] text-[#57554F] hover:bg-hairline'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * 018 R1 — the top bar on a phone or a tablet. Save is always here, at the
 * top, never in a bottom bar an on-screen keyboard can cover (AC-1.6).
 */
export default function TopBar({
  mode,
  saveLabel,
  saving,
  onSave,
  onPanels,
  panelsOpen,
  badge,
}: {
  mode: 'phone' | 'tablet';
  saveLabel: string;
  saving: boolean;
  onSave: () => void;
  onPanels?: () => void;
  panelsOpen?: boolean;
  badge?: React.ReactNode;
}) {
  const projectName = useTileFlowStore((s) => s.projectName);
  const setHelpOpen = useTileFlowStore((s) => s.setHelpOpen);
  const phone = mode === 'phone';

  return (
    <header
      className="flex h-14 shrink-0 items-center gap-2 border-b border-hairline bg-white px-2 sm:px-3"
      data-testid="top-bar"
    >
      {!phone && onPanels && (
        <button
          onClick={onPanels}
          aria-label={panelsOpen ? 'Close panels' : 'Open panels'}
          aria-expanded={panelsOpen}
          className="flex h-12 min-w-12 items-center justify-center rounded-lg border border-hairline px-3 text-[14px] font-medium text-ink hover:bg-[#F0EFEB]"
        >
          ☰ <span className="ml-1.5">Panels</span>
        </button>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
        <span className="shrink-0">
          <LogoMark />
        </span>
        {/* The wordmark only where there is room for it beside the badge (018 T9). */}
        {!phone && <span className="hidden text-[15px] font-bold tracking-tight text-ink md:inline">TileFlow</span>}
        {!phone && <span className="hidden select-none text-sm text-ink-muted md:inline">/</span>}
        <span className="min-w-0 truncate text-sm text-ink-secondary" data-testid="project-name">
          {projectName}
        </span>
      </div>
      {badge}
      {!phone && (
        <>
          <button
            onClick={() => setHelpOpen(true)}
            aria-label="Help"
            className="h-12 w-12 shrink-0 rounded-full border border-hairline text-[15px] font-semibold text-ink-secondary hover:bg-[#F0EFEB]"
          >
            ?
          </button>
          <UnitToggle />
          {/* 022 — in the bar from 768 px; narrower, it is in the ⋯/⚙ menu (the badge needs the room). */}
          <ProposalButton large />
        </>
      )}
      <button
        onClick={onSave}
        disabled={saving}
        className="btn-primary min-h-12 shrink-0 px-4 text-[15px]"
        data-testid="save"
      >
        {saving ? 'Saving…' : saveLabel}
      </button>
      <SettingsMenu phone={phone} />
    </header>
  );
}
