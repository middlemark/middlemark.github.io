import type { ChecklistLine, ClimberId, EquipmentType, SectionId, TripPlan } from '../domain/types';
import { tripDaylight } from './daylight';
import { rainLevel, type DayWeather } from '../weather/forecast';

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
  // Also on any trip that runs into the dark (see needsFor).
  { id: 'headlamp', types: ['headlamp', 'day-headlamp'], min: 1, sections: ['multipitch'] },
  // Only when the forecast calls for them (see needsFor).
  { id: 'rainShell', types: ['shell', 'rain-jacket'], min: 1, sections: [] },
  { id: 'warmLayer', types: ['warm-layer'], min: 1, sections: [] },
];

/** What the trip day's forecast asks for: likely rain, a cold day (under 10°), a hot one (30° and up). */
export function weatherCalls(weather?: DayWeather): { wet: boolean; cold: boolean; hot: boolean } {
  if (!weather) return { wet: false, cold: false, hot: false };
  return { wet: rainLevel(weather.rainMm, weather.rainChance) !== 'ok', cold: weather.minC < 10, hot: weather.maxC >= 30 };
}

/**
 * What fixing a missing need does: raise a climber's row, or add one, and turn sections on. Usually
 * the climber's own row; for a borrowed item, the lender's, so they bring enough for both.
 */
export interface KitAdd {
  sections: SectionId[];
  items: { climberId: ClimberId; typeId: string; qty: number; lineId?: string; borrowedFrom?: ClimberId }[];
}

export interface KitItem {
  need: KitNeed;
  have: number;
  /** The teammate it's borrowed from, when it is. */
  borrowedFrom?: ClimberId;
  /** Borrowed from a teammate who isn't on the trip, or doesn't list enough for everyone using it. */
  lenderLacks?: boolean;
  /** How many the lender lists, and how many they'd need (their own plus each borrower's). */
  lenderHas?: number;
  lenderNeeds?: number;
  /** Rows of this climber that count (or could count) for it. */
  lineIds: string[];
  /** This climber's rows for it that are in a section that's on (where a borrow mark goes). */
  rowIds: string[];
  /** Present when it's missing. */
  add?: KitAdd;
}

const needsFor = (trip: TripPlan, weather?: DayWeather) => {
  const dark = !!tripDaylight(trip)?.dark;
  const { wet, cold } = weatherCalls(weather);
  return KIT_NEEDS.filter(
    (n) =>
      n.sections.some((s) => trip.sections[s]) ||
      (dark && n.id === 'headlamp') ||
      (wet && n.id === 'rainShell') ||
      (cold && n.id === 'warmLayer'),
  );
};

/** Climbers on the trip (the first `partySize` slots). */
const activeIds = (trip: TripPlan) => trip.climbers.slice(0, trip.partySize).map((c) => c.id);

/** The minimum kit of one climber, need by need; `weather` adds what the forecast calls for. */
export function climberKit(trip: TripPlan, types: Map<string, EquipmentType>, climberId: ClimberId, weather?: DayWeather): KitItem[] {
  const on = (typeId: string) => {
    const t = types.get(typeId);
    return !!t && trip.sections[t.section];
  };
  const active = activeIds(trip);
  /** What a climber brings themselves for a need. */
  const own = (cid: ClimberId, need: KitNeed) =>
    trip.lines.filter((l) => l.climberId === cid && need.types.includes(l.typeId) && on(l.typeId) && l.qty > 0 && !l.borrowedFrom).reduce((s, l) => s + l.qty, 0);
  return needsFor(trip, weather).map((need) => {
    const rowsOf = (cid: ClimberId) => trip.lines.filter((l) => l.climberId === cid && need.types.includes(l.typeId));
    const rows = rowsOf(climberId);
    const shown = rows.filter((l) => on(l.typeId));
    const borrowedFrom = shown.find((l) => l.borrowedFrom && l.borrowedFrom !== climberId)?.borrowedFrom;
    const have = own(climberId, need);
    const item: KitItem = { need, have, borrowedFrom, lineIds: rows.map((l) => l.id), rowIds: shown.map((l) => l.id) };
    if (borrowedFrom) {
      // A lender needs one for themselves and one for each climber borrowing it.
      const borrowers = active.filter(
        (c) => c !== borrowedFrom && rowsOf(c).some((l) => on(l.typeId) && l.borrowedFrom === borrowedFrom),
      ).length;
      item.lenderHas = own(borrowedFrom, need);
      item.lenderNeeds = need.min * (1 + borrowers);
      const short = item.lenderNeeds - item.lenderHas;
      if (!active.includes(borrowedFrom)) {
        item.lenderLacks = true;
        item.add = addFor(trip, types, climberId, need, need.min - have, rows);
      } else if (short > 0) {
        item.lenderLacks = true;
        item.add = addFor(trip, types, borrowedFrom, need, short, rowsOf(borrowedFrom));
      }
    } else if (have < need.min) item.add = addFor(trip, types, climberId, need, need.min - have, rows);
    return item;
  });
}

function addFor(trip: TripPlan, types: Map<string, EquipmentType>, climberId: ClimberId, need: KitNeed, missing: number, rows: ChecklistLine[]): KitAdd {
  const known = need.types.filter((id) => types.has(id));
  const typeId = known.find((id) => trip.sections[types.get(id)!.section]) ?? known[0] ?? need.types[0];
  const section = types.get(typeId)?.section;
  const sections = section && !trip.sections[section] ? [section] : [];
  // Prefer a row they bring themselves; adding to a borrowed row makes it their own (the store clears the borrow).
  const row = rows.find((l) => l.typeId === typeId && !l.borrowedFrom) ?? rows.find((l) => l.typeId === typeId);
  // A row already bringing some gets the rest added; a skipped, hidden or borrowed one is set to what's missing.
  const own = row && !row.borrowedFrom ? row.qty : 0;
  const qty = own > 0 && !sections.length ? own + missing : Math.max(own, missing);
  return { sections, items: [{ climberId, typeId, qty, lineId: row?.id }] };
}

/** Everything missing for one climber, as one add. */
export function mergeAdds(items: KitItem[]): KitAdd | undefined {
  const adds = items.flatMap((i) => (i.add ? [i.add] : []));
  if (!adds.length) return undefined;
  return { sections: [...new Set(adds.flatMap((a) => a.sections))], items: adds.flatMap((a) => a.items) };
}
