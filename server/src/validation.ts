import { z } from 'zod';
import { ProposalDraftSchema } from './proposalSchemas.js';

export const PatternSchema = z.enum([
  'grid',
  'offset-1/2',
  'offset-1/3',
  'herringbone',
  'diagonal-45',
  // 013
  'offset-1/4',
  'basketweave',
  'checkerboard',
  'hexagon',
  // 017
  'chevron',
  'windmill',
  'versailles',
  'random-plank',
]);

/** 017 — a chevron's angle and a random plank's shuffle, carried with the tile they lay. */
const PatternOptions = {
  angle: z.number().finite().min(20).max(70).optional(),
  seed: z.number().int().min(0).max(1_000_000).optional(),
};

/** A drawn outline. Vertex counts are capped so a bad payload can't blow up. */
const PointSchema = z.object({
  x: z.number().finite().min(-1_000_000).max(1_000_000),
  y: z.number().finite().min(-1_000_000).max(1_000_000),
});

const PolygonSchema = z.object({
  vertices: z.array(PointSchema).min(3).max(500),
});

/** What a fixed layout is set out from (011): a cut-out's centre or edge, or a point. */
const PointAnchorSchema = z.object({ kind: z.literal('point'), at: PointSchema });
export const AnchorSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('hole-centre'), hole: z.number().int().min(0).max(49) }),
  z.object({
    kind: z.literal('hole-edge'),
    hole: z.number().int().min(0).max(49),
    edge: z.number().int().min(0).max(499),
    fullTilesFromEdge: z.boolean().optional(),
  }),
  PointAnchorSchema,
]);

export const RoomShapeSchema = z.object({
  boundary: PolygonSchema,
  holes: z.array(PolygonSchema).max(50).default([]),
  referenceWall: z.number().int().min(0).max(499).optional(),
  anchor: AnchorSchema.optional(),
});

/** 016 — a shower floor: drain, slope (rise per run) and curb, mm. */
export const ShowerSchema = z
  .object({
    drain: z.discriminatedUnion('kind', [
      z
        .object({
          kind: z.literal('centre'),
          at: PointSchema,
          size: z.number().min(10).max(1000),
          setOut: z.enum(['free', 'tile', 'joint']).optional(),
        })
        .strict(),
      z
        .object({
          kind: z.literal('linear'),
          wall: z.number().int().min(0).max(499),
          offset: z.number().min(0).max(100000),
          length: z.number().min(10).max(100000),
          width: z.number().min(10).max(1000),
        })
        .strict(),
    ]),
    slope: z.number().min(0.125 / 12 - 1e-9).max(1 / 12 + 1e-9),
    curb: z.object({ wall: z.number().int().min(0).max(499), height: z.number().min(0).max(1000) }).strict().nullable(),
    maxRise: z.number().min(1).max(1000).optional(),
  })
  .strict();

/**
 * 031 — a plan room's shower: walls by id with the spot they were last at. The
 * id is not checked against the plan: a deleted wall is flagged in the app, and
 * must not make the project unsavable.
 */
const WallRefSchema = z.object({ id: z.string().min(1).max(40), near: PointSchema }).strict().nullable();
export const PlanShowerSchema = ShowerSchema.extend({
  drain: z.discriminatedUnion('kind', [ShowerSchema.shape.drain.options[0], ShowerSchema.shape.drain.options[1].extend({ wall: WallRefSchema })]),
  curb: z.object({ wall: WallRefSchema, height: z.number().min(0).max(1000) }).strict().nullable(),
});

/** 039 — a curb's tile. Beside the shower, not in it: the version before refuses a shower with a key it does not know. */
export const CurbTileSchema = z
  .object({
    on: z.boolean(),
    width: z.number().min(1).max(1000),
    length: z.number().min(1).max(100000).optional(),
    tile: z.lazy(() => PlanTileSchema.strict()).optional(),
  })
  .strict();

export const RoomSchema = z.object({
  width: z.number().positive().max(100000),
  height: z.number().positive().max(100000),
  unit: z.enum(['mm', 'cm', 'm', 'inches', 'feet']).default('mm'),
  /** Omitted for a plain rectangular room */
  shape: RoomShapeSchema.nullish(),
  /** A point anchor on a plain rectangle (011); null clears it */
  anchor: PointAnchorSchema.nullish(),
  /** 016 — the floor is a shower pan; null clears it */
  shower: ShowerSchema.nullish(),
  /** 039 — tile on its curb; stored with the shower (there is no column for it) */
  curbTile: CurbTileSchema.nullish(),
});

