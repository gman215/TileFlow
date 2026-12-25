import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { validate, asyncHandler } from '../middleware/index.js';
import {
  CreateProjectSchema,
  UpdateProjectSchema,
  SaveLayoutSchema,
} from '../validation.js';

const router = Router();

/**
 * 016 — a room row: an explicit null shower clears it (Prisma needs DbNull for SQL NULL in a Json
 * column); omitted leaves it alone. 039 — its curb's tile has no column, so it is kept in the shower's.
 */
export function roomData(room: Record<string, unknown>): Prisma.RoomCreateWithoutProjectInput {
  const { shower: pan, curbTile, ...rest } = room;
  const shower = pan && curbTile ? { ...pan, curbTile } : pan;
  const out = shower === undefined ? rest : { ...rest, shower: shower === null ? Prisma.DbNull : (shower as Prisma.InputJsonValue) };
  return out as unknown as Prisma.RoomCreateWithoutProjectInput;
}

/**
 * 028 R4 — what a list of projects needs: names, dates and a line of summary.
 * None of the Json columns (plan, walls, finishes and their photos, ordering,
 * proposal, boxes) is read; a project is opened by id.
 */
export const PROJECT_SUMMARY_SELECT = {
  id: true,
  name: true,
  createdAt: true,
  updatedAt: true,
  room: { select: { width: true, height: true, unit: true } },
  tileConfig: { select: { width: true, height: true, pattern: true } },
} as const satisfies Prisma.ProjectSelect;

// ─── List Projects ────────────────────────────────────────────────────────────

router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    // `?view=summary` is the light list (028). Without it the answer is the
    // full payload, as before: an older client — a PWA can keep one on a phone —
    // opens the list's first item as the project, and must not get a stub.
    if (req.query.view === 'summary') {
      const projects = await prisma.project.findMany({
        orderBy: { updatedAt: 'desc' },
        select: PROJECT_SUMMARY_SELECT,
      });
      res.json(projects);
      return;
    }
    const projects = await prisma.project.findMany({
      orderBy: { updatedAt: 'desc' },
      include: { room: true, tileConfig: true },
    });
    res.json(projects);
  })
);

// ─── Get Single Project ───────────────────────────────────────────────────────

router.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const project = await prisma.project.findUnique({
      where: { id: req.params.id },
      include: { room: true, tileConfig: true, layouts: true },
    });

    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    res.json(project);
  })
);

// ─── Create Project ──────────────────────────────────────────────────────────

router.post(
  '/',
  validate(CreateProjectSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { name, room, tileConfig, plan, boxes, walls, ordering, finishes, proposal, mix } = req.body;

    const project = await prisma.project.create({
      data: {
        name,
        // Prisma needs DbNull, not JS null, to store SQL NULL in a Json column.
        plan: plan ?? Prisma.DbNull,
        boxes: boxes ?? Prisma.DbNull,
        walls: walls ?? Prisma.DbNull,
        ordering: ordering ?? Prisma.DbNull,
        finishes: finishes ?? Prisma.DbNull,
        proposal: proposal ?? Prisma.DbNull,
        mix: mix ?? Prisma.DbNull,
        room: { create: roomData(room) },
        tileConfig: { create: tileConfig },
      },
      include: { room: true, tileConfig: true },
    });

    res.status(201).json(project);
  })
);

// ─── Update Project ──────────────────────────────────────────────────────────

router.put(
  '/:id',
  validate(UpdateProjectSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { name, room, tileConfig, plan, boxes, walls, ordering, finishes, proposal, mix } = req.body;

    const project = await prisma.project.update({
      where: { id: req.params.id },
      data: {
        ...(name && { name }),
        // Explicit null clears a plan (back to one room); omitted leaves it.
        ...(plan !== undefined && { plan: plan ?? Prisma.DbNull }),
        ...(boxes !== undefined && { boxes: boxes ?? Prisma.DbNull }),
        ...(walls !== undefined && { walls: walls ?? Prisma.DbNull }),
        ...(ordering !== undefined && { ordering: ordering ?? Prisma.DbNull }),
        ...(finishes !== undefined && { finishes: finishes ?? Prisma.DbNull }),
        ...(proposal !== undefined && { proposal: proposal ?? Prisma.DbNull }),
        ...(mix !== undefined && { mix: mix ?? Prisma.DbNull }),
        ...(room && {
          room: {
            upsert: {
              create: roomData(room),
              update: roomData(room),
            },
          },
        }),
        ...(tileConfig && {
          tileConfig: {
            upsert: {
              create: tileConfig,
              update: tileConfig,
            },
          },
        }),
      },
      include: { room: true, tileConfig: true },
    });

    res.json(project);
  })
);

// ─── Delete Project ──────────────────────────────────────────────────────────

router.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    await prisma.project.delete({ where: { id: req.params.id } });
    res.status(204).send();
  })
);

// ─── Save Layout Snapshot ────────────────────────────────────────────────────

router.post(
  '/:id/layouts',
  validate(SaveLayoutSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const layout = await prisma.savedLayout.create({
      data: {
        project: { connect: { id: req.params.id } },
        ...req.body,
      },
    });
    res.status(201).json(layout);
  })
);

// ─── Get Project Layouts ─────────────────────────────────────────────────────

router.get(
  '/:id/layouts',
  asyncHandler(async (req: Request, res: Response) => {
    const layouts = await prisma.savedLayout.findMany({
      where: { projectId: req.params.id },
      orderBy: { createdAt: 'desc' },
    });
    res.json(layouts);
  })
);

export default router;
