import type { ChecklistLine, Library, TripPlan } from '../domain/types';
import { createTrip, uid } from '../engine/allocation';
import { MESSAGES, type Locale } from '../i18n';

/**
 * "Changes only" trip links. Every new trip starts from the same default gear list, so a link
 * can carry just what differs from that starting trip: the trip's own details and the gear
 * rows that were edited, added or removed. The receiver rebuilds the starting trip and applies
 * the changes.
 *
 * A fingerprint of the starting trip travels with the link. If the receiver's app builds a
 * different one (a later version changed the default gear), the link is refused instead of
 * opening a wrong trip.
 */

const EMPTY_LIBRARY: Library = { items: [], customTypes: [], crags: [] };
const LINE_FIELDS = ['name', 'notes', 'qty', 'attrs', 'packed', 'verified', 'carrier', 'borrowedFrom'] as const;
/** Fields the fingerprint reads; fixed, so adding a row field doesn't refuse links from earlier versions. */
const FINGERPRINT_FIELDS = ['name', 'notes', 'qty', 'attrs', 'packed', 'verified', 'carrier'] as const;
type LineField = (typeof LINE_FIELDS)[number];
type LineValues = Partial<Pick<ChecklistLine, LineField>>;

/** An unchanged run of starting rows [from, to], an edited starting row, or a new row. */
type Token = [number, number] | ({ i: number } & LineValues) | ({ t: string; c?: string; g?: number } & LineValues);

export interface DiffTrip {
  format: 'middlemark-trip';
  version: 3;
  /** Language of the starting trip's row names. */
  l: Locale;
  /** Fingerprint of the starting trip. */
  f: string;
  /** Trip details that differ from the starting trip (name and date always). */
  trip: Partial<TripPlan>;
  lines: Token[];
}

export class OtherVersionError extends Error {}

function baseTrip(locale: Locale): TripPlan {
  return createTrip(EMPTY_LIBRARY, undefined, MESSAGES[locale]);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Which earlier row each row shares a group with (-1: starts its own), independent of ids. */
function groupShape(lines: ChecklistLine[]): number[] {
  const first = new Map<string, number>();
  return lines.map((l, i) => {
    const at = first.get(l.groupId);
    if (at === undefined) first.set(l.groupId, i);
    return at ?? -1;
  });
}

function fingerprint(base: TripPlan): string {
  const text = JSON.stringify([base.catalogVersion, base.climbers, base.lines.map((l) => [l.typeId, l.climberId, ...FINGERPRINT_FIELDS.map((k) => l[k])]), groupShape(base.lines)]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** Row key for matching: the n-th row with this type, climber and name (variants differ by name). */
function keys(lines: ChecklistLine[]): string[] {
  const seen = new Map<string, number>();
  return lines.map((l) => {
    const k = `${l.typeId}|${l.climberId ?? ''}|${l.name}`;
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return `${k}|${n}`;
  });
}

function changed(line: ChecklistLine, from?: ChecklistLine): LineValues {
  const out: LineValues = {};
  for (const k of LINE_FIELDS) {
    const v = line[k];
    const was = from ? from[k] : NEW_LINE[k];
    if (!same(v, was)) Object.assign(out, { [k]: v });
  }
  return out;
}

const NEW_LINE: Pick<ChecklistLine, LineField> = { borrowedFrom: undefined, name: '', notes: '', qty: 1, attrs: {}, packed: false, verified: false, carrier: null };

/** The trip as changes from the starting trip in `locale`. */
export function diffTrip(trip: TripPlan, locale: Locale): DiffTrip {
  const base = baseTrip(locale);
  const baseIndex = new Map(keys(base.lines).map((k, i) => [k, i]));
  const tripKeys = keys(trip.lines);
  const shape = groupShape(trip.lines);

  const tokens: Token[] = [];
  const pushRun = (i: number) => {
    const last = tokens[tokens.length - 1];
    if (Array.isArray(last) && last[1] === i - 1) last[1] = i;
    else tokens.push([i, i]);
  };

  trip.lines.forEach((line, at) => {
    const bi = baseIndex.get(tripKeys[at]);
    if (bi !== undefined) {
      baseIndex.delete(tripKeys[at]);
      const diff = changed(line, base.lines[bi]);
      if (Object.keys(diff).length) tokens.push({ i: bi, ...diff });
      else pushRun(bi);
    } else {
      const token: Token = { t: line.typeId, ...changed(line) };
      if (line.climberId) token.c = line.climberId;
      if (shape[at] >= 0) token.g = shape[at];
      tokens.push(token);
    }
  });

  // The id and last edit let the receiver update their copy instead of adding another.
  const details: Partial<TripPlan> = { id: trip.id, updatedAt: trip.updatedAt, name: trip.name, date: trip.date };
  const { id: _id, lines: _lines, createdAt: _c, updatedAt: _u, catalogVersion: _v, ...rest } = trip;
  for (const [k, v] of Object.entries(rest)) if (!same(v, base[k as keyof TripPlan])) Object.assign(details, { [k]: v });
  return { format: 'middlemark-trip', version: 3, l: locale, f: fingerprint(base), trip: details, lines: tokens };
}

/** Rebuilds the trip from its changes. Throws OtherVersionError when the starting trips differ. */
export function applyDiff(data: DiffTrip): TripPlan {
  const locale: Locale = data.l === 'en' ? 'en' : 'he';
  const base = baseTrip(locale);
  if (fingerprint(base) !== data.f) throw new OtherVersionError('starting trip differs');
  const lines: ChecklistLine[] = [];
  const baseGroup = new Map<string, string>();
  const groupOfBase = (bi: number) => {
    const g = base.lines[bi].groupId;
    if (!baseGroup.has(g)) baseGroup.set(g, uid('g_'));
    return baseGroup.get(g)!;
  };
  for (const token of data.lines) {
    if (Array.isArray(token)) {
      for (let i = token[0]; i <= token[1]; i++) {
        if (!base.lines[i]) throw new Error('bad row');
        lines.push({ ...base.lines[i], id: uid('l_'), groupId: groupOfBase(i) });
      }
    } else if ('i' in token) {
      const { i, ...values } = token;
      if (!base.lines[i]) throw new Error('bad row');
      lines.push({ ...base.lines[i], ...values, id: uid('l_'), groupId: groupOfBase(i) });
    } else {
      const { t, c, g, ...values } = token;
      const groupId = g !== undefined && lines[g] ? lines[g].groupId : uid('g_');
      lines.push({ ...NEW_LINE, ...values, id: uid('l_'), typeId: t, climberId: (c ?? null) as ChecklistLine['climberId'], groupId });
    }
  }
  const now = Date.now();
  return { ...base, id: uid('t_'), createdAt: now, updatedAt: now, ...data.trip, lines } as TripPlan;
}

/** The trip with ids and timestamps removed and groups as positions, for exact comparison. */
export function comparable(trip: TripPlan) {
  const { id: _id, createdAt: _c, updatedAt: _u, lines, ...rest } = trip;
  // itemId links a row to this device's inventory; it isn't shared, so it isn't compared.
  return { ...rest, lines: lines.map(({ id: _l, groupId: _g, itemId: _i, ...l }) => l), groups: groupShape(lines) };
}

/** JSON with object keys sorted, so equal trips compare equal whatever order fields were set in. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.keys(v)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  return JSON.stringify(v);
}

/** Whether two trips have the same content, ignoring ids, timestamps and field order. */
export const sameTrip = (a: TripPlan, b: TripPlan) => stable(comparable(a)) === stable(comparable(b));
