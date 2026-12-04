import type { CragRecord, GeoPoint } from '../domain/types';
import { uid } from '../engine/allocation';
import { isValid } from '../geo/parse';
import { isLangCode, upgradeNames } from './names';

/**
 * Crag files are GeoJSON, so GitHub shows them on a map in pull requests and any GIS
 * tool can open them. Each crag is one Feature: its geometry is the crag base, the
 * parking point is a property. Coordinates are [lng, lat] as GeoJSON requires.
 */
export const CRAG_FORMAT = 'middlemark-crags';
export const CRAG_FORMAT_VERSION = 1;
export const CRAG_FILE_EXT = '.geojson';

const MAX_FEATURES = 5000;
const MAX_TEXT = 2000;
const MAX_NAMES = 20;

type Position = [number, number];

interface CragFeature {
  type: 'Feature';
  id: string;
  geometry: { type: 'Point'; coordinates: Position } | null;
  properties: {
    name: string;
    names?: Record<string, string>;
    aliases?: string[];
    country?: string;
    parking?: Position;
    maxRappelM?: number;
    approachMin?: number;
    access?: string;
    notes?: string;
    verified?: string;
    source?: string;
    private?: true;
    updatedAt?: string;
  };
}

/** ~10 cm: plenty for a crag, and keeps files and diffs short. */
const pos = (p: GeoPoint): Position => [round6(p.lng), round6(p.lat)];
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

function toFeature(c: CragRecord): CragFeature {
  const text = (s?: string) => (s?.trim() ? s.trim() : undefined);
  const props: CragFeature['properties'] = {
    name: c.name.trim(),
    names: cleanNames(c.names),
    aliases: cleanAliases(c.aliases),
    country: text(c.country),
    parking: c.parking ? pos(c.parking) : undefined,
    maxRappelM: c.maxRappelM || undefined,
    approachMin: c.approachMin || undefined,
    access: text(c.access),
    notes: text(c.notes),
    verified: text(c.verified),
    source: text(c.source),
    private: c.private ? true : undefined,
    updatedAt: c.updatedAt ? new Date(c.updatedAt).toISOString() : undefined,
  };
  // Drop empty keys so files stay readable.
  for (const k of Object.keys(props) as (keyof typeof props)[]) if (props[k] === undefined) delete props[k];
  return { type: 'Feature', id: c.id, geometry: c.base ? { type: 'Point', coordinates: pos(c.base) } : null, properties: props };
}

function cleanNames(names?: Record<string, unknown>): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(names ?? {}).sort(([a], [b]) => a.localeCompare(b)).slice(0, MAX_NAMES)) {
    const lang = k.trim().toLowerCase();
    const name = str(v, 120);
    if (isLangCode(lang) && name) out[lang] = name;
  }
  return Object.keys(out).length ? out : undefined;
}

function cleanAliases(aliases?: unknown): string[] | undefined {
  if (!Array.isArray(aliases)) return undefined;
  const out = [...new Set(aliases.map((a) => str(a, 120)).filter((a): a is string => !!a))].slice(0, MAX_NAMES);
  return out.length ? out : undefined;
}

/** Serializes crags as a pretty-printed GeoJSON crag file. */
export function cragsToFile(crags: CragRecord[]): string {
  const sorted = [...crags].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const collection = { type: 'FeatureCollection', format: CRAG_FORMAT, version: CRAG_FORMAT_VERSION, features: sorted.map(toFeature) };
  return JSON.stringify(collection, null, 2) + '\n';
}

export class CragFileError extends Error {}

const str = (v: unknown, max = MAX_TEXT) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max ? v : undefined);

function point(v: unknown): GeoPoint | undefined {
  if (!Array.isArray(v) || v.length < 2) return undefined;
  const p = { lat: Number(v[1]), lng: Number(v[0]) };
  return isValid(p) ? p : undefined;
}

/**
 * Reads a crag file from a friend, the community list, or any GeoJSON with named points.
 * Invalid features are skipped and counted; a file that isn't GeoJSON throws.
 */