export const TileConfigSchema = z.object({
  width: z.number().positive().max(10000),
  height: z.number().positive().max(10000),
  grout: z.number().min(0).max(100).default(3.0),
  pattern: PatternSchema.default('grid'),
  alpha: z.number().min(0).max(1).default(0.7),
  beta: z.number().min(0).max(1).default(0.3),
  alignment: z.enum(['optimize', 'center-tile', 'center-grout']).default('optimize'),
});

// ─── Floor plan (008) ─────────────────────────────────────────────────────────

const Id = z.string().min(1).max(40);

const PlanTileSchema = z.object({
  width: z.number().positive().max(10000),
  height: z.number().positive().max(10000),
  grout: z.number().min(0).max(100),
  pattern: PatternSchema,
  ...PatternOptions,
});

// ─── 017 · border and rug ─────────────────────────────────────────────────────

const BandSchema = z.object({
  width: z.number().positive().max(2000),
  height: z.number().positive().max(2000),
  rows: z.number().int().min(1).max(4),
  corners: z.enum(['mitre', 'butt']),
});

/**
 * 041 — a tile baseboard. Its walls are the outline's edges in a single room,
 * and wall references in a plan room.
 */
const baseboardSchema = <W extends z.ZodTypeAny>(wall: W) =>
  z
    .object({
      on: z.boolean(),
      height: z.number().min(10).max(1000),
      source: z.enum(['floor', 'own']),
      tile: z.object({ width: z.number().min(20).max(3000), height: z.number().min(10).max(1000) }).optional(),
      corner: z.enum(['mitre', 'butt']),
      cutEdges: z.boolean().optional(),
      islands: z.boolean().optional(),
      skip: z.array(wall).max(1000).optional(),
      openings: z.array(z.object({ wall, width: z.number().min(1).max(100000), at: z.number().min(0).max(100000).optional() })).max(200).optional(),
    })
    .strict()
    .refine((b) => b.source !== 'own' || b.tile, 'A baseboard in its own tile needs its size');

/** 042 — one straight flight of stairs; sizes in mm, as the engine's `StairFlight`. */
const StairSchema = z
  .object({
    id: Id,
    name: z.string().min(1).max(60),
    width: z.number().min(300).max(6000),
    risers: z.number().int().min(1).max(30),
    rise: z.number().min(50).max(400),
    firstRise: z.number().min(50).max(400).optional(),
    run: z.number().min(100).max(1000),
    nosing: z.number().min(0).max(100),
    thickness: z.number().min(0).max(60),
    top: z.enum(['floor', 'tread']),
    treads: z.boolean(),
    faces: z.boolean(),
    tileConfig: PlanTileSchema,
    riserTile: PlanTileSchema.optional(),
    left: z.enum(['wall', 'open']),
    right: z.enum(['wall', 'open']),
    edge: z.enum(['trim', 'tile']),
    align: z.enum(['auto', 'tile', 'joint']),
    shift: z.number().min(-6000).max(6000).optional(),
  })
  .strict()
  .refine((f) => f.treads || f.faces, 'Stairs need their treads or their risers tiled');

/**
 * A single room's border and rug, and its field tile's angle and shuffle (the
 * TileConfig table has no columns for them). Null: none — every project saved
 * before 017.
 */
/** 044 — heating under a floor; its keep-outs are in the room's space, or the plan's (as far out as a plan goes). */
const heatSchema = (reach: number) =>
  z
    .object({
      on: z.boolean(),
      system: z.enum(['cable-schluter', 'cable-warmup', 'mesh-nuheat', 'own-cable', 'own-mat']),
      volts: z.union([z.literal(120), z.literal(240)]),
      spacing: z.enum(['3', '3-2', '3-4', '4']).optional(),
      clearance: z.number().min(0).max(1000).optional(),
      keepOuts: z
        .array(
          z
            .object({
              kind: z.enum(['vanity', 'toilet', 'tub', 'island', 'other']),
              x: z.number().finite().min(-reach).max(reach),
              y: z.number().finite().min(-reach).max(reach),
              width: z.number().min(1).max(100000),
              height: z.number().min(1).max(100000),
            })
            .strict()
        )
        .max(30)
        .optional(),
      shower: z.boolean().optional(),
      one: z.boolean().optional(),
      spare: z.boolean().optional(),
      sizes: z.array(z.object({ areaMm2: z.number().min(1000).max(1e9), watts: z.number().min(1).max(100000) }).strict()).max(20).optional(),
    })
    .strict();

