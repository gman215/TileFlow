import React, { useState } from 'react';
import { downscaleToJpeg } from '../../utils/image';
import { useProposalStore } from '../../store/proposalStore';
import { MAX_PICTURE_CHARS } from './types';

const PREFIX = 'data:image/jpeg;base64,';

/** 027 AC-4.1 — a room photo, downscaled in the browser to ≤ 1200 px and the picture cap. */
export async function prepareBeforePhoto(file: File): Promise<string> {
  if (file.type && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a photo — JPEG, PNG or WEBP.');
  }
  try {
    const img = await downscaleToJpeg(file, 1200, 0.8, MAX_PICTURE_CHARS - PREFIX.length);
    return PREFIX + img.base64;
  } catch {
    throw new Error("That photo couldn't be read or made small enough. Try another one.");
  }
}

/**
 * 027 R4 — the installer's side: a photo of the room as it is now, and which
 * of each option's pictures shows the result. Saved with the project.
 */
export function BeforePhotoEditor({ has3d }: { has3d: boolean }) {
  const before = useProposalStore((s) => s.before);
  const patch = useProposalStore((s) => s.patch);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="rounded-lg border border-hairline bg-white p-4" data-testid="before-editor">
      <h4 className="text-[13px] font-semibold">Before and after</h4>
      <p className="text-[11px] text-ink-muted">A photo of the room as it is now, shown on the client’s page beside the chosen option’s picture.</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {before?.photo && <img src={before.photo} alt="The room now" className="h-20 rounded border border-hairline object-cover" />}
        <label className="btn-secondary cursor-pointer py-1 text-[12px]">
          {busy ? 'Reading…' : before ? 'Change photo' : 'Add a before photo'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            data-testid="before-input"
            disabled={busy}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              setBusy(true);
              setError(null);
              try {
                const photo = await prepareBeforePhoto(f);
                patch({ before: { photo, after: before?.after ?? (has3d ? '3d' : 'plan') } });
              } catch (err) {
                setError(err instanceof Error ? err.message : 'That photo could not be used.');
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
        {before && (
          <>
            <label className="text-[12px]">
              <span className="mr-1 text-ink-muted">After:</span>
              <select value={before.after} onChange={(e) => patch({ before: { ...before, after: e.target.value as 'plan' | '3d' } })} aria-label="After picture" className="rounded border border-hairline bg-[#F7F6F3] px-1 py-1 text-[11px]">
                <option value="3d">3D picture (when the option has one)</option>
                <option value="plan">Floor plan picture</option>
              </select>
            </label>
            <button onClick={() => patch({ before: null })} className="text-[12px] text-red-700">
              Remove
            </button>
          </>
        )}
      </div>
      {error && <p className="mt-1 text-[11px] text-amber-800" role="alert">{error}</p>}
    </div>
  );
}
