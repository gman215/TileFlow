import { afterEach, describe, expect, it } from 'vitest';
import type { EstimateDTO, EstimateLineDTO, FactDTO } from '../../api/_lib/types';
import { buildBriefRequest, buildEstimateRequest, statsDto } from '../src/api/ai';
import { estimateJob, laidRun } from '../src/ai/job';
import { appCounts, buildEstimateView, proposalLines, sanityFilter } from '../src/ai/estimate';
import { unsourcedNumbers } from '../src/ai/numbers';
import { useOrderStore } from '../src/store/orderStore';
import { usePriceListStore } from '../src/store/priceListStore';
import { currentScreenBuffer } from '../src/hooks/useOrder';
import { productLines } from '../src/utils/order';
import { runLines } from '../src/utils/runOrder';
import { layAll, appFigures, bufferOf, CASES, IN, reset, s, setUp, setUp as setUpImperial, store } from './helpers037';

afterEach(reset);

const prices = { tile: 4, tileUnit: 'tile' as const, adhesive: 0.6, grout: 2, labour: 55 };
const model = (item: string, category: EstimateLineDTO['category'], quantity = 10, unit = 'h', unitCost = 5): EstimateLineDTO => ({ item, category, quantity, unit, unitCost, basis: 'rule', source: 'estimated' });
const dto = (lineItems: EstimateLineDTO[], rates?: EstimateDTO['rates']): EstimateDTO => ({ lineItems, rates, assumptions: [], confidence: 0.6, notes: '' });
const get = (facts: FactDTO[], label: string) => facts.find((f) => f.label === label)?.value;
const openRun = () => (s().view === 'walls' ? s().wallRuns[0].id : undefined);

describe.each(Object.keys(CASES).flatMap((n) => [[n, 'imperial'], [n, 'metric']] as const))('%s, %s', (name, system) => {
  const setUp = (n: string) => (setUpImperial(n), s().setSystem(system));
  it('the estimate has every line of the supplier order and the Materials panel, and no other tile, thinset or grout (R1)', () => {
    setUp(name);
    const { order, materials } = appFigures();
    const view = buildEstimateView(dto([model('Labour', 'labour'), model('Tile', 'tile', 999, 'tiles'), model('Mortar', 'adhesive', 40, 'lb'), model('Grout', 'grout', 9, 'lb')]), prices, estimateJob()!)!;
    const lines = view.lines.filter((l) => l.source === 'engine');
    expect(lines.filter((l) => l.category === 'tile').map((l) => l.quantity)).toEqual([...order.tiles.map((t) => t.sheets ?? t.pieces), ...order.attic.map((a) => a.sheets ?? a.tiles)]);
    expect(lines.filter((l) => l.category === 'adhesive' || l.category === 'grout').map((l) => [l.item, l.quantity, l.unit])).toEqual(materials.map((m) => [m.name, m.qty, m.unit]));
    expect(view.lines.filter((l) => l.source === 'estimated').map((l) => l.item)).toEqual(['Labour']);
    expect(view.dropped).toEqual([]);
    // The total is the sum of what is on screen.
    expect(view.total).toBeCloseTo(view.lines.reduce((a, l) => a + (l.subtotal ?? 0), 0), 6);
    for (const l of view.lines) if (l.rate) expect(l.subtotal).toBeCloseTo(Math.round(l.rate.qty * l.rate.amount * 100) / 100, 6);
  });

  it('the brief has each product as its card counts it (AC-2.1)', () => {
    setUp(name);
    const runId = openRun();
    const { job } = buildBriefRequest(runId)!.stats;
    const run = runId ? laidRun(runId)! : null;
    const card = run ? runLines(run.run, run.layout, bufferOf(useOrderStore.getState(), 'run', runId!, run.run.tileConfig.pattern)) : productLines(s().layout!, s().tileConfig, currentScreenBuffer().pct);
    expect(job!.products.map((p) => get(p.facts, 'Order'))).toEqual(card.map((l) => `${l.order} tiles, incl. ${l.pct}%`));
    const { materials } = appFigures();
    if (!job!.note) for (const m of materials) expect(get(job!.facts, m.name)).toContain(`${m.qty} ${m.unit}`);
  });
});

