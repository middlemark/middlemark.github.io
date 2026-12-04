import type { ChecklistLine, ClimberId, EquipmentType, SectionId, TripPlan } from '../domain/types';

/**
 * Minimum personal kit: what every climber needs on their own list. Each need is met by any of
 * its gear types, counted on that climber's rows. A need marked borrowed (from someone outside
 * the trip, or lent by a partner) counts as covered.
 */
export interface KitNeed {
  id: string;
  /** Gear types that meet it; the first one in an enabled section is added when missing. */
  types: string[];
  min: number;
  /** Applies when any of these sections is on. */
  sections: SectionId[];
}

const CLIMBING: SectionId[] = ['sport', 'multipitch'];

export const KIT_NEEDS: KitNeed[] = [
  { id: 'helmet', types: ['helmet'], min: 1, sections: CLIMBING },
  { id: 'harness', types: ['harness'], min: 1, sections: CLIMBING },
  { id: 'shoes', types: ['shoes'], min: 1, sections: CLIMBING },
  { id: 'belay', types: ['belay-device', 'guide-device'], min: 1, sections: CLIMBING },
  { id: 'tether', types: ['cleaning-tether', 'pas', 'slings'], min: 1, sections: CLIMBING },
  // One for the belay device, one for the sling / PAS.
  { id: 'lockers', types: ['sport-lockers', 'locking-biners'], min: 2, sections: CLIMBING },
  { id: 'hitch', types: ['friction-hitch'], min: 1, sections: ['multipitch'] },
  { id: 'headlamp', types: ['headlamp'], min: 1, sections: ['multipitch'] },
];

/** What adding a missing need does: raise a row of this climber, or add one, and turn sections on. */
export interface KitAdd {
  climberId: ClimberId;
  sections: SectionId[];
  items: { typeId: string; qty: number; lineId?: string }[];
}

export interface KitItem {
  need: KitNeed;
  have: number;
  borrowed: boolean;
  /** Rows of this climber that count (or could count) for it. */
  lineIds: string[];
  /** Present when it's missing. */
  add?: KitAdd;
}

const needsFor = (trip: TripPlan) => KIT_NEEDS.filter((n) => n.sections.some((s) => trip.sections[s]));

/** The minimum kit of one climber, need by need. */
export function climberKit(trip: TripPlan, types: Map<string, EquipmentType>, climberId: ClimberId): KitItem[] {
  const borrowed = new Set(trip.kitBorrowed?.[climberId] ?? []);
  const mine = trip.lines.filter((l) => l.climberId === climberId);
  const on = (typeId: string) => {
    const t = types.get(typeId);
    return !!t && trip.sections[t.section];
  };
  return needsFor(trip).map((need) => {
    const rows = mine.filter((l) => need.types.includes(l.typeId));
    const counted = rows.filter((l) => on(l.typeId) && l.qty > 0);
    const have = counted.reduce((s, l) => s + l.qty, 0);
    const item: KitItem = { need, have, borrowed: borrowed.has(need.id), lineIds: rows.map((l) => l.id) };
    if (have < need.min && !item.borrowed) item.add = addFor(trip, types, climberId, need, need.min - have, rows);
    return item;
  });
}

function addFor(trip: TripPlan, types: Map<string, EquipmentType>, climberId: ClimberId, need: KitNeed, missing: number, rows: ChecklistLine[]): KitAdd {
  const known = need.types.filter((id) => types.has(id));
  const typeId = known.find((id) => trip.sections[types.get(id)!.section]) ?? known[0] ?? need.types[0];
  const section = types.get(typeId)?.section;
  const sections = section && !trip.sections[section] ? [section] : [];
  const row = rows.find((l) => l.typeId === typeId);
  // A row already bringing some gets the rest added; a skipped or hidden one is set to what's missing.
  const qty = row ? (row.qty > 0 && !sections.length ? row.qty + missing : Math.max(row.qty, missing)) : missing;
  return { climberId, sections, items: [{ typeId, qty, lineId: row?.id }] };
}

/** Everything missing for one climber, as one add. */
export function mergeAdds(items: KitItem[]): KitAdd | undefined {
  const adds = items.flatMap((i) => (i.add ? [i.add] : []));
  if (!adds.length) return undefined;
  return { climberId: adds[0].climberId, sections: [...new Set(adds.flatMap((a) => a.sections))], items: adds.flatMap((a) => a.items) };
}
