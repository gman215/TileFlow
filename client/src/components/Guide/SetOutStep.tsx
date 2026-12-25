import React, { useMemo } from 'react';
import type { Room, SetOutOption } from '@tileflow/geometry';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { useSetOutOptions } from '../../hooks/useSetOutOptions';
import OptimizationPanel, { CentreOn, FineTune } from '../Controls/OptimizationPanel';
import { anchorLabel } from '../Canvas/anchorPick';
import { cardVerdict, type Tone } from '../../utils/guide';
import { formatWaste } from '../../utils/measurements';
import { anchorOf, cardText, matchVariant, sameAnchor, type SetOutVariant } from './setout';
import { ALIGNMENTS } from '../Controls/OptimizationPanel';
import RunCards from './RunCards';

const FULL = '#8FB3D9';
const CUT = '#E0A074';
const THIN = '#E25646';
const FLOOR = '#26241F';

export const TONE_TEXT: Record<Tone, string> = { good: 'text-green-700', warn: 'text-amber-700', bad: 'text-red-700' };

/** Apply a card through the store's own actions (design D5): alignment first, then the anchor. One undo step (033). */
export const applyVariant = (v: SetOutVariant) => useTileFlowStore.getState().asOneStep(() => apply(v));

function apply(v: SetOutVariant) {
  const st = useTileFlowStore.getState();
  if (v.turned) {
    st.setTileOrientation(st.tileConfig.width >= st.tileConfig.height ? 'vertical' : 'horizontal');
    return;
  }
  st.setAlignment(v.alignment);
  if (!sameAnchor(anchorOf(st.room), v.anchor)) useTileFlowStore.getState().setLayoutAnchor(v.anchor);
}

/**
 * 023 R3 — step 4 for a floor: where the tiles start, as pictures of this room.
 * A wall run gets 025's run cards; a room in a pattern group shares one
 * layout, so it gets the group's control.
 */
export default function SetOutStep({ walls }: { walls: boolean }) {
  const set = useSetOutOptions(!walls);
  // 025 — a wall run gets its own cards: along the walls and up them.
  if (walls) return <RunCards />;
  if (set.grouped) {
    return (
      <>
        <p className="px-4 pt-4 text-[12px] text-ink-secondary">
          This room shares one layout with its pattern group, so the tiles run on through the doorways. Pick the group’s
          alignment here; leave the group (step 2) to set this room out on its own.
        </p>
        <OptimizationPanel />
      </>
    );
  }
  return <Cards {...set} />;
}

function Cards({ variants, options, computing, islands, until, failed }: ReturnType<typeof useSetOutOptions>) {
  const room = useTileFlowStore((s) => s.room);
  const alignment = useTileFlowStore((s) => s.alignment);
  const system = useTileFlowStore((s) => s.system);
  const setPicking = useTileFlowStore((s) => s.setAnchorPicking);
  const picking = useTileFlowStore((s) => s.anchorPicking);
  const current = matchVariant(variants, alignment, anchorOf(room));
  const refWall = room.shape?.anchor ? undefined : room.shape?.referenceWall;

  // One "full tiles from a wall" card: the current wall, or the best one.
  const wallVariants = variants.filter((v) => v.kind === 'wall');
  const shownWall = useMemo(() => {
    if (current?.kind === 'wall') return current;
    const scored = wallVariants
      .map((v) => ({ v, o: options.get(v.id) }))
      .sort((a, b) => {
        if (!a.o || !b.o) return 0;
        return a.o.quality.thin.count - b.o.quality.thin.count || a.o.wastePct - b.o.wastePct;
      });
    return scored[0]?.v;
  }, [current, wallVariants, options]);

  const cards: SetOutVariant[] = [
    ...variants.filter((v) => v.kind === 'current'),
    ...variants.filter((v) => v.kind === 'least' || v.kind === 'centre-tile' || v.kind === 'centre-joint'),
    ...(shownWall ? [shownWall] : []),
    ...variants.filter((v) => v.kind === 'cutout'),
  ];
  const currentText = anchorLabel(room, islands) ?? ALIGNMENTS.find((a) => a.value === alignment)?.label;

  return (
    <div className="space-y-3 px-4 py-4" data-testid="setout-cards">
      <div className="grid grid-cols-2 gap-2">
        {cards.map((v) => (
          <Card
            key={v.id}
            v={v}
            option={options.get(v.id)}
            room={room}
            selected={v.kind === 'current' || current?.id === v.id}
            computing={computing}
            failed={failed}
            text={cardText(v, { islands, referenceWall: refWall, current: currentText })}
            verdict={options.get(v.id) ? cardVerdict(options.get(v.id)!.quality, system, islands, until) : null}
          >
            {v.kind === 'wall' && wallVariants.length > 1 && (
              <div className="mt-1 flex flex-wrap gap-1" aria-label="Which wall">
                {wallVariants.map((w) => (
                  <button
                    key={w.id}
                    onClick={() => applyVariant(w)}
                    aria-pressed={w.id === shownWall?.id && current?.id === w.id}
                    title={cardText(w).label}
                    className={`cursor-pointer rounded border px-1.5 py-0.5 text-[10px] coarse:min-h-12 coarse:px-3 ${
                      w.id === shownWall?.id ? 'border-ink bg-ink text-white' : 'border-hairline text-ink-secondary hover:bg-[#F0EFEB]'
                    }`}
                  >
                    {w.wall?.side ?? `W${(w.wall?.index ?? 0) + 1}`}
                  </button>
                ))}
              </div>
            )}
          </Card>
        ))}
        <button
          onClick={() => setPicking(!picking)}
          aria-pressed={picking}
          className={`flex flex-col justify-center rounded-xl border border-dashed p-2.5 text-left transition-colors coarse:min-h-12 ${
            picking ? 'border-ink bg-[#F0EFEB]' : 'border-hairline hover:bg-[#F7F6F3]'
          }`}
          data-testid="setout-pick"
        >
          <span className="text-[12px] font-semibold text-ink">{picking ? 'Now tap the spot on the plan…' : 'Start from a spot…'}</span>
          <span className="mt-0.5 text-[11px] leading-snug text-ink-muted">
            A doorway, a toilet flange, the front of a tub: pick it on the plan, and a tile is centred there.
          </span>
        </button>
      </div>
      {failed && <p className="text-[11px] text-amber-800">The pictures could not be worked out; the choices still apply.</p>}

      <details>
        <summary className="cursor-pointer text-[11px] font-medium text-ink-secondary hover:text-ink">More set-out options</summary>
        <div className="mt-2 space-y-3">
          <CentreOn />
          <FineTune />
        </div>
      </details>
    </div>
  );
}

