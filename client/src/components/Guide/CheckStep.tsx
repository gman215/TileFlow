import React, { useMemo, useState } from 'react';
import { layoutQuality } from '@tileflow/geometry';
import { activeMix, useTileFlowStore } from '../../store/tileFlowStore';
import { useSetOutOptions } from '../../hooks/useSetOutOptions';
import { checkHeadline, checkRows, cardVerdict, type CheckRow } from '../../utils/guide';
import { formatWaste } from '../../utils/measurements';
import { anchorOf, cardText, chooseFixes, matchVariant, type Fix } from './setout';
import { applyVariant, TONE_TEXT } from './SetOutStep';
import RunCheck from './RunCheck';
import StairCheck from '../Stairs/StairCheck';
import type { JobScope } from '../Job/useJobData';
import ShowerCheck from './ShowerCheck';
import SetOutSheet from '../Print/SetOutSheet';
import JobMode from '../Job/JobMode';
import { openProposal } from '../Proposal/ProposalButton';
import EstimatePanel from '../AI/EstimatePanel';
import MaterialsPanel from '../Controls/MaterialsPanel';
import TakeoffPanel from '../Controls/TakeoffPanel';
import AssistantPanel from '../AI/AssistantPanel';
import PartBoundary from '../Shell/PartBoundary';
import ProjectPanel from '../Controls/ProjectPanel';
import type { SpaceKind } from '../../utils/guide';

const DOT: Record<CheckRow['tone'], string> = { good: 'bg-green-600', warn: 'bg-amber-500', bad: 'bg-red-600' };

/**
 * 023 R4/R5 — step 5: is this layout good, in plain words with one-click fixes,
 * then what to take to the job. Every figure is the engine's (`layoutQuality`
 * of the layout on screen; the fixes from the set-out cards' layouts).
 */
export default function CheckStep({ kind }: { kind: SpaceKind }) {
  return (
    <>
      {kind === 'stairs' ? <StairCheck /> : kind === 'walls' ? <RunCheck /> : <QualityCheck />}
      {kind !== 'walls' && kind !== 'stairs' && <ShowerCheck />}
      <JobActions scope={kind === 'stairs' ? 'stair' : kind === 'walls' ? 'run' : 'floor'} />
      <MaterialsPanel />
      <PartBoundary what="The cost estimate">
        <EstimatePanel />
      </PartBoundary>
      {kind === 'plan' && <TakeoffPanel />}
      <PartBoundary what="The assistant">
        <AssistantPanel />
      </PartBoundary>
      <ProjectPanel />
    </>
  );
}