export const MixSchema = z
  .object({
    ...PatternOptions,
    border: BandSchema.extend({ inset: z.number().finite().min(0).max(100000) }).optional(),
    inlay: z
      .object({
        x: z.number().finite().min(-100000).max(100000),
        y: z.number().finite().min(-100000).max(100000),
        width: z.number().positive().max(100000),
        height: z.number().positive().max(100000),
        tile: z.object({
          width: z.number().positive().max(10000),
          height: z.number().positive().max(10000),
          pattern: PatternSchema,
          ...PatternOptions,
        }),
        alignment: z.enum(['center-tile', 'center-grout']),
        frame: BandSchema.optional(),
      })
      .optional(),
    baseboard: baseboardSchema(z.number().int().min(0).max(10000)).optional(),
    heat: heatSchema(100000).optional(),
    // 042 — the job's stairs, a plan's too: they are no part of any room.
    stairs: z.array(StairSchema).min(1).max(5).optional(),
    // 045 — the job's doorway strips, a plan's too; one on a plan's door is as wide as it unless it says.
    strips: z
      .array(
        z
          .object({ id: Id, kind: z.enum(['flat', 'reducer', 't-bar', 'stone']), length: z.number().min(100).max(10000).optional(), openingId: Id.optional() })
          .strict()
          .refine((s) => s.length !== undefined || s.openingId !== undefined, 'A doorway strip needs a length or a door')
      )
      .min(1)
      .max(30)
      .optional(),
  })
  .strict();

/** 031 — a plan room's border and rug (its tile's angle and shuffle are in its tileConfig); the rug's x/y are plan space. */
const PlanMixSchema = MixSchema.omit({ angle: true, seed: true, inlay: true, baseboard: true, stairs: true, heat: true, strips: true })
  .extend({ inlay: MixSchema.shape.inlay.unwrap().extend(PointSchema.shape).optional() })
  .strict();

const AlignmentSchema = z.enum(['optimize', 'center-tile', 'center-grout']);
const WeightsSchema = z.object({ alpha: z.number().min(0).max(1), beta: z.number().min(0).max(1) });

const LayerSchema = z.object({
  material: z.string().max(60),
  thickness: z.number().finite().min(0).max(1000),
  function: z.enum(['finish', 'substrate', 'core', 'sheathing', 'air']),
});

const AssemblySchema = z
  .object({
    id: Id,
    name: z.string().min(1).max(60),
    layers: z.array(LayerSchema).min(1).max(12),
    framing: z
      .object({ studWidth: z.number().positive().max(1000), studDepth: z.number().positive().max(1000) })
      .optional(),
  })
  .refine((a) => a.layers.filter((l) => l.function === 'core').length === 1, {
    message: 'An assembly needs exactly one core layer',
  });

/**
 * A floor plan. Only the inputs are stored — rooms are derived from the walls
 * on load, so there is no geometry here that could disagree with them.
 * Every reference is checked, so a plan that names a missing node or
 * build-up is a 400 rather than a project that cannot be opened.
 */
const FramingSchema = z.object({
  framedHeight: z.number().positive().max(10000),
  spacing: z.number().positive().max(2000),
  layoutFrom: z.enum(['a', 'b']),
  topPlates: z.union([z.literal(1), z.literal(2)]),
  loadBearing: z.boolean().optional(),
});

const OpeningSchema = z.object({
  id: Id,
  wallId: Id,
  kind: z.enum(['door', 'window', 'cased-opening']),
  center: z.number().finite().min(-100000).max(100000),
  roughWidth: z.number().positive().max(10000),
  roughHeight: z.number().positive().max(10000),
  sillHeight: z.number().min(0).max(10000).optional(),
  floorTransition: z.enum(['centerline', 'through', 'room-side']).optional(),
  side: z.enum(['left', 'right']).optional(),
});

