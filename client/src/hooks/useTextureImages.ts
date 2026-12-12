import { useEffect, useState } from 'react';

/**
 * 019 AC-6.4 — each tile photo decoded once for the session and shared by
 * every shape, view and material that draws it. Keyed by the data URL, which
 * is the photo's identity; at most a couple of dozen small JPEGs, so the cache
 * is never trimmed.
 */
const cache = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<HTMLImageElement>>();

/** The decoded image, if it is ready. */
export function cachedImage(url: string | undefined): HTMLImageElement | undefined {
  return url ? cache.get(url) : undefined;
}

/** Decode (once) and resolve when ready. */
export function loadImage(url: string): Promise<HTMLImageElement> {
  const ready = cache.get(url);
  if (ready) return Promise.resolve(ready);
  let p = pending.get(url);
  if (!p) {
    p = new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => {
        cache.set(url, el);
        pending.delete(url);
        resolve(el);
      };
      el.onerror = () => {
        pending.delete(url);
        reject(new Error('Tile photo could not be decoded'));
      };
      el.src = url;
    });
    pending.set(url, p);
  }
  return p;
}

/**
 * The decoded images for a set of photo URLs, as a map that keeps its identity
 * until one of them finishes loading — so memoised tile fills downstream do
 * not churn on every render.
 */
export function useTextureImages(urls: (string | undefined)[]): Map<string, HTMLImageElement> {
  const list = [...new Set(urls.filter((u): u is string => Boolean(u)))].sort();
  const sig = list.join('|');
  const [images, setImages] = useState<Map<string, HTMLImageElement>>(() => collect(list));
  useEffect(() => {
    let live = true;
    const now = collect(list);
    if (!sameKeys(now, images)) setImages(now);
    const missing = list.filter((u) => !cache.has(u));
    if (missing.length) {
      Promise.allSettled(missing.map(loadImage)).then(() => {
        if (live) setImages(collect(list));
      });
    }
    return () => {
      live = false;
    };
    // `sig` stands for `list`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return images;
}

function collect(list: string[]): Map<string, HTMLImageElement> {
  const m = new Map<string, HTMLImageElement>();
  for (const u of list) {
    const img = cache.get(u);
    if (img) m.set(u, img);
  }
  return m;
}

function sameKeys(a: Map<string, unknown>, b: Map<string, unknown>): boolean {
  if (a.size !== b.size) return false;
  for (const k of a.keys()) if (!b.has(k)) return false;
  return true;
}
