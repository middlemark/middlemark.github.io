import { BUILTIN_BY_ID } from '../domain/catalog';
import { gearDay, itemFlags } from '../domain/inventory';
import type { BoltingStyle, ChecklistLine, ClimberId, EquipmentType, GearLockerItem, PartySize, SectionId, TripPlan } from '../domain/types';
import { activeClimbers, activeLines, recommendedAnchorLockers } from './allocation';
import { tripDaylight } from './daylight';
import { climberKit, mergeAdds, weatherCalls, type KitAdd } from './kit';
import type { DayWeather } from '../weather/forecast';

export const LITERS_PER_PERSON_HOUR = 0.5;
/** On a hot day (30° and up) plan this much more water: a rule of thumb, not a medical figure. */
export const HOT_WATER_FACTOR = 1.5;

export type AlertLevel = 'danger' | 'warning' | 'info';

export type AlertFix =
  | { kind: 'setQty'; lineId: string; qty: number }
  | { kind: 'enableSection'; section: SectionId }
  | { kind: 'kitAdd'; add: KitAdd };

/**
 * Alert facts only. Wording lives in the i18n layer (formatAlert), so the
 * same alert can be shown in any language.
 */
export type AlertData =
  | { kind: 'critical-gates' }
  | { kind: 'rappel-no-rope'; rappelM: number; section: SectionId; off: boolean }
  | { kind: 'rappel-rope-unknown'; rappelM: number }
  | { kind: 'rappel-tag-line'; rappelM: number; ropeM: number }
  | { kind: 'hydration'; haveL: number; needL: number; party: PartySize; hours: number; hotC?: number }
  | { kind: 'anchor-lockers'; party: PartySize; have: number; need: number }
  | { kind: 'carriers' }
  | { kind: 'rack'; style: Exclude<BoltingStyle, 'bolted'> }
  | { kind: 'climber-kit'; climberId: ClimberId; missing: string[] }
  | { kind: 'retired-gear'; on: string }
  | { kind: 'daylight'; why: 'afterSunset' | 'beforeSunrise' | 'longerThanDay'; sunrise: number; sunset: number; end?: number };

export interface Alert {
  /** The kind, plus the climber for per-climber alerts. */
  id: string;
  level: AlertLevel;
  data: AlertData;
  /** Rows the alert is about (shown, highlighted and listed in the detail). */
  lineIds?: string[];
  fix?: AlertFix;
}

type Row = { line: ChecklistLine; type: EquipmentType };

const num = (v: string | undefined): number => {
  const n = parseFloat(v ?? '');
  return Number.isFinite(n) ? n : 0;
};

// ── Aggregates ───────────────────────────────────────────────────

export interface Totals {
  waterL: number;
  waterRequiredL: number;
  kcal: number;
  ropeLengthM: number;
  tagLineReady: boolean;
  tagLineRequired: boolean;
}

export function computeTotals(trip: TripPlan, rows: Row[], weather?: DayWeather): Totals {
  let waterL = 0;
  let kcal = 0;
  let ropeLengthM = 0;
  let tagLineReady = false;
  for (const { line, type } of rows) {
    if (line.qty <= 0 || line.borrowedFrom) continue;
    if (type.unit === 'liters') waterL += line.qty;
    if (type.unit === 'kcal') kcal += line.qty;
    if (type.role === 'rope') ropeLengthM = Math.max(ropeLengthM, num(line.attrs.lengthM));
    if (type.role === 'tagLine' && line.packed) tagLineReady = true;
  }
  const tagLineRequired = trip.maxRappelM > 0 && ropeLengthM > 0 && trip.maxRappelM > ropeLengthM / 2;
  return {
    waterL: round(waterL),
    waterRequiredL: round(LITERS_PER_PERSON_HOUR * trip.partySize * trip.durationHours * (weatherCalls(weather).hot ? HOT_WATER_FACTOR : 1)),
    kcal,
    ropeLengthM,
    tagLineReady,
    tagLineRequired,
  };
}

const round = (n: number) => Math.round(n * 100) / 100;

// ── Readiness ────────────────────────────────────────────────────