export const PlanSchema = z
  .object({
    /** 1 = 008 (no framing), 2 = 009. The client upgrades a v1 plan on load. */
    version: z.union([z.literal(1), z.literal(2)]),
    framingDefaults: FramingSchema.optional(),
    openings: z.array(OpeningSchema).max(500).default([]),
    junctions: z
      .array(
        z.object({
          nodeId: Id,
          throughWallId: Id.optional(),
          corner: z.enum(['three-stud', 'california']).optional(),
          partition: z.enum(['post', 'ladder']).optional(),
        })
      )
      .max(1000)
      .default([]),
    headerRules: z
      .array(
        z.object({
          loadBearing: z.boolean(),
          maxSpan: z.number().positive().max(1_000_000),
          member: z.string().min(1).max(40),
          plies: z.number().int().min(1).max(4),
          depth: z.number().positive().max(1000),
        })
      )
      .max(20)
      .optional(),
    nodes: z.array(z.object({ id: Id, position: PointSchema })).max(1000),
    walls: z
      .array(
        z.object({
          id: Id,
          a: Id,
          b: Id,
          assemblyId: Id,
          locationLine: z.enum(['centerline', 'core-center', 'finish-left', 'finish-right', 'core-left', 'core-right']),
          flipped: z.boolean().optional(),
          framing: FramingSchema.partial().optional(),
        })
      )
      .max(1500),
    assemblies: z.array(AssemblySchema).max(50),
    rooms: z
      .array(
        z.object({
          id: Id,
          name: z.string().min(1).max(60),
          seed: PointSchema,
          holes: z.array(PolygonSchema).max(50),
          expansionGap: z.number().min(0).max(20),
          referenceWallId: Id.optional(),
          anchor: AnchorSchema.optional(),
          tileConfig: PlanTileSchema,
          alignment: AlignmentSchema,
          weights: WeightsSchema,
          groupId: Id.optional(),
          mix: PlanMixSchema.optional(),
          shower: PlanShowerSchema.optional(),
          baseboard: baseboardSchema(WallRefSchema.unwrap()).optional(),
          curbTile: CurbTileSchema.optional(),
          heat: heatSchema(1e6).optional(),
        })
      )
      .max(100),
    groups: z
      .array(
        z.object({
          id: Id,
          roomIds: z.array(Id).min(2).max(100),
          tileConfig: PlanTileSchema,
          alignment: AlignmentSchema,
          weights: WeightsSchema,
          referenceWallId: Id.optional(),
        })
      )
      .max(50),
  })
  .superRefine((plan, ctx) => {
    const nodes = new Set(plan.nodes.map((n) => n.id));
    const assemblies = new Set(plan.assemblies.map((a) => a.id));
    const rooms = new Set(plan.rooms.map((r) => r.id));
    const groups = new Set(plan.groups.map((g) => g.id));
    plan.walls.forEach((w, i) => {
      if (!nodes.has(w.a) || !nodes.has(w.b)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['walls', i], message: 'Wall refers to a missing node' });
      }
      if (!assemblies.has(w.assemblyId)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['walls', i], message: 'Wall refers to a missing assembly' });
      }
    });
    plan.rooms.forEach((r, i) => {
      if (r.groupId && !groups.has(r.groupId)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['rooms', i], message: 'Room refers to a missing group' });
      }
    });
    plan.groups.forEach((g, i) => {
      if (g.roomIds.some((id) => !rooms.has(id))) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['groups', i], message: 'Group refers to a missing room' });
      }
    });
    const walls = new Set(plan.walls.map((w) => w.id));
    const perWall = new Map<string, number>();
    plan.openings.forEach((o, i) => {
      if (!walls.has(o.wallId)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['openings', i], message: 'Opening refers to a missing wall' });
      }
      perWall.set(o.wallId, (perWall.get(o.wallId) ?? 0) + 1);
    });
    for (const [wallId, n] of perWall) {
      if (n > 20) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['openings'], message: `More than 20 openings on wall ${wallId}` });
      }
    }
  });

// ─── Wall runs (014) ──────────────────────────────────────────────────────────

/** Panel and feature sizes: 1 mm to 20 m */
const Len = z.number().finite().min(1).max(20_000);
/** Positions on a panel may be 0 (on its edge) */
const Pos = z.number().finite().min(0).max(20_000);

