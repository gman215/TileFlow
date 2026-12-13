import React from 'react';

/**
 * 027 R4 — the before / after pair on the client's page and in the PDF.
 * Store-free and planner-free: the public page (`/p/<token>`) renders it.
 */

/**
 * The option picture that shows the result: its first 3D picture when asked
 * for — a wall run with its floor when there is a run (022 captures runs
 * first), else the floor room (024) — otherwise the plan.
 */
export function afterPicture(pictures: { plan: string | null; walls: { name: string; url: string }[] }, after: 'plan' | '3d'): { url: string; name: string | null } | null {
  if (after === '3d' && pictures.walls.length) {
    const w = pictures.walls[0];
    return { url: w.url, name: w.name };
  }
  if (pictures.plan) return { url: pictures.plan, name: null };
  return pictures.walls[0] ? { url: pictures.walls[0].url, name: pictures.walls[0].name } : null;
}

/** The client's side (store-free: the public page renders it). */
export function BeforeAfterBlock({ before, option }: { before: { photo: string; after: 'plan' | '3d' }; option: { label: string; name: string; pictures: { plan: string | null; walls: { name: string; url: string }[] } } }) {
  const after = afterPicture(option.pictures, before.after);
  return (
    <section className="proposal-before mt-6 break-inside-avoid" data-testid="before-after">
      <h2 className="mb-2 text-[17px] font-semibold">Before and after</h2>
      <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
        <figure>
          <img src={before.photo} alt="Your room now" className="aspect-[4/3] w-full rounded-lg bg-[#F4F3F0] object-cover" />
          <figcaption className="mt-1 text-[12px] text-[#57554F]">Now</figcaption>
        </figure>
        {after && (
          <figure>
            <img src={after.url} alt={`Option ${option.label}, as planned`} className="aspect-[4/3] w-full rounded-lg bg-[#F4F3F0] object-contain" />
            <figcaption className="mt-1 text-[12px] text-[#57554F]">
              Option {option.label} — planned{option.name ? `: ${option.name}` : ''}
              {after.name ? ` (${after.name})` : ''}
            </figcaption>
          </figure>
        )}
      </div>
      <p className="mt-1 text-[11px] text-[#7A7873]">The planned picture is drawn from the layout: a guide to the look, not a photograph.</p>
    </section>
  );
}
