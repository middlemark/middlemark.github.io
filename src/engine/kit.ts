import type { ChecklistLine, ClimberId, EquipmentType, SectionId, TripPlan } from '../domain/types';

/**
 * Minimum personal kit: what every climber needs on their own list. Each need is met by any of
 * its gear types, counted on that climber's own rows, or covered by a teammate they borrow it from
 * when that teammate brings it.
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
  items: { typeId: string; qty: number; lineId?: string; borrowedFrom?: ClimberId }[];
}

export interface KitItem {
  need: KitNeed;
  have: number;
  /** The teammate it's borrowed from, when it is. */
  borrowedFrom?: ClimberId;
  /** Borrowed from a teammate who doesn't bring it (or isn't on the trip). */
  lenderLacks?: boolean;
  /** Rows of this climber that count (or could count) for it. */
  lineIds: string[];
  /** This climber's rows for it that are in a section that's on (where a borrow mark goes). */
  rowIds: string[];
  /** Present when it's missing. */
  add?: KitAdd;
}

const needsFor = (trip: TripPlan) => KIT_NEEDS.filter((n) => n.sections.some((s) => trip.sections[s]));

/** Climbers on the trip (the first `partySize` slots). */
const activeIds = (trip: TripPlan) => trip.climbers.slice(0, trip.partySize).map((c) => c.id);

/** The minimum kit of one climber, need by need. */
export function climberKit(trip: TripPlan, types: Map<string, EquipmentType>, climberId: ClimberId): KitItem[] {
  const on = (typeId: string) => {
    const t = types.get(typeId);
    return !!t && trip.sections[t.section];
  };
  const active = activeIds(trip);
  /** What a climber brings themselves for a need. */
  const own = (cid: ClimberId, need: KitNeed) =>
    trip.lines.filter((l) => l.climberId === cid && need.types.includes(l.typeId) && on(l.typeId) && l.qty > 0 && !l.borrowedFrom).reduce((s, l) => s + l.qty, 0);
  return needsFor(trip).map((need) => {
    const rows = trip.lines.filter((l) => l.climberId === climberId && need.types.includes(l.typeId));
    const shown = rows.filter((l) => on(l.typeId));
    const borrowedFrom = shown.find((l) => l.borrowedFrom && l.borrowedFrom !== climberId)?.borrowedFrom;
    const lenderLacks = !!borrowedFrom && (!active.includes(borrowedFrom) || own(borrowedFrom, need) < 1);
    const have = own(climberId, need);
    const item: KitItem = { need, have, borrowedFrom, lenderLacks, lineIds: rows.map((l) => l.id), rowIds: shown.map((l) => l.id) };
    const covered = have >= need.min || (!!borrowedFrom && !lenderLacks);
    if (!covered) item.add = addFor(trip, types, climberId, need, need.min - have, rows);
    return item;
  });
}

function addFor(trip: TripPlan, types: Map<string, EquipmentType>, climberId: ClimberId, need: KitNeed, missing: number, rows: ChecklistLine[]): KitAdd {
  const known = need.types.filter((id) => types.has(id));
  const typeId = known.find((id) => trip.sections[types.get(id)!.section]) ?? known[0] ?? need.types[0];
  const section = types.get(typeId)?.section;
  const sections = section && !trip.sections[section] ? [section] : [];
  const row = rows.find((l) => l.typeId === typeId);
  // Adding means bringing their own: the row stops being borrowed (see the store).
  // A row already bringing some gets the rest added; a skipped or hidden one is set to what's missing.
  // A borrowed row brought nothing of its own, so it's set to what's missing.
  const own = row && !row.borrowedFrom ? row.qty : 0;
  const qty = own > 0 && !sections.length ? own + missing : Math.max(own, missing);
  return { climberId, sections, items: [{ typeId, qty, lineId: row?.id }] };
}

/** Everything missing for one climber, as one add. */
export function mergeAdds(items: KitItem[]): KitAdd | undefined {
  const adds = items.flatMap((i) => (i.add ? [i.add] : []));
  if (!adds.length) return undefined;
  return { climberId: adds[0].climberId, sections: [...new Set(adds.flatMap((a) => a.sections))], items: adds.flatMap((a) => a.items) };
}
