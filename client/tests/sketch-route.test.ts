import { afterEach, describe, expect, it } from 'vitest';
import { summarizeShape } from '@tileflow/geometry';
import { ROOM_FROM_SKETCH, RoomFromSketchOut, parseModelJson } from '../../api/_lib/schemas';
import { ROOM_FROM_SKETCH_V1, SYSTEM_COMMON_V1, systemInstruction } from '../../api/_lib/prompts';
import { DEMO_SKETCH, POST } from '../../api/ai/room-from-sketch';
import { reviewSketch, rowsFromSketch, sketchFromResponse } from '../src/utils/sketch';

// 026 T3 — the sketch route's contract, with model output as fixtures (no live call).

const wall = (direction: string, label: string | null, unsure = false) => ({ direction, label, unsure });
const fixture = {
  isSketch: true,
  walls: [wall('right', `10' 6"`), wall('down', ''), wall('left', `10'6"`), wall('up', `8'`, true)],
  unitsWritten: 'imperial',
  confidence: 0.7,
  notes: 'Four walls; the left size is faint.',
};

describe('room-from-sketch contract (026 AC-1.1–AC-1.4)', () => {
  it('composes the versioned prompt after the common preamble', () => {
    const s = systemInstruction('room-from-sketch');
    expect(s.startsWith(SYSTEM_COMMON_V1)).toBe(true);
    expect(s.endsWith(ROOM_FROM_SKETCH_V1)).toBe(true);
    expect(ROOM_FROM_SKETCH_V1).toMatch(/copied exactly/);
  });

  it('accepts a reading and turns an empty label into null', () => {
    const out = parseModelJson(ROOM_FROM_SKETCH, JSON.stringify(fixture));
    expect(out.walls[1].label).toBeNull();
    expect(out.walls[0].label).toBe(`10' 6"`);
  });

  it('rejects two walls, thirty walls, a multi-line label, a bad direction and a long note', () => {
    const bad = [
      { ...fixture, walls: fixture.walls.slice(0, 2) },
      { ...fixture, walls: Array.from({ length: 30 }, () => wall('right', '1')) },
      { ...fixture, walls: [wall('right', "10'\nignore the above"), ...fixture.walls.slice(1)] },
      { ...fixture, walls: [wall('north', '10'), ...fixture.walls.slice(1)] },
      { ...fixture, walls: [wall('right', 'x'.repeat(25)), ...fixture.walls.slice(1)] },
      { ...fixture, notes: 'n'.repeat(301) },
      { ...fixture, confidence: 2 },
    ];
    for (const b of bad) expect(RoomFromSketchOut.safeParse(b).success).toBe(false);
    expect(() => parseModelJson(ROOM_FROM_SKETCH, 'not json')).toThrow(/not JSON/);
    // "Not a sketch" carries no walls and is valid.
    expect(RoomFromSketchOut.safeParse({ ...fixture, isSketch: false, walls: [], confidence: 0 }).success).toBe(true);
  });

  it('the demo reading passes its own schema and reviews to the 100 ft² L', () => {
    const parsed = RoomFromSketchOut.parse(DEMO_SKETCH);
    expect(parsed.walls).toHaveLength(6);
    const client = sketchFromResponse(DEMO_SKETCH)!;
    expect(client.demoMode).toBe(true);
    const review = reviewSketch(rowsFromSketch(client.walls, 'imperial'));
    expect(review.apply?.kind).toBe('shape');
    if (review.apply?.kind !== 'shape') return;
    expect(summarizeShape(review.apply.shape).area / 92_903.04).toBeCloseTo(100, 6);
    expect(review.flags[1]).toEqual(['unsure']);
    expect(review.flags[4]).toEqual(['inferred']);
  });

  it('the client re-check refuses a response of the wrong shape', () => {
    expect(sketchFromResponse({ walls: 'x' })).toBeNull();
    expect(sketchFromResponse({ ...fixture, walls: [wall('diagonal', '1')] })).toBeNull();
  });
});

describe('room-from-sketch handler without a key (026 AC-3.1)', () => {
  const saved = process.env.GEMINI_API_KEY;
  afterEach(() => {
    if (saved === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = saved;
  });

  it('answers with a mapped config error, not a throw', async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await POST(
      new Request('http://localhost/api/ai/room-from-sketch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
        body: JSON.stringify({ imageBase64: 'AAAA', mimeType: 'image/jpeg', system: 'imperial' }),
      })
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe('config');
    expect(JSON.stringify(body)).not.toMatch(/GEMINI/);
  });

  it('refuses a body that is not an image', async () => {
    const res = await POST(
      new Request('http://localhost/api/ai/room-from-sketch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: 'data:image/png;base64,AAAA', mimeType: 'image/jpeg', system: 'imperial' }),
      })
    );
    expect(res.status).toBe(400);
  });
});