/** 032 — how a niche is tiled inside; its own tile, or the run's when there is none. */
const NicheInteriorSchema = z
  .object({
    tiled: z.boolean(),
    depth: z.number().finite().min(10).max(1000),
    tile: PlanTileSchema.strict().optional(),
    shelves: z.array(Pos).max(3).optional(),
    shelfThickness: z.number().finite().min(1).max(200).optional(),
  })
  .strict();

const WallFeatureSchema = z
  .object({
    id: Id,
    kind: z.enum(['window', 'niche', 'valve', 'outlet', 'cut-out']),
    x: Pos,
    y: Pos,
    width: Len,
    height: Len,
    round: z.boolean().optional(),
    interior: NicheInteriorSchema.optional(),
  })
  .refine((f) => !f.interior || f.kind === 'niche', { path: ['interior'], message: 'Only a niche has an inside' });

/** 039 — a bench against a wall: its full width without one. */
const WallBenchSchema = z
  .object({
    on: z.boolean(),
    side: z.enum(['left', 'right']),
    offset: Pos,
    width: Len.optional(),
    height: Len,
    depth: Len,
    slab: z.number().finite().min(1).max(200).optional(),
    tile: PlanTileSchema.strict().optional(),
    against: z.object({ left: z.boolean().optional(), right: z.boolean().optional() }).strict().optional(),
  })
  .strict();

/** 043 — tile on top of a half wall. */
const WallCapSchema = z
  .object({
    on: z.boolean(),
    depth: Len,
    tile: PlanTileSchema.strict().optional(),
    against: z.object({ left: z.boolean().optional(), right: z.boolean().optional() }).strict().optional(),
    plainBack: z.boolean().optional(),
  })
  .strict();

/** 043 — a wall's sloped top. `height` is its tallest point, so no end is over it (half a millimetre is rounding). */
const WallTopSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('slope'), low: z.enum(['left', 'right']), to: Pos, flat: Pos.optional() }).strict(),
  z.object({ kind: z.literal('peak'), left: Pos, right: Pos, at: Pos.optional() }).strict(),
]);

const WallPanelSchema = z.object({
  id: Id,
  width: Len,
  height: Len,
  features: z.array(WallFeatureSchema).max(30),
  corner: z.enum(['inside', 'outside']).optional(),
  continuity: z.enum(['wrap', 'restart']).optional(),
  source: z.object({ wallId: Id, roomId: Id }).optional(),
  bench: WallBenchSchema.optional(),
  top: WallTopSchema.optional(),
  cap: WallCapSchema.optional(),
}).refine((p) => !p.top || (p.top.kind === 'slope' ? p.top.to : Math.max(p.top.left, p.top.right)) <= p.height + 0.5, { path: ['top'], message: 'An end of the wall is higher than its height' });

const RunAnchorSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('run-centre') }),
  z.object({ kind: z.literal('panel-centre'), panelId: Id }),
  z.object({ kind: z.literal('feature-centre'), featureId: z.string().min(1).max(60) }),
  z.object({
    kind: z.literal('feature-edge'),
    featureId: z.string().min(1).max(60),
    edge: z.enum(['left', 'right', 'bottom', 'top']),
    fullTilesFromEdge: z.boolean().optional(),
  }),
  z.object({ kind: z.literal('point'), at: PointSchema }),
]);

/** 038 — an accent band round the run: its patterns are those that make whole rows. */
const WallBandSchema = z
  .object({
    on: z.boolean(),
    bottom: Pos,
    rows: z.number().int().min(1).max(12),
    tile: PlanTileSchema.extend({ pattern: z.enum(['grid', 'offset-1/2', 'checkerboard']) }).strict(),
  })
  .strict();

/**
 * A tiled wall run. References inside the run are checked here; references to
 * the plan (a linked panel's wall and room, a plan opening used as an anchor)
 * are checked against the plan in the same request, below.
 */