/** Does this row count toward readiness? (bringing it, and not optional-unless-required) */
export function counts(row: Row, totals: Totals): boolean {
  if (row.line.qty <= 0 || row.line.borrowedFrom) return false;
  if (row.type.conditional) return row.type.role === 'tagLine' && totals.tagLineRequired;
  return true;
}

export function isReady(line: ChecklistLine, type: EquipmentType): boolean {
  return line.packed && (!type.verify || line.verified);
}

export interface Readiness {
  overall: number;
  done: number;
  total: number;
  byClimber: Record<ClimberId, { pct: number; done: number; total: number }>;
}

/** A climber is responsible for their own rows plus shared rows they (or the split) carry. */
function responsible(line: ChecklistLine, cid: ClimberId): boolean {
  if (line.climberId) return line.climberId === cid;
  return line.carrier === cid || line.carrier === 'split';
}

export function computeReadiness(trip: TripPlan, rows: Row[], totals: Totals): Readiness {
  const counted = rows.filter((r) => counts(r, totals));
  const pct = (d: number, t: number) => (t === 0 ? 100 : Math.round((d / t) * 100));
  const done = counted.filter((r) => isReady(r.line, r.type)).length;
  const byClimber = {} as Readiness['byClimber'];
  for (const c of trip.climbers) {
    const mine = counted.filter((r) => responsible(r.line, c.id));
    const d = mine.filter((r) => isReady(r.line, r.type)).length;
    byClimber[c.id] = { pct: pct(d, mine.length), done: d, total: mine.length };
  }
  return { overall: pct(done, counted.length), done, total: counted.length, byClimber };
}

// ── Validation (non-blocking alerts) ─────────────────────────────

