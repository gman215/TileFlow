import type { QualityState } from './quality';
import type { QualityPref } from '../utils/prefs3d';

/** 024 AC-6.1 — Auto / Fast / Nice, in a 3D view's camera bar. */
export default function QualityPicker({ q, testId }: { q: QualityState; testId: string }) {
  return (
    <label className="flex items-center gap-1 pl-1 text-[11px] text-white/70" title="Fast draws fewer pixels and no shadows, for phones and older computers. Auto starts at Nice on a desktop and steps down if the view gets slow.">
      <span className="sr-only">Quality</span>
      <select
        value={q.pref}
        onChange={(e) => q.choose(e.target.value as QualityPref)}
        className="rounded-full bg-white/10 px-1.5 py-0.5 text-[11px] text-white coarse:min-h-12"
        data-testid={testId}
        aria-label="Quality"
      >
        <option value="auto">{q.pref === 'auto' ? `Auto · ${q.quality === 'nice' ? 'Nice' : 'Fast'}` : 'Auto'}</option>
        <option value="fast">Fast</option>
        <option value="nice">Nice</option>
      </select>
    </label>
  );
}