export const WallRunSchema = z
  .object({
    id: Id,
    name: z.string().min(1).max(100),
    panels: z.array(WallPanelSchema).min(1).max(8),
    tileConfig: PlanTileSchema,
    alignment: AlignmentSchema,
    weights: WeightsSchema,
    startHeight: Pos.optional(),
    anchor: RunAnchorSchema.optional(),
    band: WallBandSchema.optional(),
  })
  .superRefine((run, ctx) => {
    const panels = new Set(run.panels.map((p) => p.id));
    const features = new Set(run.panels.flatMap((p) => p.features.map((f) => f.id)));
    const a = run.anchor;
    if (a?.kind === 'panel-centre' && !panels.has(a.panelId)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['anchor'], message: 'Anchor refers to a missing panel' });
    }
    // Plan openings appear on linked panels as `plan:<openingId>` (T7).
    if ((a?.kind === 'feature-centre' || a?.kind === 'feature-edge') && !features.has(a.featureId) && !a.featureId.startsWith('plan:')) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['anchor'], message: 'Anchor refers to a missing feature' });
    }
  });

type WallRunInput = z.infer<typeof WallRunSchema>;
type PlanInput = z.infer<typeof PlanSchema>;

/** Linked panels and plan-opening anchors must name things in the plan sent with them. */
function checkWallRefs(data: { walls?: WallRunInput[] | null; plan?: PlanInput | null }, ctx: z.RefinementCtx) {
  if (!data.walls) return;
  const plan = data.plan;
  const walls = new Set(plan?.walls.map((w) => w.id) ?? []);
  const rooms = new Set(plan?.rooms.map((r) => r.id) ?? []);
  const openings = new Set(plan?.openings.map((o) => o.id) ?? []);
  data.walls.forEach((run, i) => {
    run.panels.forEach((p, j) => {
      if (p.source && (!walls.has(p.source.wallId) || !rooms.has(p.source.roomId))) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['walls', i, 'panels', j, 'source'], message: 'Panel refers to a missing plan wall or room' });
      }
    });
    const a = run.anchor;
    if ((a?.kind === 'feature-centre' || a?.kind === 'feature-edge') && a.featureId.startsWith('plan:') && !openings.has(a.featureId.slice(5))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['walls', i, 'anchor'], message: 'Anchor refers to a missing plan opening' });
    }
  });
}

// ─── Ordering (015) ───────────────────────────────────────────────────────────

/** Whole percent overage, 0–50 */
const Pct = z.number().int().min(0).max(50);
/** The boxes key ("300x600", "hex200"), optionally per checkerboard colour ("|0", "|1") */
const ProductKey = /^(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)(\|[01])?$/;
const most = (n: number) => (r: Record<string, unknown>) => Object.keys(r).length <= n;

/** 040 — the rooms and runs an item is for, and pieces in a pack */
const SettingPlaces = z.array(Id).max(250);
const Pack = z.number().int().min(1).max(10_000).optional();

