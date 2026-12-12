import type { Request, Response, NextFunction, RequestHandler } from 'express';

/**
 * 022 AC-6.2 — a fixed-window limiter per IP, in memory. Enough for one
 * process; a deployment with several would put this in a shared store.
 *
 * Keyed on `req.ip`. Express's `trust proxy` is left off, so a client cannot
 * dodge it by sending its own `X-Forwarded-For`; behind a real proxy, set
 * `trust proxy` to that proxy's hop count.
 */
export class FixedWindow {
  private hits = new Map<string, { start: number; n: number }>();
  constructor(private readonly max: number, private readonly windowMs: number) {}

  /** Records a hit; returns 0 when allowed, else the seconds until the window resets. */
  hit(key: string, now = Date.now()): number {
    if (this.hits.size > 10_000) this.sweep(now);
    const w = this.hits.get(key);
    if (!w || now - w.start >= this.windowMs) {
      this.hits.set(key, { start: now, n: 1 });
      return 0;
    }
    w.n++;
    return w.n > this.max ? Math.max(1, Math.ceil((w.start + this.windowMs - now) / 1000)) : 0;
  }

  private sweep(now: number) {
    for (const [k, w] of this.hits) if (now - w.start >= this.windowMs) this.hits.delete(k);
  }
}

export function rateLimit(max: number, windowMs: number): RequestHandler {
  const win = new FixedWindow(max, windowMs);
  return (req: Request, res: Response, next: NextFunction) => {
    const wait = win.hit(req.ip ?? 'unknown');
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      res.status(429).json({ error: 'Too many requests', retryAfterSeconds: wait });
      return;
    }
    next();
  };
}