describe('what each kind of job adds', () => {
  it('boxes and spare tile', () => {
    setUp('single room');
    const { products, facts } = buildBriefRequest()!.stats.job!;
    expect(get(products[0].facts, 'Boxes')).toBe('8 boxes of 8');
    expect(get(facts, 'Spare tile for repairs, on top of the order')).toBe('1 box (8 tiles)');
  });

  it('a shower: drain, slope, curb and deck mud; sealant only while the joints are shown', () => {
    setUp('shower floor');
    const { facts } = buildBriefRequest()!.stats.job!;
    expect(get(facts, 'Slope')).toContain('5/8 in from the drain');
    expect(get(facts, 'Curb')).toContain('above the drain');
    expect(get(facts, 'Also order for the shower')).toBe('1 centre drain · 3 × 60 lb deck mud');
    expect(estimateJob()!.lines.filter((l) => l.category === 'other').map((l) => [l.item, l.quantity])).toEqual([['Centre drain', 1], ['Deck mud', 3]]);
  });

  it('an accent band: its height, and its area with the walls’ (038)', () => {
    setUp('wall run with a niche and an accent band');
    const { facts, products } = buildBriefRequest(openRun())!.stats.job!;
    const { layout } = laidRun(openRun()!)!;
    expect(products.map((p) => p.name)).toHaveLength(3);
    expect(get(facts, 'Accent band')).toContain('40 in');
    expect(get(facts, 'Tiled area')).toBe(`${((layout.total.roomArea + layout.band!.total.roomArea) / 92_903.04).toFixed(1)} ft²`);
  });

  it('sheets are bought whole, once for the job; the brief says how many are this place’s', () => {
    setUp('mosaic on sheets, floor and niche');
    const { order } = appFigures();
    const view = buildEstimateView(dto([]), { ...prices, tileUnit: 'area' }, estimateJob()!)!;
    expect(view.lines[0]).toMatchObject({ quantity: order.tiles[0].sheets, unit: 'sheets', rate: { amount: 4, qty: order.tiles[0].area, unit: 'ft²' } });
    const sheets = get(buildBriefRequest(openRun())!.stats.job!.products[1].facts, 'Sheets')!;
    expect(sheets).toContain(`of the job’s ${order.tiles[0].sheets} sheets of 36`);
  });

  it('a product nobody has heard of yet still gets its line: every surface captured is counted', () => {
    setUp('wall run, niche in another tile');
    // Another tile in another niche: one more product in runLines, none of it named in ai/.
    const other = { width: 3 * IN, height: 6 * IN, grout: IN / 8, pattern: 'grid' as const };
    store.setState({ wallRuns: s().wallRuns.map((r) => ({ ...r, panels: r.panels.map((p, i) => (i === 0 ? { ...p, features: [{ id: 'n2', kind: 'niche' as const, x: 6 * IN, y: 48 * IN, width: 12 * IN, height: 12 * IN, interior: { tiled: true, depth: 3 * IN, tile: other } }] } : p)) })) });
    layAll();
    const { order } = appFigures();
    const lines = estimateJob()!.lines.filter((l) => l.counts === 'tile');
    expect(lines.map((l) => l.quantity)).toEqual(order.tiles.map((t) => t.pieces));
    expect(lines).toHaveLength(3);
    expect(buildBriefRequest(openRun())!.stats.job!.products).toHaveLength(3);
  });
});

describe('scope (R3)', () => {
  it('the estimate names every room, the brief its own and the rest', () => {
    setUp('plan room');
    expect(buildEstimateRequest(prices, '$')!.stats.job!.covers).toEqual(['Room 1', 'Room 2']);
    expect(buildBriefRequest()!.stats.job).toMatchObject({ scope: 'room', name: 'Room 1', note: expect.stringContaining('Room 2') });
  });

  it('a floor nobody is laying is not in the estimate, and its own brief says so (029 R4)', () => {
    setUp('wall run, niche in another tile');
    expect(buildEstimateRequest(prices, '$')!.stats.job!.covers).toEqual(['Shower walls']);
    const { job } = buildBriefRequest()!.stats;
    expect(job!.note).toContain('not counted in the job');
    expect(get(job!.products[0].facts, 'Order')).toBe('88 tiles, incl. 10%');
  });

  it('a room not laid out yet is said to be left out', () => {
    setUp('plan room');
    const [a] = s().plan!.rooms;
    store.setState({ roomLayouts: { [a.id]: s().roomLayouts[a.id] } });
    expect(estimateJob()!.job).toMatchObject({ covers: ['Room 1'], note: expect.stringContaining('1 room or run not laid out yet') });
  });

  it('nothing laid: no estimate', () => {
    reset();
    store.setState({ layout: null });
    expect(estimateJob()).toBeNull();
    expect(buildEstimateRequest(prices, '$')).toBeNull();
  });
});

