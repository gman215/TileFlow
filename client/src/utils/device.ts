/**
 * 018 D7 — is the primary pointer a finger? Read once: a device does not
 * change its primary pointer mid-session in any way worth re-rendering for.
 */
export const TOUCH: boolean =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

/** A canvas hit area in screen px: as designed for a mouse, at least ~44 px for a finger. */
export function hit(px: number): number {
  return TOUCH ? Math.max(px, 44) : px;
}

/**
 * A round handle's hit area under a finger: a filled disc of `hit(0)` screen px
 * across. (A wide hit *stroke* on a small circle leaves a hole in its middle —
 * the stroke's inner edge turns inside out.) Undefined with a mouse: Konva then
 * hit-tests the drawn shape, as before.
 */
export function discHit(scale: number) {
  if (!TOUCH) return undefined;
  const r = hit(0) / 2 / scale;
  return (ctx: { beginPath(): void; arc(x: number, y: number, r: number, a: number, b: number): void; closePath(): void; fillStrokeShape(s: unknown): void }, shape: unknown) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStrokeShape(shape);
  };
}
