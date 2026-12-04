import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { COMMUNITY } from '../config';
import { BUILTIN_BY_ID } from '../domain/catalog';
import type { Library, TripPlan } from '../domain/types';
import { tripFromFile, type TripFile } from '../persistence/storage';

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
  return extra.length ? { ...trip, customTypes: [...trip.customTypes, ...extra.map((t) => ({ ...t }))] } : trip;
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

export function tripLink(trip: TripPlan, library: Library, base = appUrl()): string {
  const file: TripFile = { format: 'middlemark-trip', version: 1, trip: tripForSharing(trip, library) };
  const packed = toBase64Url(deflateSync(strToU8(JSON.stringify(file)), { level: 9 }));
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
  return tripFromFile(strFromU8(bytes));
}
