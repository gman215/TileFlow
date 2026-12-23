import { downloadFile, fileSlug } from '../utils/csv';
import { DEFAULT_NAME, openImported, payloadFor, reportError } from './projects';
import type { ProjectPayload } from '../hooks/useProjectActions';

/**
 * 030 R4 — a project as a file, to back it up or move it to another device.
 * The checks are in `checkProject.ts`, loaded on the first use.
 */

/** The server's own limit on a project's body. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const FILE_FORMAT = 1;

export function toFile(payload: ProjectPayload, now = new Date()): string {
  return JSON.stringify({ app: 'tileflow', format: FILE_FORMAT, exportedAt: now.toISOString(), project: { ...payload, name: payload.name.trim() || DEFAULT_NAME } });
}

export type Parsed = { ok: true; payload: ProjectPayload } | { ok: false; message: string };
const no = (message: string): Parsed => ({ ok: false, message });

/** Read a file's text. It may be anything at all: refuse in plain words, never throw. */
export async function parseFile(text: string): Promise<Parsed> {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return no('This file is damaged or is not a TileFlow project.');
  }
  const f = raw as { app?: unknown; format?: unknown; project?: unknown } | null;
  if (!f || typeof f !== 'object' || f.app !== 'tileflow') return no('This is not a TileFlow project file.');
  const version = (f.project as { plan?: { version?: unknown } } | undefined)?.plan?.version;
  if ((typeof f.format === 'number' && f.format > FILE_FORMAT) || (typeof version === 'number' && version > 2))
    return no('This file was made by a newer version of TileFlow. Reload the app to update it, then try again.');
  const { checkProject } = await import('./checkProject');
  const checked = checkProject(f.project);
  // 036 — a proposal is the part that grows: a newer version's is refused by name, not as damage.
  if (!checked.ok && checked.reason.startsWith('proposal')) return no(`The proposal in this file cannot be read by this version of TileFlow. Reload the app to update it, then try again (${checked.reason}).`);
  return checked.ok ? checked : no(`This project file is damaged and was not opened (${checked.reason}).`);
}

export async function importFile(file: File): Promise<boolean> {
  if (file.size > MAX_FILE_BYTES) {
    reportError('This file is too large to be a TileFlow project (over 10 MB). Nothing was changed.');
    return false;
  }
  let parsed: Parsed;
  try {
    parsed = await parseFile(await file.text());
  } catch {
    parsed = no('This file could not be read.');
  }
  if (!parsed.ok) {
    reportError(`${parsed.message} Nothing was changed.`);
    return false;
  }
  return openImported(parsed.payload);
}

/** Download a project of the list, or (null) the open one as it is now. */
export async function exportProject(localId: string | null): Promise<void> {
  const payload = await payloadFor(localId);
  if (!payload) reportError('This project could not be read from this device.');
  else {
    const text = toFile(payload);
    downloadFile(text, 'application/json', `${fileSlug(payload.name, 'project')}.tileflow.json`);
    // Better known now than on the other device.
    const r = await parseFile(text).catch(() => null);
    if (r && !r.ok) reportError(`The file was saved, but TileFlow would not open it again. ${r.message}`);
  }
}