export const OrderingSchema = z
  .object({
    rooms: z.record(Id, Pct).refine(most(200), 'At most 200 room buffers').default({}),
    runs: z.record(Id, Pct).refine(most(50), 'At most 50 run buffers').default({}),
    attic: z
      .record(
        z.string().regex(ProductKey),
        z.object({ count: z.number().int().min(1).max(10000), unit: z.enum(['tiles', 'boxes']) }).strict()
      )
      .refine(most(50), 'At most 50 attic stock entries')
      .default({}),
    /** 029 — tile thickness (mm) and trowel notch, by product */
    materials: z
      .record(
        z.string().regex(/^(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/),
        z
          .object({ thickness: z.number().min(2).max(50).optional(), notch: z.enum(['v3-16', 'sq1-4', 'sq1-4x3-8', 'sq1-2', 'sq1-2x3-4']).optional() })
          .strict()
      )
      .refine(most(50), 'At most 50 tile material settings')
      .optional(),
    /** 035 — products sold on sheets: pieces on one, its size (mm), and sheets in a box */
    sheets: z
      .record(
        z.string().regex(/^(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/),
        z
          .object({
            pieces: z.number().int().min(1).max(10_000),
            width: z.number().min(50).max(2_000).optional(),
            height: z.number().min(50).max(2_000).optional(),
            perBox: z.number().int().min(1).max(1_000).optional(),
          })
          .strict()
          .refine((s) => (s.width === undefined) === (s.height === undefined), 'A sheet size needs both sides')
      )
      .refine(most(50), 'At most 50 products on sheets')
      .optional(),
    /** 040 — what else the job buys: an item is there when it is on; places are room and run ids */
    setting: z
      .object({
        board: z.object({ places: SettingPlaces, sheet: z.enum(['small', 'large']), pack: Pack }).strict(),
        membrane: z.object({ places: SettingPlaces, kind: z.enum(['liquid', 'sheet']) }).strict(),
        primer: z.object({ places: SettingPlaces }).strict(),
        spacers: z.object({ pack: Pack }).strict(),
        clips: z.object({ pack: Pack }).strict(),
        sealant: z.object({ places: SettingPlaces }).strict(),
        trim: z.object({ stock: z.enum(['short', 'long']) }).strict(),
      })
      .partial()
      .strict()
      .optional(),
    /** 029 — count the floor of a job with wall runs */
    floor: z.boolean().optional(),
    /** A project first saved before 015, pinned at its old buffer */
    fallback: Pct.optional(),
  })
  .strict();
// 019 — a tile's look, by product and surface ("w:" for a wall). Photos are
// small JPEGs (≤ 256 px, downscaled in the browser), stored once by id; the
// caps keep a project with every photo used near 2 MB.
const hexColour = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const textureRef = z.string().regex(/^[0-9a-f]{8}$/);
export const FinishesSchema = z
  .object({
    tiles: z
      .record(
        z.string().regex(/^(w:)?(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/),
        z
          .object({ color: hexColour, texture: textureRef.optional(), color2: hexColour.optional(), texture2: textureRef.optional(), grout: hexColour.optional() })
          .strict()
      )
      .refine((r) => Object.keys(r).length <= 50, 'At most 50 tile looks'),
    textures: z
      .record(textureRef, z.string().max(100_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/))
      .refine((r) => Object.keys(r).length <= 20, 'At most 20 tile photos'),
  })
  .strict()
  .superRefine((f, ctx) => {
    for (const [k, t] of Object.entries(f.tiles)) {
      for (const slot of ['texture', 'texture2'] as const) {
        const id = t[slot];
        if (id && !f.textures[id]) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['tiles', k, slot], message: 'Look refers to a missing photo' });
      }
    }
  });

const ProjectFields = z.object({
  name: z.string().min(1).max(200),
  room: RoomSchema,
  tileConfig: TileConfigSchema,
  /** Omitted or null for a single-room project */
  plan: PlanSchema.nullish(),
  /** 012 — pieces per box, keyed by tile product ("300x600"); null clears */
  boxes: z
    .record(z.string().regex(/^(\d+(\.\d)?x\d+(\.\d)?|hex\d+(\.\d)?)$/), z.number().int().min(1).max(10000))
    .refine((r) => Object.keys(r).length <= 50, 'At most 50 box sizes')
    .nullish(),
  /** 014 — tiled wall runs; null clears */
  walls: z.array(WallRunSchema).max(20).nullish(),
  /** 015 — order buffers and attic stock; null marks a pre-015 project */
  ordering: OrderingSchema.nullish(),
  /** 019 — tile colours, photos and grout colours; null clears */
  finishes: FinishesSchema.nullish(),
  /** 022 — the customer proposal's draft: options, prices, terms; null clears */
  proposal: ProposalDraftSchema.nullish(),
  /** 017 — border, rug, chevron angle, plank shuffle (single room); null clears */
  mix: MixSchema.nullish(),
});

export const CreateProjectSchema = ProjectFields.superRefine(checkWallRefs);

/**
 * A partial update. A run linked to the plan is only checked when the plan is
 * sent with it — the client always sends both, so a stale link cannot slip by.
 */
export const UpdateProjectSchema = ProjectFields.partial().superRefine((data, ctx) => {
  if (data.walls && data.plan !== undefined) checkWallRefs(data, ctx);
  else if (data.walls?.some((r) => r.panels.some((p) => p.source))) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['walls'], message: 'Send the plan with runs linked to it' });
  }
});

// Layout versions may carry different JSON fields. Both snapshot values must
// be present before attempting to write the required database columns.
const SnapshotValue = z.unknown().refine((value) => value != null, 'Snapshot data is required');

export const SaveLayoutSchema = z.object({
  layoutData: SnapshotValue,
  configData: SnapshotValue,
  score: z.number().finite(),
  label: z.string().optional(),
});