export function evaluate(trip: TripPlan, rows: Row[], totals: Totals, types?: Map<string, EquipmentType>, items: GearLockerItem[] = [], weather?: DayWeather): Alert[] {
  const alerts: Alert[] = [];
  const push = (level: AlertLevel, data: AlertData, extra: Partial<Alert> = {}) =>
    alerts.push({ id: data.kind, level, data, ...extra });
  const bringing = rows.filter((r) => r.line.qty > 0);

  // 1. Critical pre-climb gates
  const gates = bringing.filter((r) => r.type.critical && !r.line.verified);
  if (gates.length) push('danger', { kind: 'critical-gates' }, { lineIds: gates.map((r) => r.line.id) });

  // 2. Rappel vs. rope length
  if (trip.maxRappelM > 0) {
    const ropeSection = BUILTIN_BY_ID.get('rope')!.section;
    if (!bringing.some((r) => r.type.role === 'rope')) {
      const off = !trip.sections[ropeSection];
      push(
        'warning',
        { kind: 'rappel-no-rope', rappelM: trip.maxRappelM, section: ropeSection, off },
        { fix: off ? { kind: 'enableSection', section: ropeSection } : undefined },
      );
    } else if (totals.ropeLengthM === 0) {
      push(
        'warning',
        { kind: 'rappel-rope-unknown', rappelM: trip.maxRappelM },
        { lineIds: bringing.filter((r) => r.type.role === 'rope').map((r) => r.line.id) },
      );
    } else if (totals.tagLineRequired && !totals.tagLineReady) {
      const tag = rows.find((r) => r.type.role === 'tagLine');
      push(
        'danger',
        { kind: 'rappel-tag-line', rappelM: trip.maxRappelM, ropeM: totals.ropeLengthM },
        {
          lineIds: tag ? [tag.line.id] : undefined,
          fix: tag && tag.line.qty <= 0 ? { kind: 'setQty', lineId: tag.line.id, qty: 1 } : undefined,
        },
      );
    }
  }

  // 3. Hydration aggregation
  if (totals.waterL < totals.waterRequiredL) {
    push(
      'warning',
      {
        kind: 'hydration',
        haveL: totals.waterL,
        needL: totals.waterRequiredL,
        party: trip.partySize,
        hours: trip.durationHours,
        ...(weatherCalls(weather).hot ? { hotC: weather!.maxC } : {}),
      },
      { fix: types ? waterFix(trip, rows, types, totals.waterRequiredL - totals.waterL) : undefined },
    );
  }

  // 4. Party-size scaling: anchor-management lockers
  if (trip.sections.shared) {
    const lockers = bringing.filter((r) => r.type.role === 'anchorLocker');
    const have = lockers.reduce((s, r) => s + r.line.qty, 0);
    const need = recommendedAnchorLockers(trip.partySize);
    const first = rows.find((r) => r.type.role === 'anchorLocker');
    if (have < need && first) {
      push(
        'warning',
        { kind: 'anchor-lockers', party: trip.partySize, have, need },
        {
          lineIds: lockers.map((r) => r.line.id),
          fix: { kind: 'setQty', lineId: first.line.id, qty: first.line.qty + (need - have) },
        },
      );
    }
  }

  // 5. Shared load balance
  const unassigned = bringing.filter((r) => r.type.allocation === 'shared' && counts(r, totals) && !r.line.carrier);
  if (unassigned.length) push('warning', { kind: 'carriers' }, { lineIds: unassigned.map((r) => r.line.id) });

  // 6. Every climber's minimum personal kit
  if (types) {
    for (const c of activeClimbers(trip)) {
      const kit = climberKit(trip, types, c.id, weather);
      const missing = kit.filter((k) => k.add);
      if (!missing.length) continue;
      const add = mergeAdds(kit)!;
      alerts.push({
        id: `climber-kit:${c.id}`,
        level: 'warning',
        data: { kind: 'climber-kit', climberId: c.id, missing: missing.map((k) => k.need.id) },
        lineIds: missing.flatMap((k) => k.lineIds),
        fix: { kind: 'kitAdd', add },
      });
    }
  }

  // 7. Inventory gear past its retire-by date (or marked to retire) on the trip's day
  if (items.length) {
    const on = gearDay(trip.date);
    const byId = new Map(items.map((i) => [i.id, i]));
    const retired = bringing.filter((r) => {
      const item = r.line.itemId ? byId.get(r.line.itemId) : undefined;
      return !!item && itemFlags(item, on).includes('retire');
    });
    if (retired.length)
      push(retired.some((r) => r.type.critical) ? 'danger' : 'warning', { kind: 'retired-gear', on }, { lineIds: retired.map((r) => r.line.id) });
  }

  // Daylight: a day that runs into the dark puts a headlamp on everyone's minimal kit.
  const light = tripDaylight(trip);
  if (light?.dark) push('warning', { kind: 'daylight', why: light.dark, sunrise: light.sunrise, sunset: light.sunset, end: light.end });

  // 8. Rack hint for non-sport routes
  if (trip.bolting !== 'bolted') {
    const hasRack = rows.some((r) => !r.type.builtin && r.type.section === 'shared' && r.type.subDomain === 'climbing' && r.line.qty > 0);
    if (!hasRack) push('info', { kind: 'rack', style: trip.bolting });
  }

  return alerts;
}

/** Raises every climber's own water by an even share of what's short (in half liters). */
function waterFix(trip: TripPlan, rows: Row[], types: Map<string, EquipmentType>, shortL: number): AlertFix | undefined {
  const typeId = ['water', 'mp-water'].find((id) => types.has(id) && trip.sections[types.get(id)!.section]);
  const climbers = activeClimbers(trip);
  if (!typeId || !climbers.length || shortL <= 0) return undefined;
  const each = Math.ceil((shortL / climbers.length) * 2) / 2;
  const items = climbers.map((c) => {
    const row = rows.find((r) => r.line.typeId === typeId && r.line.climberId === c.id && !r.line.borrowedFrom);
    return { climberId: c.id as ClimberId, typeId, qty: round((row && row.line.qty > 0 ? row.line.qty : 0) + each), lineId: row?.line.id };
  });
  return { kind: 'kitAdd', add: { sections: [], items } };
}

/** Convenience: run the whole pipeline for a trip. */
/** `items` is the inventory (retired gear); `weather` the trip day's forecast (kit and water it calls for). */
export function analyze(trip: TripPlan, types: Map<string, EquipmentType>, items: GearLockerItem[] = [], weather?: DayWeather) {
  const rows = activeLines(trip, types);
  const totals = computeTotals(trip, rows, weather);
  return {
    rows,
    totals,
    readiness: computeReadiness(trip, rows, totals),
    alerts: evaluate(trip, rows, totals, types, items, weather),
    climbers: activeClimbers(trip),
  };
}
