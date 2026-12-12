import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CreateProjectSchema, FinishesSchema, UpdateProjectSchema } from '../src/validation.js';

// 019 AC-5.1–5.3 — tile looks on the project.

const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
const good = {
  tiles: {
    '304.8x609.6': { color: '#F2EFE9', texture: '0a1b2c3d', grout: '#8E8C88' },
    'w:304.8x609.6': { color: '#2E3C5A', color2: '#FAFAF7', texture2: '0a1b2c3d' },
    hex200: { color: '#B5603E' },
  },
  textures: { '0a1b2c3d': photo },
};
const project = {
  name: 'Bathroom',
  room: { width: 3000, height: 2000, unit: 'm' },
  tileConfig: { width: 300, height: 600, grout: 3, pattern: 'grid', alpha: 0.7, beta: 0.3 },
};

test('accepts a well-formed set of looks', () => {
  assert.deepEqual(FinishesSchema.parse(good), good);
  assert.equal(CreateProjectSchema.safeParse({ ...project, finishes: good }).success, true);
  assert.equal(UpdateProjectSchema.safeParse({ finishes: null }).success, true);
});

test('a pre-019 payload still validates (AC-5.2)', () => {
  assert.equal(CreateProjectSchema.safeParse(project).success, true);
});

const bad: [string, unknown][] = [
  ['a bad key', { tiles: { 'floor:300': { color: '#FFFFFF' } }, textures: {} }],
  ['a named colour', { tiles: { '300x300': { color: 'white' } }, textures: {} }],
  ['a bad grout colour', { tiles: { '300x300': { color: '#FFFFFF', grout: '#FFF' } }, textures: {} }],
  ['an unknown field', { tiles: { '300x300': { color: '#FFFFFF', gloss: 1 } }, textures: {} }],
  ['a PNG data URL', { tiles: {}, textures: { '0a1b2c3d': 'data:image/png;base64,AAAA' } }],
  ['a script URL', { tiles: {}, textures: { '0a1b2c3d': 'javascript:alert(1)' } }],
  ['an oversize photo', { tiles: {}, textures: { '0a1b2c3d': 'data:image/jpeg;base64,' + 'A'.repeat(100_000) } }],
  ['a bad photo id', { tiles: {}, textures: { XYZ: photo } }],
  ['a look pointing at a missing photo', { tiles: { '300x300': { color: '#FFFFFF', texture: 'ffffffff' } }, textures: {} }],
  ['too many looks', { tiles: Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`${i + 1}x${i + 1}`, { color: '#FFFFFF' }])), textures: {} }],
  ['too many photos', { tiles: {}, textures: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [i.toString(16).padStart(8, '0'), photo])) }],
];
for (const [what, finishes] of bad) {
  test(`refuses ${what} (AC-5.3)`, () => {
    const r = CreateProjectSchema.safeParse({ ...project, finishes });
    assert.equal(r.success, false);
    assert.equal(r.error!.issues[0].path[0], 'finishes');
  });
}