function QualityCheck() {
  const layout = useTileFlowStore((s) => s.layout);
  const baseRoom = useTileFlowStore((s) => s.room);
  // 017 — the field round a border or rug: its cuts are judged against the border's edge.
  const mix = useTileFlowStore(activeMix);
  const room = useMemo(() => (mix && (mix.border || mix.inlay) ? { ...baseRoom, mix } : baseRoom), [baseRoom, mix]);
  const tile = useTileFlowStore((s) => s.tileConfig);
  const alignment = useTileFlowStore((s) => s.alignment);
  const system = useTileFlowStore((s) => s.system);
  const isComputing = useTileFlowStore((s) => s.isComputing);
  const roomName = useTileFlowStore((s) => (s.plan ? s.plan.rooms.find((r) => r.id === s.activeRoomId)?.name : null));
  const set = useSetOutOptions(true);
  const quality = useMemo(() => (layout ? layoutQuality(layout, tile, room) : null), [layout, tile, room]);

  if (!quality) {
    return <p className="px-4 py-4 text-[12px] text-ink-muted">{isComputing ? 'Working out the layout…' : 'No layout yet — set the space and the tile first.'}</p>;
  }
  const rows = checkRows(quality, system, set.islands, set.until);
  const headline = checkHeadline(quality, set.islands, set.until);
  const currentId = matchVariant(set.variants, alignment, anchorOf(room))?.id ?? 'current';
  const fixes = set.computing ? [] : chooseFixes(currentId, set.variants, set.options);
  const fixFor = (row: CheckRow['id']): Fix | undefined =>
    row === 'smallest' ? undefined : fixes.find((f) => f.row === row);

  return (
    <section className="space-y-2 px-4 py-4" aria-label="Layout check" data-testid="quality-check">
      <div className={`text-[14px] font-semibold ${headline.tone === 'good' ? 'text-green-700' : 'text-amber-800'}`} data-testid="check-headline">
        {headline.text}
      </div>
      {roomName && <div className="text-[11px] text-ink-muted">For {roomName} — click another room to check it.</div>}
      <ul className="space-y-2">
        {rows.map((row) => {
          const fix = row.tone === 'good' ? undefined : fixFor(row.id);
          return (
            <li key={row.id} className="text-[12px] leading-snug text-ink" data-testid={`check-${row.id}`}>
              <div className="flex items-start gap-2">
                <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${DOT[row.tone]}`} aria-hidden />
                <span>{row.text}</span>
              </div>
              {fix && <FixButton fix={fix} system={system} islands={set.islands} until={set.until} />}
              {!fix && row.id === 'thin' && row.tone !== 'good' && !set.computing && (
                <p className="ml-4 mt-1 text-[11px] text-ink-muted">
                  No start point avoids them in this room. Put them where they hide: under a vanity or toe-kick, behind the
                  toilet, at the back of a closet — or try another tile size.
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {set.computing && <p className="text-[11px] text-ink-muted">Comparing other set-outs…</p>}
    </section>
  );
}

function FixButton({ fix, system, islands, until }: { fix: Fix; system: 'imperial' | 'metric'; islands: number; until: number }) {
  const { label } = cardText(fix.variant, { islands });
  const verdict = cardVerdict(fix.option.quality, system, islands, until);
  return (
    <button
      onClick={() => applyVariant(fix.variant)}
      className="ml-4 mt-1 block rounded-lg border border-hairline bg-white px-2.5 py-1.5 text-left text-[11px] hover:bg-[#F7F6F3] coarse:min-h-12"
      data-testid={`fix-${fix.row}`}
    >
      <span className="font-semibold text-ink">Try “{label}”</span>
      <span className={`block ${TONE_TEXT[verdict.tone]}`}>
        {verdict.text} · waste {formatWaste(fix.option.wastePct)}
      </span>
    </button>
  );
}

function JobActions({ scope }: { scope: JobScope }) {
  const hasLayout = useTileFlowStore((s) => (scope !== 'floor' || s.layout !== null));
  const isComputing = useTileFlowStore((s) => s.isComputing);
  const [sheet, setSheet] = useState(false);
  const [job, setJob] = useState(false);
  const action = (title: string, body: string, onClick: () => void, testId: string, disabled = false) => (
    <button
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className="w-full rounded-lg border border-hairline px-3 py-2 text-left hover:bg-[#F7F6F3] disabled:cursor-not-allowed disabled:opacity-50 coarse:min-h-12"
    >
      <div className="text-[12px] font-semibold text-ink">{title}</div>
      <div className="text-[11px] text-ink-muted">{body}</div>
    </button>
  );
  return (
    <section className="space-y-1.5 px-4 py-4" aria-label="Take it to the job">
      <h3 className="section-header">Take it to the job</h3>
      {action('Print the set-out sheet', 'Start lines, the cut list and the order on one page — or save it as a PDF.', () => setSheet(true), 'job-print', !hasLayout || isComputing)}
      {action('Job mode', 'On your phone at the saw: tick off each cut, joint marks from the start lines.', () => setJob(true), 'job-mode', !hasLayout)}
      {action('Customer proposal', 'Options, prices and a page your client can accept.', openProposal, 'job-proposal')}
      {sheet && <SetOutSheet onClose={() => setSheet(false)} />}
      {job && <JobMode scope={scope} onClose={() => setJob(false)} />}
    </section>
  );
}
