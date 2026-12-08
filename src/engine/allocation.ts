import { BUILTIN_BY_ID, BUILTIN_TYPES, CATALOG_VERSION } from '../domain/catalog';
import { en, type Messages } from '../i18n/en';
import {
  CLIMBER_SLOTS,
  type ChecklistLine,
  type Climber,
  type ClimberId,
  type EquipmentType,
  type Library,
  type PartySize,
  type TripPlan,
  type TripTemplate,
} from '../domain/types';

export function uid(prefix = ''): string {
  const raw =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return prefix + raw.replace(/-/g, '').slice(0, 12);
}

// ── Type resolution ──────────────────────────────────────────────

/** Types visible to a trip: built-ins, then the trip's own custom types, then the library's. */
export function typeIndex(trip: TripPlan, library: Library): Map<string, EquipmentType> {
  const map = new Map<string, EquipmentType>(BUILTIN_BY_ID);
  for (const t of library.customTypes) map.set(t.id, t);
  for (const t of trip.customTypes) map.set(t.id, t); // trip copy wins
  return map;
}

export function allTypes(trip: TripPlan, library: Library): EquipmentType[] {
  return [...typeIndex(trip, library).values()];
}

// ── Climbers ─────────────────────────────────────────────────────

export function activeClimbers(trip: TripPlan): Climber[] {
  return trip.climbers.slice(0, trip.partySize);
}

export function isActiveClimber(trip: TripPlan, id: ClimberId): boolean {
  return CLIMBER_SLOTS.indexOf(id) < trip.partySize;
}

/** Lines that count for this trip: section enabled, climber active (or team row). */
export function activeLines(
  trip: TripPlan,
  types: Map<string, EquipmentType>,
): { line: ChecklistLine; type: EquipmentType }[] {
  const out: { line: ChecklistLine; type: EquipmentType }[] = [];
  for (const line of trip.lines) {
    const type = types.get(line.typeId);
    if (!type || !trip.sections[type.section]) continue;
    if (line.climberId && !isActiveClimber(trip, line.climberId)) continue;
    out.push({ line, type });
  }
  return out;
}

// ── Line creation ────────────────────────────────────────────────

interface NewLineInput {
  name?: string;
  qty?: number;
  notes?: string;
  attrs?: Record<string, string>;
}

function blankLine(type: EquipmentType, climberId: ClimberId | null, input: NewLineInput, groupId: string): ChecklistLine {
  return {
    id: uid('l_'),
    groupId,
    typeId: type.id,
    climberId,
    name: input.name ?? '',
    notes: input.notes ?? '',
    qty: input.qty ?? type.defaultQty,
    attrs: { ...(input.attrs ?? {}) },
    packed: false,
    verified: false,
    carrier: null,
  };
}

/**
 * Create the rows for one item of a type. Per-person types are replicated into
 * every climber slot (inactive slots included), so switching the party from 2
 * to 3 already has the third climber's rows in place.
 */
export function linesForType(type: EquipmentType, input: NewLineInput = {}): ChecklistLine[] {
  const groupId = uid('g_');
  if (type.allocation === 'shared') return [blankLine(type, null, input, groupId)];
  return CLIMBER_SLOTS.map((cid) => blankLine(type, cid, input, groupId));
}

/** Seed rows for a type, with default item names in the given language. */
function seedLines(type: EquipmentType, m: Messages = en): ChecklistLine[] {
  const variants = type.defaults ?? [{ name: '', qty: type.defaultQty }];
  return variants.flatMap((v) => linesForType(type, { name: m.seeds[v.name] ?? v.name, qty: v.qty, attrs: v.attrs }));
}

// ── Trip lifecycle ───────────────────────────────────────────────

function defaultClimbers(m: Messages): Climber[] {
  return CLIMBER_SLOTS.map((id, i) => ({ id, name: m.defaults.climber(i + 1), role: i === 0 ? 'leader' : 'second' }));
}

/** New trip with the default catalog; `m` sets the language of default names. */
export function createTrip(library: Library, name?: string, m: Messages = en): TripPlan {
  const extraTypes = library.customTypes.filter((t) => t.includeByDefault);
  const seedTypes = [...BUILTIN_TYPES, ...extraTypes];
  const now = Date.now();
  return {
    id: uid('t_'),
    name: name ?? m.defaults.newTrip,
    date: new Date().toISOString().slice(0, 10),
    crag: '',
    partySize: 2,
    durationHours: 6,
    maxRappelM: 0,
    bolting: 'bolted',
    climbers: defaultClimbers(m),
    sections: { sport: true, multipitch: true, shared: true },
    lines: seedTypes.flatMap((t) => seedLines(t, m)),
    customTypes: extraTypes.map((t) => ({ ...t })),
    catalogVersion: CATALOG_VERSION,
    createdAt: now,
    updatedAt: now,
  };
}

