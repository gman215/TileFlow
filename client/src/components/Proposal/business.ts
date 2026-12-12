/**
 * 022 AC-3.1 — the installer's business details: kept in this browser (there
 * are no accounts), copied into each proposal when it is shared.
 */
import { downscaleToJpeg, ImageError } from '../../utils/image';
import { EMPTY_BUSINESS, MAX_LOGO_CHARS, type Business } from './types';

const KEY = 'tileflow.business.v1';
const LOGO = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Stored settings are outside input: keep only well-formed fields. */
export function parseBusiness(raw: unknown): Business {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_BUSINESS };
  const o = raw as Record<string, unknown>;
  return {
    name: str(o.name, 120),
    phone: str(o.phone, 60),
    email: str(o.email, 120),
    web: str(o.web, 200),
    address: str(o.address, 300),
    logo: typeof o.logo === 'string' && o.logo.length <= MAX_LOGO_CHARS && LOGO.test(o.logo) ? o.logo : null,
  };
}

export function readBusiness(): Business {
  try {
    const raw = localStorage.getItem(KEY);
    return parseBusiness(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...EMPTY_BUSINESS };
  }
}

/** False when the browser refused (private mode, quota) — the panel says so. */
export function writeBusiness(b: Business): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(parseBusiness(b)));
    return true;
  } catch {
    return false;
  }
}

const PREFIX = 'data:image/jpeg;base64,';

/** A logo, downscaled to 256 px on its long side, on white, as a small JPEG. */
export async function prepareLogo(file: File): Promise<string> {
  if (file.type && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new ImageError('Choose a logo image — JPEG, PNG or WEBP.');
  }
  try {
    const img = await downscaleToJpeg(file, 256, 0.85, MAX_LOGO_CHARS - PREFIX.length);
    return PREFIX + img.base64;
  } catch {
    throw new ImageError("That logo couldn't be read or made small enough. Try a simpler PNG or JPEG.");
  }
}
