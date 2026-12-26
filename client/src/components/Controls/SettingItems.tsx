import React from 'react';
import { DEFAULT_PACK, type JobSetting, type SettingKey } from '@tileflow/geometry';
import type { OptionSurface } from '../Proposal/types';
import { effectiveList } from '../../store/priceListStore';
import { MAX_PACK, useOrderStore } from '../../store/orderStore';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { listItem, WATERPROOF_NOTE, type MaterialLine } from '../../utils/materials';
import { settingChoices, settingReason, startSetting, type SettingChoice } from '../../utils/setting';

const ITEMS: { key: SettingKey; name: string }[] = [
  { key: 'board', name: 'Backer board' },
  { key: 'membrane', name: 'Waterproofing' },
  { key: 'primer', name: 'Primer' },
  { key: 'spacers', name: 'Spacers' },
  { key: 'clips', name: 'Levelling clips' },
  { key: 'sealant', name: 'Sealant' },
  { key: 'trim', name: 'Edge trim' },
];
/** Why an item that is on has no line. */
const NOTHING: Record<SettingKey, string> = {
  board: 'Nothing to board: sloped shower floors are tiled on their mud bed, and some plan walls have cement board in the framing list.',
  membrane: 'Nothing ticked is laid out yet.',
  primer: 'Nothing ticked is laid out yet.',
  spacers: 'None needed: the tile is on sheets.',
  clips: 'None counted: clips are for tile over 15 in (380 mm) on a side.',
  sealant: 'No corners or edges to seal in what is ticked.',
  trim: 'No finished edges to trim.',
};
const SELECT = 'mt-0.5 w-full rounded border border-hairline bg-[#F7F6F3] px-2 py-1 text-[12px] text-ink coarse:min-h-12';