describe('the model’s lines (AC-1.3)', () => {
  const app = () => (setUp('mosaic on sheets, floor and niche'), estimateJob()!);

  it('leaves out a second line for what the app counts, whatever it is called', () => {
    const { lines } = app();
    for (const item of ['Thin-set mortar', 'Thinset', 'Tile', 'Mosaic sheets', 'Unsanded grout', 'Tile adhesive', 'Shower drain assembly', 'Deck mud', 'Schluter edge trim', 'Dry-pack mortar bed'])
      expect([item, appCounts({ item, category: 'other' }, lines)]).toEqual([item, true]);
  });

  it('keeps what is only named after tile or grout', () => {
    const { lines } = app();
    for (const item of ['Tile spacers', 'Tile leveling clips', 'Grout sealer', 'Grout float and sponge', 'Cement backer board', 'Tile saw rental', 'Grout haze remover', 'Uncoupling membrane', 'Demolition of old tile'])
      expect([item, appCounts({ item, category: 'other' }, lines)]).toEqual([item, false]);
    expect(appCounts({ item: 'Tile and grout labour', category: 'labour' }, lines)).toBe(false);
  });

  it('keeps trim and drain on a job where the app has none', () => {
    setUp('single room');
    const { lines } = estimateJob()!;
    expect(appCounts({ item: 'Edge trim', category: 'other' }, lines)).toBe(false);
    expect(appCounts({ item: 'Drain', category: 'other' }, lines)).toBe(false);
  });

  it('two lines of the same name count once; floors and walls labour are two', () => {
    const est = app();
    const view = buildEstimateView(dto([model('Labour, floor', 'labour', 5), model('Labour, walls', 'labour', 12), model('Spacers', 'other', 1, 'bag'), model('spacers', 'other', 1, 'bag')]), prices, est)!;
    expect(view.lines.filter((l) => l.source === 'estimated').map((l) => l.item)).toEqual(['Labour, floor', 'Labour, walls', 'Spacers']);
  });

  it('hours are judged on the whole job and on what they come to', () => {
    const est = app(); // 9.7 m², two places: 35 h at most
    expect(sanityFilter([model('a', 'labour', 30)], est).kept).toHaveLength(1);
    expect(sanityFilter([model('a', 'labour', 30), model('b', 'labour', 30)], est).kept).toHaveLength(1);
    expect(sanityFilter([model('a', 'labour', 300)], est).kept).toHaveLength(0);
  });

  it('everything implausible is a failed estimate; nothing at all is the app’s lines alone', () => {
    const est = app();
    expect(buildEstimateView(dto([model('Labour', 'labour', 900)]), prices, est)).toBeNull();
    expect(buildEstimateView(dto([]), prices, est)!.lines).toHaveLength(est.lines.length);
  });
});

describe('prices (AC-1.4, AC-1.5)', () => {
  it('a bag costs its weight at the price per lb', () => {
    setUp('single room');
    const view = buildEstimateView(dto([]), prices, estimateJob()!)!;
    expect(view.lines.find((l) => l.category === 'adhesive')).toMatchObject({ quantity: 3, rate: { amount: 30, qty: 3 }, subtotal: 90 });
    expect(view.lines[0].subtotal).toBe(244); // 61 × $4
  });

  it('the model’s rate is used only where one was asked for; without it the line is not in the total', () => {
    setUp('shower floor');
    const est = estimateJob()!;
    const view = buildEstimateView(dto([], [{ id: 'drain:0', unitCost: 90 }, { id: 'tile:0', unitCost: 1000 }, { id: 'nope', unitCost: 5 }]), prices, est)!;
    expect(view.lines.find((l) => l.item === 'Centre drain')).toMatchObject({ subtotal: 90, priced: 'model' });
    expect(view.lines[0].subtotal).toBe(2376); // 594 × $4, not 1000
    expect(view.lines.find((l) => l.item === 'Deck mud')).toMatchObject({ subtotal: null, rate: null });
    expect(view.unpriced).toBe(1);
  });

  it('My prices win, per box needs a box size, and those lines are not offered to the proposal twice', () => {
    setUp('single room');
    const { list } = usePriceListStore.getState();
    const product = { id: 'p', name: 'Slate', width: 12 * IN, height: 24 * IN, price: 50, per: 'box' as const };
    usePriceListStore.setState({ list: { ...list, products: [product as never] } });
    const view = buildEstimateView(dto([model('Labour', 'labour')]), prices, estimateJob()!)!;
    expect(view.lines[0]).toMatchObject({ priced: 'list', rate: { amount: 50, qty: 8, unit: 'boxes' }, subtotal: 400 });
    expect(proposalLines(view).map((l) => l.item)).toEqual(['Thinset — large and heavy tile mortar', 'Grout', 'Labour']);
    store.setState({ boxSizes: {} });
    const gap = buildEstimateView(dto([]), prices, estimateJob()!)!.lines[0];
    expect(gap).toMatchObject({ subtotal: null, gap: expect.stringContaining('box size') });
  });
});

