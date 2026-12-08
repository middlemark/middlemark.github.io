import { describe, expect, it } from 'vitest';
import { activeLines, createTrip, typeIndex } from './allocation';
import { balanceCarriers, computeLoads, kg, unitWeightG } from './weight';

const lib = { items: [], customTypes: [], crags: [] };

describe('load weights', () => {
  const trip = createTrip(lib);
  const types = typeIndex(trip, lib);
  const rows = activeLines(trip, types);

  it('weighs rows: inventory weight first, ropes by length and diameter, else typical', () => {
    const rope = rows.find((r) => r.type.role === 'rope')!;
    expect(unitWeightG({ ...rope.line, attrs: { lengthM: '70', diameterMm: '9.8' } }, rope.type)).toBe(Math.round(70 * 0.68 * 9.8 * 9.8));
    const helmet = rows.find((r) => r.type.id === 'helmet')!;
    expect(unitWeightG(helmet.line, helmet.type)).toBe(330);
    const item = { id: 'g1', typeId: 'helmet', name: 'Sirocco', notes: '', attrs: {}, owner: '', weightG: 170 };
    expect(unitWeightG({ ...helmet.line, itemId: 'g1' }, helmet.type, [item])).toBe(170);
  });

  it('adds personal gear, carried team gear and split shares; the rest is unassigned', () => {
    const loads = computeLoads(trip, rows);
    expect(loads.unassigned).toBeGreaterThan(0);
    const total = Object.values(loads.byClimber).reduce((a, b) => a + b, 0) + loads.unassigned;
    const assigned = trip.lines.map((l) => (l.climberId ? l : { ...l, carrier: 'split' as const }));
    const split = computeLoads({ ...trip, lines: assigned }, activeLines({ ...trip, lines: assigned }, types));
    expect(split.unassigned).toBe(0);
    expect(Math.round(Object.values(split.byClimber).reduce((a, b) => a + b, 0))).toBe(Math.round(total));
  });

  it('balances team gear so loads end up close', () => {
    const changes = balanceCarriers(trip, rows);
    const lines = trip.lines.map((l) => ({ ...l, carrier: changes.find((c) => c.lineId === l.id)?.carrier ?? l.carrier }));
    const after = computeLoads({ ...trip, lines }, activeLines({ ...trip, lines }, types));
    expect(after.unassigned).toBe(0);
    const [a, b] = Object.values(after.byClimber);
    const heaviestTeamItem = Math.max(...rows.filter((r) => !r.line.climberId).map((r) => unitWeightG(r.line, r.type) * r.line.qty));
    expect(Math.abs(a - b)).toBeLessThanOrEqual(heaviestTeamItem);
    expect(kg(7249)).toBe('7.2');
  });
});
