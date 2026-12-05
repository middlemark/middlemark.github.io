import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { COMMUNITY } from '../config';
import { BUILTIN_BY_ID } from '../domain/catalog';
import type { ChecklistLine, Library, TripPlan } from '../domain/types';
import { uid } from '../engine/allocation';
import { tripFromFile } from '../persistence/storage';
import type { Locale } from '../i18n';
import { applyDiff, diffTrip, sameTrip, type DiffTrip } from './diff';

/**
 * Trip links carry the whole trip in the part after '#'. Browsers never send that part to a
 * server, so the trip goes only to the people the link is sent to, and nothing is uploaded.
 */
const KEY = 'trip';
/** Messaging apps cope with long links, but past this some cut them or refuse to preview. */
export const LONG_LINK = 8000;
/** Guards against a crafted link that inflates to something huge. */
const MAX_JSON = 2_000_000;
const MAX_LINK = 200_000;

/** The trip with copies of the sender's own gear types it uses, so it reads the same anywhere. */
export function tripForSharing(trip: TripPlan, library: Library): TripPlan {
  const have = new Set(trip.customTypes.map((t) => t.id));
  const used = new Set(trip.lines.map((l) => l.typeId));
  const extra = library.customTypes.filter((t) => used.has(t.id) && !have.has(t.id) && !BUILTIN_BY_ID.has(t.id));
  // Inventory links point into this device's gear locker: meaningless to anyone else.
  const lines = trip.lines.some((l) => l.itemId) ? trip.lines.map(({ itemId: _i, ...l }) => l) : trip.lines;
  return { ...trip, lines, customTypes: extra.length ? [...trip.customTypes, ...extra.map((t) => ({ ...t }))] : trip.customTypes };
}

const toBase64Url = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (text: string) => {
  const b = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

/** Where links open: the published app, or this copy when none is set. */
function appUrl(): string {
  if (COMMUNITY.siteUrl) return COMMUNITY.siteUrl;
  const here = new URL(window.location.href);
  here.hash = '';
  here.search = '';
  return here.toString();
}

/**
 * Links must stay under ~4000 characters for Telegram. Random ids are most of a trip's size and
 * don't compress, so a link leaves out what the receiver recreates: row ids (new ones are made),
 * group ids (numbered instead) and row fields left at defaults. The trip's id stays, so the
 * receiver can update their copy.
 */
const LINE_DEFAULTS = { name: '', notes: '', qty: 1, packed: false, verified: false, carrier: null } as const;
type PackedLine = Partial<Omit<ChecklistLine, 'id' | 'groupId'>> & { g: number; t: string; c?: string };
interface PackedTrip {
  format: 'middlemark-trip';
  version: 2;
  trip: Omit<TripPlan, 'lines' | 'createdAt'> & { lines: PackedLine[] };
}

export function packTrip(trip: TripPlan): PackedTrip {
  const groups = new Map<string, number>();
  const lines = trip.lines.map((l) => {
    if (!groups.has(l.groupId)) groups.set(l.groupId, groups.size);
    const out: PackedLine = { g: groups.get(l.groupId)!, t: l.typeId };
    if (l.climberId) out.c = l.climberId;
    for (const k of Object.keys(LINE_DEFAULTS) as (keyof typeof LINE_DEFAULTS)[]) if (l[k] !== LINE_DEFAULTS[k]) Object.assign(out, { [k]: l[k] });
    if (Object.keys(l.attrs).length) out.attrs = l.attrs;
    if (l.borrowedFrom) out.borrowedFrom = l.borrowedFrom;
    return out;
  });
  const { createdAt: _created, lines: _lines, ...rest } = trip;
  return { format: 'middlemark-trip', version: 2, trip: { ...rest, lines } };
}

export function unpackTrip(data: PackedTrip): TripPlan {
  const groups = new Map<number, string>();
  const now = Date.now();
  const lines = data.trip.lines.map((p): ChecklistLine => {
    if (!groups.has(p.g)) groups.set(p.g, uid('g_'));
    const { g, t, c, ...rest } = p;
    return { ...LINE_DEFAULTS, attrs: {}, ...rest, id: uid('l_'), groupId: groups.get(g)!, typeId: t, climberId: (c ?? null) as ChecklistLine['climberId'] };
  });
  // Links made before ids were kept have none: those open as a new trip.
  return { id: uid('t_'), updatedAt: now, ...(data.trip as unknown as Partial<TripPlan>), lines, createdAt: now } as TripPlan;
}

/**
 * The shortest link that rebuilds the trip exactly: changes from a fresh trip when that
 * round-trips, otherwise every row (still without ids).
 */
function linkPayload(trip: TripPlan, locale: Locale): object {
  try {
    const diff = diffTrip(trip, locale);
    if (sameTrip(applyDiff(diff), trip)) return diff;
  } catch {
    // Fall through to the full rows.
  }
  return packTrip(trip);
}

export function tripLink(trip: TripPlan, library: Library, locale: Locale, base = appUrl()): string {
  const packed = toBase64Url(deflateSync(strToU8(JSON.stringify(linkPayload(tripForSharing(trip, library), locale))), { level: 9 }));
  return `${base.replace(/#.*$/, '')}#${KEY}=${packed}`;
}

/** The trip in a link's hash, or null when the hash isn't a trip link. Throws on a damaged link. */
export function tripFromHash(hash: string): TripPlan | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const packed = params.get(KEY);
  if (!packed) return null;
  // Checked before inflating: a short link can't expand to more than ~1000× its size.
  if (packed.length > MAX_LINK) throw new Error('Trip link too large');
  const bytes = inflateSync(fromBase64Url(packed));
  if (bytes.length > MAX_JSON) throw new Error('Trip link too large');
  const text = strFromU8(bytes);
  const data = JSON.parse(text) as { format?: string; version?: number; trip?: { lines?: unknown } };
  if (data.format === 'middlemark-trip' && data.version === 3) {
    if (!Array.isArray((data as unknown as DiffTrip).lines)) throw new Error('Not a Middlemark trip link');
    return applyDiff(data as unknown as DiffTrip);
  }
  if (data.format === 'middlemark-trip' && data.version === 2) {
    if (!data.trip || !Array.isArray(data.trip.lines)) throw new Error('Not a Middlemark trip link');
    return unpackTrip(data as PackedTrip);
  }
  // Links made before the compact format carry a whole trip file.
  return tripFromFile(text);
}