/** Bring a stored trip up to the current catalog: seed rows for built-in types added since. */
export function migrateTrip(trip: TripPlan): TripPlan {
  let next = moveKitBorrowed(ensureGroups(trip));
  const from = next.catalogVersion ?? 1;
  if (from >= CATALOG_VERSION) return next;
  const added = BUILTIN_TYPES.filter((t) => (t.since ?? 1) > from && !next.lines.some((l) => l.typeId === t.id));
  next = { ...next, catalogVersion: CATALOG_VERSION, lines: [...next.lines, ...added.flatMap((t) => seedLines(t))] };
  return next;
}

/** Kit needs marked borrowed from outside the team: no longer a thing; they show as missing again. */
function moveKitBorrowed(trip: TripPlan): TripPlan {
  if (!trip.kitBorrowed) return trip;
  const { kitBorrowed: _old, ...rest } = trip;
  return rest;
}

/**
 * Trips saved before line groups existed: pair each climber's n-th row of a type
 * into the same group, so the matrix can show them on one line.
 */
function ensureGroups(trip: TripPlan): TripPlan {
  if (trip.lines.every((l) => l.groupId)) return trip;
  const groupFor = new Map<string, string>();
  const seen = new Map<string, number>();
  const lines = trip.lines.map((l) => {
    if (l.groupId) return l;
    if (!l.climberId) return { ...l, groupId: uid('g_') };
    const slot = `${l.climberId}|${l.typeId}`;
    const n = seen.get(slot) ?? 0;
    seen.set(slot, n + 1);
    const key = `${l.typeId}|${n}`;
    if (!groupFor.has(key)) groupFor.set(key, uid('g_'));
    return { ...l, groupId: groupFor.get(key)! };
  });
  return { ...trip, lines };
}

export function duplicateTrip(trip: TripPlan, m: Messages = en): TripPlan {
  const now = Date.now();
  return {
    ...structuredClone(trip),
    id: uid('t_'),
    name: m.defaults.copyOf(trip.name),
    lines: trip.lines.map((l) => ({ ...l, id: uid('l_'), packed: false, verified: false })),
    createdAt: now,
    updatedAt: now,
  };
}

/** A trip as a template: nothing packed or checked, no date, no inventory links kept to stale items. */
export function templateFromTrip(trip: TripPlan, name: string): TripTemplate {
  const copy = structuredClone(trip);
  return {
    id: uid('tpl_'),
    name,
    savedAt: Date.now(),
    trip: { ...copy, name, date: '', lines: copy.lines.map((l) => ({ ...l, packed: false, verified: false })) },
  };
}

/** A new trip from a template, dated today, brought up to the current gear catalog. */
export function tripFromTemplate(template: TripTemplate): TripPlan {
  const now = Date.now();
  const t = migrateTrip(structuredClone(template.trip));
  return {
    ...t,
    id: uid('t_'),
    name: template.name,
    date: new Date().toISOString().slice(0, 10),
    lines: t.lines.map((l) => ({ ...l, id: uid('l_') })),
    createdAt: now,
    updatedAt: now,
  };
}

/** Recommended anchor-management lockers for a party (2 → 3, each extra climber +2). */
export function recommendedAnchorLockers(partySize: PartySize): number {
  return 3 + 2 * (partySize - 2);
}

/**
 * Change party size. Per-person rows for every slot already exist, so scaling up
 * just activates climber 3; any rows missing for that climber are cloned from
 * climber 1 (structure only). Scaling down releases shared items they carried.
 */
export function setPartySize(trip: TripPlan, size: PartySize): TripPlan {
  if (size === trip.partySize) return trip;
  let lines = trip.lines;
  if (size === 3) {
    const has3 = new Set(lines.filter((l) => l.climberId === 'c3').map((l) => `${l.typeId}|${l.name}`));
    const clones = lines
      .filter((l) => l.climberId === 'c1' && !has3.has(`${l.typeId}|${l.name}`))
      .map((l) => ({ ...l, id: uid('l_'), climberId: 'c3' as const, notes: '', attrs: {}, packed: false, verified: false }));
    lines = [...lines, ...clones];
  } else {
    lines = lines.map((l) => (l.carrier === 'c3' ? { ...l, carrier: null } : l));
  }
  return { ...trip, partySize: size, lines };
}
