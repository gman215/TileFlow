import { describe, expect, it } from 'vitest';
import { bump, cutListSignature, progress, readTicks, resolveTicks, ticksKey, writeTicks, type TickRow } from '../src/components/Job/ticks';

// 021 R1 — tick-off state: bound to the cut list it was made on, never re-assigned.

const rows = (): TickRow[] => [
  { id: 'A', kind: 'straight', width: 200, height: 300, count: 5 },
  { id: 'B', kind: 'corner', width: 200, height: 50, count: 4 },
  { id: 'C', kind: 'notched', width: 300, height: 300, notch: { width: 150, height: 150 }, count: 1 },
];

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}
const asStorage = (m: unknown) => m as Storage;

describe('cutListSignature', () => {
  it('is the same for an equal list built afresh (recompute), whatever the object identity', () => {
    expect(cutListSignature(rows())).toBe(cutListSignature(rows()));
  });

  it('changes with a size, a count, a letter, a kind, a colour or a notch', () => {
    const base = cutListSignature(rows());
    const edits: ((r: TickRow[]) => void)[] = [
      (r) => (r[0].width = 201),
      (r) => (r[1].count = 3),
      (r) => (r[2].id = 'D'),
      (r) => (r[1].kind = 'straight'),
      (r) => (r[0].variant = 1),
      (r) => (r[2].notch = { width: 150, height: 100 }),
      (r) => r.pop(),
    ];
    for (const edit of edits) {
      const r = rows();
      edit(r);
      expect(cutListSignature(r)).not.toBe(base);
    }
  });
});

describe('ticksKey', () => {
  it('carries the project, the scope and the unit system', () => {
    const k = ticksKey({ id: 'p1', name: 'Kitchen' }, 'room:r2', 'imperial');
    expect(k).toBe('tileflow.job.v1.p1.room%3Ar2.imperial');
    expect(ticksKey({ id: 'p1', name: 'Kitchen' }, 'room:r2', 'metric')).not.toBe(k);
    expect(ticksKey({ id: null, name: 'Kitchen' }, 'floor', 'metric')).toBe('tileflow.job.v1.unsaved%3AKitchen.floor.metric');
  });
});

describe('bump and progress', () => {
  it('ticks within [0, count] and undoes a mis-tap', () => {
    const a = rows()[0];
    let t: Record<string, number> = {};
    t = bump(t, a, 1);
    t = bump(t, a, 1);
    expect(t.A).toBe(2);
    t = bump(t, a, -1);
    expect(t.A).toBe(1);
    t = bump(t, a, -5);
    expect(t.A).toBeUndefined();
    t = bump(t, a, 99);
    expect(t.A).toBe(5);
    t = bump(t, a, 'none');
    expect(t).toEqual({});
    t = bump(t, a, 'all');
    expect(t.A).toBe(5);
  });

  it('counts done over every piece', () => {
    expect(progress(rows(), { A: 3, B: 9, Z: 4 })).toEqual({ done: 7, total: 10 });
  });
});

describe('resolveTicks', () => {
  it('applies ticks made on this cut list', () => {
    const sig = cutListSignature(rows());
    expect(resolveTicks({ sig, ticks: { A: 2 } }, sig)).toEqual({ stale: false, ticks: { A: 2 } });
  });

  it('refuses ticks made on a different cut list: stale, none applied', () => {
    const old = cutListSignature(rows());
    const r = rows();
    r[0].width = 210;
    expect(resolveTicks({ sig: old, ticks: { A: 2 } }, cutListSignature(r))).toEqual({ stale: true, ticks: {} });
  });

  it('a different list with nothing ticked is not stale', () => {
    expect(resolveTicks({ sig: 'x', ticks: {} }, 'y')).toEqual({ stale: false, ticks: {} });
    expect(resolveTicks(null, 'y')).toEqual({ stale: false, ticks: {} });
  });
});

describe('storage', () => {
  it('round-trips, removes when empty, and drops garbage', () => {
    const m = new MemoryStorage();
    writeTicks('k', { sig: 's', ticks: { A: 2, B: 1 } }, asStorage(m));
    expect(readTicks('k', asStorage(m))).toEqual({ sig: 's', ticks: { A: 2, B: 1 } });
    writeTicks('k', { sig: 's', ticks: {} }, asStorage(m));
    expect(m.data.has('k')).toBe(false);
    m.setItem('k', '{not json');
    expect(readTicks('k', asStorage(m))).toBeNull();
    m.setItem('k', JSON.stringify({ sig: 's', ticks: { A: -1, B: 1.5, C: 'x', D: 2 } }));
    expect(readTicks('k', asStorage(m))).toEqual({ sig: 's', ticks: { D: 2 } });
  });

  it('never throws when storage is blocked or full', () => {
    const blocked = {
      getItem() { throw new Error('SecurityError'); },
      setItem() { throw new Error('QuotaExceededError'); },
      removeItem() { throw new Error('SecurityError'); },
    };
    expect(readTicks('k', asStorage(blocked))).toBeNull();
    expect(() => writeTicks('k', { sig: 's', ticks: { A: 1 } }, asStorage(blocked))).not.toThrow();
    expect(readTicks('k', null)).toBeNull();
  });
});