export function parseCragFile(text: string): { crags: CragRecord[]; skipped: number } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new CragFileError('not json');
  }
  const fc = data as { type?: unknown; features?: unknown };
  if (fc?.type !== 'FeatureCollection' || !Array.isArray(fc.features)) throw new CragFileError('not a feature collection');
  if (fc.features.length > MAX_FEATURES) throw new CragFileError('too many features');

  const crags: CragRecord[] = [];
  let skipped = 0;
  const seen = new Set<string>();
  for (const f of fc.features as { id?: unknown; geometry?: { type?: unknown; coordinates?: unknown } | null; properties?: Record<string, unknown> }[]) {
    const p = f?.properties ?? {};
    const name = str(p.name, 120);
    const base = f?.geometry?.type === 'Point' ? point(f.geometry.coordinates) : undefined;
    const parking = point(p.parking);
    if (!name || (!base && !parking)) {
      skipped += 1;
      continue;
    }
    let id = str(f.id, 80) ?? (typeof f.id === 'number' ? String(f.id) : undefined) ?? str(p.id, 80) ?? uid('cr_');
    if (seen.has(id)) id = uid('cr_');
    seen.add(id);
    const country = str(p.country, 2)?.toUpperCase();
    const verified = str(p.verified, 10);
    const updated = typeof p.updatedAt === 'string' ? Date.parse(p.updatedAt) : NaN;
    crags.push(upgradeNames({
      id,
      name,
      altName: str(p.altName, 120),
      names: cleanNames(p.names && typeof p.names === 'object' ? (p.names as Record<string, unknown>) : undefined),
      aliases: cleanAliases(p.aliases),
      country: country && /^[A-Z]{2}$/.test(country) ? country : undefined,
      base,
      parking,
      maxRappelM: num(p.maxRappelM, 500),
      approachMin: num(p.approachMin, 1440),
      access: str(p.access),
      notes: str(p.notes) ?? '',
      verified: verified && /^\d{4}-\d{2}-\d{2}$/.test(verified) ? verified : undefined,
      source: str(p.source, 120),
      private: p.private === true ? true : undefined,
      updatedAt: Number.isFinite(updated) ? updated : undefined,
    } as CragRecord & { altName?: string }));
  }
  return { crags, skipped };
}

/** Same crag content, ignoring when it was edited. */
function sameContent(a: CragRecord, b: CragRecord): boolean {
  return cragsToFile([{ ...a, updatedAt: undefined }]) === cragsToFile([{ ...b, updatedAt: undefined }]);
}

/**
 * Merges incoming crags into the saved list by id. A crag that differs replaces the saved
 * one only when it was edited more recently, so an old file never undoes newer edits.
 */
export function mergeCrags(existing: CragRecord[], incoming: CragRecord[]) {
  const byId = new Map(existing.map((c) => [c.id, c]));
  let added = 0;
  let updated = 0;
  let kept = 0;
  let unchanged = 0;
  for (const c of incoming) {
    const mine = byId.get(c.id);
    if (!mine) {
      byId.set(c.id, c);
      added += 1;
    } else if (sameContent(mine, c)) unchanged += 1;
    else if ((c.updatedAt ?? 0) > (mine.updatedAt ?? 0)) {
      // Archiving is local: an update from someone else doesn't bring the crag back.
      byId.set(c.id, mine.archived ? { ...c, archived: true } : c);
      updated += 1;
    } else kept += 1;
  }
  return { crags: [...byId.values()], added, updated, kept, unchanged };
}

/** File name for a set of crags: the crag's name for one, a count for several. */
export function cragFileName(crags: CragRecord[], stamp = new Date()): string {
  const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40);
  const latin = (c: CragRecord) => [c.names?.en, c.name, ...Object.values(c.names ?? {}), ...(c.aliases ?? [])].find((n) => n && /[a-z]/i.test(n));
  const base = crags.length === 1 ? slug(latin(crags[0]) ?? crags[0].name) || 'crag' : `${crags.length}-crags`;
  return `${base}-${stamp.toISOString().slice(0, 10)}${CRAG_FILE_EXT}`;
}