describe('prices and counts that are easy to get wrong', () => {
  it('spare tile kept of each colour: the total, at the tile price', () => {
    setUp('single room');
    useOrderStore.getState().setAttic('304.8x609.6', { count: 5, unit: 'tiles' });
    store.setState({ boxSizes: {}, tileConfig: { ...s().tileConfig, pattern: 'checkerboard' } });
    layAll();
    const { order } = appFigures();
    expect(order.attic[0].tiles).toBe(10);
    const spare = buildEstimateView(dto([]), prices, estimateJob()!)!.lines.find((l) => l.item.startsWith('Spare'))!;
    expect(spare).toMatchObject({ quantity: 10, subtotal: 40 });
  });

  it('thinset and grout in My prices take the place of the computed bags, at their price', () => {
    setUp('single room');
    const { list } = usePriceListStore.getState();
    usePriceListStore.setState({ list: { ...list, materials: [{ id: 't', name: 'Flex', kind: 'thinset', unit: 'bag', price: 31, coverage: 40, on: 'all' }, { id: 'g', name: 'Grey', kind: 'grout', unit: 'bag', price: 18, coverage: 100, on: 'all' }] as never } });
    const view = buildEstimateView(dto([]), prices, estimateJob()!)!;
    expect(view.lines.slice(2).map((l) => [l.category, l.quantity, l.priced, l.subtotal])).toEqual([['adhesive', 2, 'list', 62], ['grout', 1, 'list', 18]]);
    expect(proposalLines(view)).toEqual([]);
  });

  it('a list in ft² prices a metric job by the m²; deck mud is 60 lb bags either way', () => {
    setUp('shower floor');
    s().setSystem('metric');
    const { list } = usePriceListStore.getState();
    usePriceListStore.setState({ list: { ...list, unit: 'ft2', products: [{ id: 'p', name: 'Mosaic', width: 2 * IN, height: 2 * IN, hex: false, price: 10, per: 'area', perBox: null, coverage: null }] as never } });
    const { order } = appFigures();
    const view = buildEstimateView(dto([]), prices, estimateJob()!)!;
    expect(view.lines[0].rate).toEqual({ amount: 107.64, qty: order.tiles[0].area, unit: 'm²' });
    expect(view.lines.find((l) => l.item === 'Deck mud')).toMatchObject({ quantity: 3, unit: 'bags (60 lb)', basis: expect.stringContaining('3 × 60 lb bags') });
  });
});

describe('the assistant’s snapshot (R4)', () => {
  it('each product of a floor with a border and rug, at its own overage', () => {
    setUp('border and rug');
    expect(statsDto()!.display.products).toEqual(['Field, 24 in × 12 in: 58 tiles to order, incl. 10%', 'Border, 6 in × 3 in: 88 tiles to order, incl. 15%', 'Rug, 4 in × 4 in: 132 tiles to order, incl. 10%', 'Rug frame, 6 in × 2 in: 37 tiles to order, incl. 15%']);
  });
  it('sheets, with the walls open or the floor', () => {
    setUp('mosaic on sheets, floor and niche');
    const walls = statsDto()!.display.toBuy;
    expect(walls).toContain('of the job’s 21 sheets of 36');
    store.setState({ view: 'floor' });
    expect(statsDto()!.display.toBuy).toBe(walls);
  });
  it('a plain floor sends what it always did', () => {
    setUp('single room');
    expect(statsDto()!.display).not.toHaveProperty('products');
    expect(statsDto()!.display).not.toHaveProperty('toBuy');
  });
});

describe('numbers the app did not give (AC-2.3)', () => {
  const facts = { a: 'Order 1,234 tiles, incl. 10%', b: '13 3/4 in from the left', c: 2.5 };
  it('finds one, and only one', () => {
    expect(unsourcedNumbers('Order 1234 tiles (10%). Strike 13 3/4 in from the left, 2.5 bags. Allow 7 days.', facts)).toEqual(['7']);
  });
  it('a list’s ordinals, 2:1 and 45° are not figures', () => {
    expect(unsourcedNumbers('1. Mark it\n2. Use a 2:1 tile\n3) at 45° diagonal', facts)).toEqual([]);
  });
});
