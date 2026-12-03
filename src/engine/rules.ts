import { BUILTIN_BY_ID } from '../domain/catalog';
import { SECTION_META, type ChecklistLine, type ClimberId, type EquipmentType, type SectionId, type TripPlan } from '../domain/types';
import { activeClimbers, activeLines, recommendedAnchorLockers } from './allocation';

export const LITERS_PER_PERSON_HOUR = 0.5;

export type AlertLevel = 'danger' | 'warning' | 'info';

export type AlertFix =
  | { kind: 'setQty'; lineId: string; qty: number }
  | { kind: 'enableSection'; section: SectionId };

export interface Alert {
  id: string;
  level: AlertLevel;
  title: string;
  detail: string;
  lineIds?: string[];
  fix?: { label: string; action: AlertFix };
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

export function computeTotals(trip: TripPlan, rows: Row[]): Totals {
  let waterL = 0;
  let kcal = 0;
  let ropeLengthM = 0;
  let tagLineReady = false;
  for (const { line, type } of rows) {
    if (line.qty <= 0) continue;
    if (type.unit === 'liters') waterL += line.qty;
    if (type.unit === 'kcal') kcal += line.qty;
    if (type.role === 'rope') ropeLengthM = Math.max(ropeLengthM, num(line.attrs.lengthM));
    if (type.role === 'tagLine' && line.packed) tagLineReady = true;
  }
  const tagLineRequired = trip.maxRappelM > 0 && ropeLengthM > 0 && trip.maxRappelM > ropeLengthM / 2;
  return {
    waterL: round(waterL),
    waterRequiredL: round(LITERS_PER_PERSON_HOUR * trip.partySize * trip.durationHours),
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
  if (row.line.qty <= 0) return false;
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

export function evaluate(trip: TripPlan, rows: Row[], totals: Totals): Alert[] {
  const alerts: Alert[] = [];
  const climberName = new Map(trip.climbers.map((c) => [c.id, c.name]));
  const label = (r: Row) =>
    `${r.line.name || r.type.label}${r.line.climberId ? ` (${climberName.get(r.line.climberId)})` : ''}`;
  const bringing = rows.filter((r) => r.line.qty > 0);

  // 1. Critical pre-climb gates
  const gates = bringing.filter((r) => r.type.critical && !r.line.verified);
  if (gates.length) {
    alerts.push({
      id: 'critical-gates',
      level: 'danger',
      title: `${gates.length} safety-critical check${gates.length > 1 ? 's' : ''} not verified`,
      detail: gates.map((r) => `${label(r)}: ${r.type.verify}`).join(' · '),
      lineIds: gates.map((r) => r.line.id),
    });
  }

  // 2. Rappel vs. rope length
  if (trip.maxRappelM > 0) {
    const ropeSection = BUILTIN_BY_ID.get('rope')!.section;
    if (!bringing.some((r) => r.type.role === 'rope')) {
      const off = !trip.sections[ropeSection];
      alerts.push({
        id: 'rappel-no-rope',
        level: 'warning',
        title: 'Rappel planned but no rope in the plan',
        detail: off
          ? `A ${trip.maxRappelM} m rappel needs a rope, but the ${SECTION_META[ropeSection].title} section (where the rope lives) is turned off.`
          : `A ${trip.maxRappelM} m rappel needs a rope. Add one to the plan.`,
        fix: off ? { label: 'Enable section', action: { kind: 'enableSection', section: ropeSection } } : undefined,
      });
    } else if (totals.ropeLengthM === 0) {
      alerts.push({
        id: 'rappel-rope-unknown',
        level: 'warning',
        title: 'Rope length missing',
        detail: `Enter the dynamic rope length to check the ${trip.maxRappelM} m rappel.`,
        lineIds: bringing.filter((r) => r.type.role === 'rope').map((r) => r.line.id),
      });
    } else if (totals.tagLineRequired && !totals.tagLineReady) {
      const tag = rows.find((r) => r.type.role === 'tagLine');
      alerts.push({
        id: 'rappel-tag-line',
        level: 'danger',
        title: 'Rappel exceeds half the rope',
        detail: `Max rappel ${trip.maxRappelM} m > ${totals.ropeLengthM / 2} m (half of ${totals.ropeLengthM} m rope) and no tag line is marked ready.`,
        lineIds: tag ? [tag.line.id] : undefined,
        fix: tag && tag.line.qty <= 0 ? { label: 'Add tag line', action: { kind: 'setQty', lineId: tag.line.id, qty: 1 } } : undefined,
      });
    }
  }

  // 3. Hydration aggregation
  if (totals.waterL < totals.waterRequiredL) {
    alerts.push({
      id: 'hydration',
      level: 'warning',
      title: `Water short by ${round(totals.waterRequiredL - totals.waterL)} L`,
      detail: `${totals.waterL} L planned across all sections vs. ${totals.waterRequiredL} L needed (${LITERS_PER_PERSON_HOUR} L × ${trip.partySize} climbers × ${trip.durationHours} h).`,
    });
  }

  // 4. Party-size scaling: anchor-management lockers
  if (trip.sections.shared) {
    const lockers = bringing.filter((r) => r.type.role === 'anchorLocker');
    const have = lockers.reduce((s, r) => s + r.line.qty, 0);
    const need = recommendedAnchorLockers(trip.partySize);
    const first = rows.find((r) => r.type.role === 'anchorLocker');
    if (have < need && first) {
      alerts.push({
        id: 'anchor-lockers',
        level: 'warning',
        title: `Party of ${trip.partySize}: ${need - have} more anchor locker${need - have > 1 ? 's' : ''} recommended`,
        detail: `${have} HMS masterpoint locker${have === 1 ? '' : 's'} planned; ${need} recommended so every climber can clip the masterpoint.`,
        lineIds: lockers.map((r) => r.line.id),
        fix: { label: `Set to ${need}`, action: { kind: 'setQty', lineId: first.line.id, qty: first.line.qty + (need - have) } },
      });
    }
  }

  // 5. Shared load balance
  const unassigned = bringing.filter((r) => r.type.allocation === 'shared' && counts(r, totals) && !r.line.carrier);
  if (unassigned.length) {
    alerts.push({
      id: 'carriers',
      level: 'warning',
      title: `${unassigned.length} shared item${unassigned.length > 1 ? 's have' : ' has'} no carrier`,
      detail: unassigned.map(label).join(', '),
      lineIds: unassigned.map((r) => r.line.id),
    });
  }

  // 6. Rack hint for non-sport routes
  if (trip.bolting !== 'bolted') {
    const hasRack = rows.some((r) => !r.type.builtin && r.type.section === 'shared' && r.type.subDomain === 'climbing' && r.line.qty > 0);
    if (!hasRack) {
      alerts.push({
        id: 'rack',
        level: 'info',
        title: `${trip.bolting === 'trad' ? 'Trad' : 'Mixed'} route: no protection rack listed`,
        detail: 'The default catalog has no cams or nuts. Use "+ Add item or type" in Shared → Climbing to add your rack.',
      });
    }
  }

  return alerts;
}

/** Convenience: run the whole pipeline for a trip. */
export function analyze(trip: TripPlan, types: Map<string, EquipmentType>) {
  const rows = activeLines(trip, types);
  const totals = computeTotals(trip, rows);
  return {
    rows,
    totals,
    readiness: computeReadiness(trip, rows, totals),
    alerts: evaluate(trip, rows, totals),
    climbers: activeClimbers(trip),
  };
}
