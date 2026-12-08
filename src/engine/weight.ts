import type { ChecklistLine, ClimberId, EquipmentType, GearLockerItem, TripPlan } from '../domain/types';

/**
 * Typical weights of the built-in gear, in grams per unit (per liter of water, per kcal of food).
 * Estimates for planning loads, not specifications: an inventory item's own weight replaces them.
 */
const TYPICAL_G: Record<string, number> = {
  helmet: 330, harness: 380, shoes: 500, chalk: 150, 'belay-device': 85, 'sport-lockers': 70, 'cleaning-tether': 60,
  quickdraws: 95, 'approach-shoes': 0 /* worn on the walk in */, water: 1000, snacks: 0.25, 'sun-layers': 300,
  'guide-device': 140, pas: 120, 'friction-hitch': 30, slings: 50, 'locking-biners': 70, wiregates: 40, 'belay-gloves': 80,
  ascender: 150, 'nut-tool': 60, daypack: 600, headlamp: 90, knife: 50, whistle: 10, 'mp-water': 1000, 'mp-snacks': 0.25, shell: 300,
  cordalette: 200, 'masterpoint-lockers': 75, quicklinks: 40, 'rope-bag': 600, 'stick-clip': 500, 'first-aid': 250, topo: 50,
  'reserve-water': 1000, 'team-snacks': 0.25, stove: 450, coffee: 150, 'day-headlamp': 90, 'rain-jacket': 300, 'warm-layer': 350,
};
const ROPE_DEFAULT = { lengthM: 60, diameterMm: 9.5 };
const TAG_LINE_G_PER_M = 25;

/** Grams of one unit of a row: its inventory item's weight, a rope's from length and diameter, else typical. */
export function unitWeightG(line: ChecklistLine, type: EquipmentType, items: GearLockerItem[] = []): number {
  const item = line.itemId ? items.find((i) => i.id === line.itemId) : undefined;
  if (item?.weightG) return item.weightG;
  const n = (v: string | undefined, d: number) => (parseFloat(v ?? '') > 0 ? parseFloat(v!) : d);
  if (type.role === 'rope') {
    // About 0.68 × diameter² grams per meter (9.5 mm ≈ 61 g/m).
    const d = n(line.attrs.diameterMm, ROPE_DEFAULT.diameterMm);
    return Math.round(n(line.attrs.lengthM, ROPE_DEFAULT.lengthM) * 0.68 * d * d);
  }
  if (type.role === 'tagLine') return n(line.attrs.lengthM, 60) * TAG_LINE_G_PER_M;
  return TYPICAL_G[type.id] ?? 0;
}

export const lineWeightG = (line: ChecklistLine, type: EquipmentType, items?: GearLockerItem[]) =>
  line.qty > 0 && !line.borrowedFrom ? unitWeightG(line, type, items) * line.qty : 0;

export interface Loads {
  /** Grams each climber carries: their own gear, team gear they carry, and their share of split gear. */
  byClimber: Record<string, number>;
  /** Team gear nobody carries yet. */
  unassigned: number;
}

type Row = { line: ChecklistLine; type: EquipmentType };

export function computeLoads(trip: TripPlan, rows: Row[], items?: GearLockerItem[]): Loads {
  const climbers = trip.climbers.slice(0, trip.partySize).map((c) => c.id);
  const byClimber: Record<string, number> = Object.fromEntries(climbers.map((c) => [c, 0]));
  let unassigned = 0;
  for (const { line, type } of rows) {
    const g = lineWeightG(line, type, items);
    if (!g) continue;
    if (line.climberId) {
      if (line.climberId in byClimber) byClimber[line.climberId] += g;
    } else if (line.carrier === 'split') climbers.forEach((c) => (byClimber[c] += g / climbers.length));
    else if (line.carrier && line.carrier in byClimber) byClimber[line.carrier] += g;
    else unassigned += g;
  }
  return { byClimber, unassigned };
}

/**
 * A fairer split of the team gear one person carries (split gear stays split): heaviest first,
 * each to whoever carries least so far. Returns the carriers that change.
 */
export function balanceCarriers(trip: TripPlan, rows: Row[], items?: GearLockerItem[]): { lineId: string; carrier: ClimberId }[] {
  const climbers = trip.climbers.slice(0, trip.partySize).map((c) => c.id);
  const load: Record<string, number> = Object.fromEntries(climbers.map((c) => [c, 0]));
  const team: { row: Row; g: number }[] = [];
  for (const row of rows) {
    const g = lineWeightG(row.line, row.type, items);
    if (!g) continue;
    if (row.line.climberId) {
      if (row.line.climberId in load) load[row.line.climberId] += g;
    } else if (row.line.carrier === 'split') climbers.forEach((c) => (load[c] += g / climbers.length));
    else team.push({ row, g });
  }
  team.sort((a, b) => b.g - a.g);
  const changes: { lineId: string; carrier: ClimberId }[] = [];
  for (const { row, g } of team) {
    const lightest = climbers.reduce((a, b) => (load[b] < load[a] ? b : a));
    load[lightest] += g;
    if (row.line.carrier !== lightest) changes.push({ lineId: row.line.id, carrier: lightest });
  }
  return changes;
}

/** "7.2" kilograms, one decimal. */
export const kg = (g: number) => (Math.round(g / 100) / 10).toFixed(1);