function Places({ label, places, choices, onChange }: { label: string; places: string[]; choices: SettingChoice[]; onChange: (places: string[]) => void }) {
  return (
    <fieldset>
      <legend className="text-[11px] text-ink-muted">{label}</legend>
      <div className="flex flex-wrap gap-x-4">
        {choices.map((c) => (
          <label key={c.id} className="flex cursor-pointer items-center gap-1.5 py-0.5 text-[12px] text-ink coarse:min-h-12 coarse:min-w-12">
            <input type="checkbox" checked={places.includes(c.id)} onChange={(e) => onChange(e.target.checked ? [...places, c.id] : places.filter((id) => id !== c.id))} />
            <span className="break-words">{c.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Pack({ label, value, usual, onChange }: { label: string; value?: number; usual: number; onChange: (n: number | undefined) => void }) {
  return (
    <label className="block text-[11px] text-ink-muted">
      {label}
      <input
        key={value ?? 'usual'}
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_PACK}
        defaultValue={value ?? ''}
        placeholder={String(usual)}
        className={SELECT}
        onBlur={(e) => {
          const n = Math.round(Number(e.target.value));
          if (e.target.value === '') onChange(undefined);
          else if (n >= 1 && n <= MAX_PACK) onChange(n);
          else e.target.value = value === undefined ? '' : String(value);
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </label>
  );
}

function Choose({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <label className="block text-[11px] text-ink-muted">
      {label}
      <select className={SELECT} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, name]) => (
          <option key={v} value={v}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * 040 — what else the job buys, each off until turned on. The figures are in the
 * list above; here are the choices they rest on. A suggestion is only words.
 */
export default function SettingItems({ surfaces, lines }: { surfaces: OptionSurface[]; lines: MaterialLine[] }) {
  const plan = useTileFlowStore((s) => s.plan);
  const room = useTileFlowStore((s) => s.room);
  const wallRuns = useTileFlowStore((s) => s.wallRuns);
  const stairs = useTileFlowStore((s) => s.stairs);
  const imperial = useTileFlowStore((s) => s.system) === 'imperial';
  const setting: JobSetting = useOrderStore((s) => s.setting) ?? {};
  const set = useOrderStore((s) => s.setSetting);
  const choices = settingChoices(surfaces, { plan, room, wallRuns, stairs });
  const listed = effectiveList()?.materials ?? [];
  const several = choices.length > 1;
  const sheetNames: [string, string][] = imperial ? [['small', '3 × 5 ft'], ['large', '4 × 8 ft']] : [['small', '900 × 1500 mm'], ['large', '1200 × 2400 mm']];
  const stockNames: [string, string][] = imperial ? [['short', '8 ft'], ['long', '10 ft']] : [['short', '2.5 m'], ['long', '3 m']];

  const options = (key: SettingKey): React.ReactNode => {
    const places = (label: string, always = false) => {
      const v = setting[key] as { places: string[] };
      return (always || several || !v.places.length) && <Places label={label} places={v.places} choices={choices} onChange={(p) => set(key, { ...v, places: p } as never)} />;
    };
    switch (key) {
      case 'board': {
        const v = setting.board!;
        return (
          <>
            {places('Where')}
            <Choose
              label="Sheet"
              value={v.sheet}
              options={sheetNames}
              onChange={(sheet) => set('board', { ...v, sheet: sheet as 'small' | 'large' })}
            />
            <Pack label="Screws in a box" value={v.pack} usual={DEFAULT_PACK.board} onChange={(pack) => set('board', { ...v, pack })} />
          </>
        );
      }
      case 'membrane': {
        const v = setting.membrane!;
        const dry = choices.filter((c) => c.wet && !v.places.includes(c.id));
        return (
          <>
            {places('Wet areas, to be waterproofed', true)}
            {dry.length > 0 && (
              <p className="text-[11px] text-amber-800" data-testid="setting-not-wet">
                Not counted: {dry.map((c) => c.name).join(', ')}, which {dry.length > 1 ? 'look' : 'looks'} like a wet area.
              </p>
            )}
            <Choose label="Kind" value={v.kind} options={[['liquid', 'Liquid, two coats'], ['sheet', 'Sheet, set in thinset']]} onChange={(kind) => set('membrane', { ...v, kind: kind as 'liquid' | 'sheet' })} />
            <p className="text-[11px] text-ink-muted">{WATERPROOF_NOTE}</p>
          </>
        );
      }
      case 'primer':
        return places('Where');
      case 'spacers':
        return <Pack label="Spacers in a bag" value={setting.spacers!.pack} usual={DEFAULT_PACK.spacers} onChange={(pack) => set('spacers', { pack })} />;
      case 'clips':
        return <Pack label="Clips in a bag" value={setting.clips!.pack} usual={DEFAULT_PACK.clips} onChange={(pack) => set('clips', { pack })} />;
      case 'sealant':
        return places('Corners and edges of');
      case 'trim':
        return (
          <Choose
            label="Sold in lengths of"
            value={setting.trim!.stock}
            options={stockNames}
            onChange={(stock) => set('trim', { stock: stock as 'short' | 'long' })}
          />
        );
    }
  };
  /** The choices an item rests on, in a line; they open to change. Waterproofing's are always open. */
  const summary = (key: SettingKey): string => {
    const at = (v: { places: string[] }) => choices.filter((c) => v.places.includes(c.id)).map((c) => c.name).join(', ') || 'Nowhere yet';
    switch (key) {
      case 'board':
        return `${at(setting.board!)} · ${sheetNames.find(([v]) => v === setting.board!.sheet)![1]}`;
      case 'membrane':
        return at(setting.membrane!);
      case 'primer':
        return at(setting.primer!);
      case 'spacers':
        return `${setting.spacers!.pack ?? DEFAULT_PACK.spacers} in a bag`;
      case 'clips':
        return `${setting.clips!.pack ?? DEFAULT_PACK.clips} in a bag`;
      case 'sealant':
        return at(setting.sealant!);
      case 'trim':
        return `${stockNames.find(([v]) => v === setting.trim!.stock)![1]} lengths`;
    }
  };
  const empty = (key: SettingKey): string | null => {
    if (lines.some((l) => l.item === key)) return null;
    if (listed.some((m) => listItem(m) === key)) return 'My prices has this, so its own coverage is used.';
    const v = setting[key];
    return v && 'places' in v && !v.places.some((id) => choices.some((c) => c.id === id)) ? 'Tick where it goes to count it.' : NOTHING[key];
  };

  return (
    <div data-testid="setting-items">
      <div className="text-[11px] font-medium text-ink-secondary">What else does the job need?</div>
      <ul>
        {ITEMS.map(({ key, name }) => {
          const on = setting[key] !== undefined;
          const why = on ? null : settingReason(key, choices, surfaces);
          const none = on ? empty(key) : null;
          return (
            <li key={key} data-testid={`setting-${key}`}>
              <label className="flex cursor-pointer items-center gap-2 py-1 text-[12px] text-ink coarse:min-h-12">
                <input type="checkbox" checked={on} onChange={(e) => set(key, e.target.checked ? startSetting(key, choices) ?? null : null)} />
                <span>
                  {name}
                  {why && <span className="text-[11px] text-ink-muted"> · Suggested: {why}</span>}
                </span>
              </label>
              {on && (
                <div className="mb-2 ml-5 space-y-1.5 border-l border-hairline pl-3">
                  {none && <p className="text-[11px] text-amber-800">{none}</p>}
                  {key === 'membrane' ? (
                    options(key)
                  ) : several || !['primer', 'sealant'].includes(key) ? (
                    <details>
                      <summary className="cursor-pointer text-[11px] text-ink-secondary hover:text-ink coarse:min-h-12 coarse:py-3">{summary(key)}</summary>
                      <div className="space-y-1.5 pb-1">{options(key)}</div>
                    </details>
                  ) : (
                    options(key)
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