function Card({
  v,
  option,
  room,
  selected,
  computing,
  failed,
  text,
  verdict,
  children,
}: {
  v: SetOutVariant;
  option?: SetOutOption;
  room: Room;
  selected: boolean;
  computing: boolean;
  failed: boolean;
  text: { label: string; why: string };
  verdict: { tone: Tone; text: string } | null;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`flex flex-col rounded-xl border p-2 transition-colors ${
        selected ? 'border-ink ring-1 ring-ink' : 'border-hairline hover:bg-[#F7F6F3]'
      }`}
      data-testid={`setout-${v.kind === 'wall' ? 'wall' : v.id}`}
    >
      <button onClick={() => applyVariant(v)} aria-pressed={selected} className="flex flex-col text-left">
        <Preview room={room} option={option} pending={!option && computing && !failed} />
        <span className="mt-1.5 text-[12px] font-semibold leading-tight text-ink">{text.label}</span>
        <span className="mt-0.5 text-[11px] leading-snug text-ink-muted">{text.why}</span>
        {verdict && <span className={`mt-1 text-[11px] font-medium leading-snug ${TONE_TEXT[verdict.tone]}`}>{verdict.text}</span>}
        {option && (
          <span className={`text-[10px] ${option.wastePct > 20 ? 'text-red-700' : option.wastePct > 10 ? 'text-amber-700' : 'text-ink-muted'}`}>
            Waste {formatWaste(option.wastePct)}
          </span>
        )}
      </button>
      {children}
    </div>
  );
}

const points = (flat: number[]) => {
  let s = '';
  for (let i = 0; i < flat.length; i += 2) s += `${flat[i]},${flat[i + 1]} `;
  return s;
};

/** The card's picture: the engine's layout for that choice, drawn plainly. */
const Preview = React.memo(function Preview({ room, option, pending }: { room: Room; option?: SetOutOption; pending: boolean }) {
  const outline = room.shape?.boundary.vertices ?? [
    { x: 0, y: 0 },
    { x: room.width, y: 0 },
    { x: room.width, y: room.height },
    { x: 0, y: room.height },
  ];
  const xs = outline.map((p) => p.x);
  const ys = outline.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(...xs) - minX;
  const h = Math.max(...ys) - minY;
  const pad = Math.max(w, h) * 0.03;
  const stroke = Math.max(w, h) / 200;
  const outlinePts = outline.map((p) => `${p.x},${p.y}`).join(' ');
  return (
    <svg
      viewBox={`${minX - pad} ${minY - pad} ${w + 2 * pad} ${h + 2 * pad}`}
      className="h-24 w-full rounded-md bg-[#1B1A18]"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden
    >
      <polygon points={outlinePts} fill={FLOOR} />
      {option?.preview && (
        <g stroke="#3A3A36" strokeWidth={stroke}>
          {option.preview.full.map((p, i) => (
            <polygon key={`f${i}`} points={points(p)} fill={FULL} />
          ))}
          {option.preview.cut.map((p, i) => (
            <polygon key={`c${i}`} points={points(p)} fill={CUT} />
          ))}
          {option.preview.thin.map((p, i) => (
            <polygon key={`t${i}`} points={points(p)} fill={THIN} />
          ))}
        </g>
      )}
      {(room.shape?.holes ?? []).map((hole, i) => (
        <polygon key={`h${i}`} points={hole.vertices.map((p) => `${p.x},${p.y}`).join(' ')} fill="#111" />
      ))}
      <polygon points={outlinePts} fill="none" stroke="rgba(255,255,255,.5)" strokeWidth={stroke} />
      {pending && (
        <text x={minX + w / 2} y={minY + h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.max(w, h) / 12} fill="rgba(255,255,255,.6)">
          working out…
        </text>
      )}
    </svg>
  );
});

