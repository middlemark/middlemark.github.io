import { describe, expect, it } from 'vitest';
import type { TripPlan } from '../domain/types';
import { reducer, type State } from '../state/store';
import { createTrip, typeIndex } from './allocation';
import { climberKit } from './kit';
import { analyze } from './rules';

const lib = { items: [], customTypes: [], crags: [] };
const kitAlerts = (t: TripPlan) => analyze(t, typeIndex(t, lib)).alerts.filter((a) => a.data.kind === 'climber-kit');
const missingOf = (t: TripPlan, c: 'c1' | 'c2' | 'c3') => climberKit(t, typeIndex(t, lib), c).filter((k) => k.add).map((k) => k.need.id);
const state = (trip: TripPlan): State => ({ trips: [trip], activeTripId: trip.id, library: lib }) as unknown as State;
const tripOf = (s: State) => s.trips[0];

describe('minimum personal kit', () => {
  const fresh = createTrip(lib);

  it('is complete for every climber on a new trip', () => {
    expect(kitAlerts(fresh)).toEqual([]);
    expect(missingOf(fresh, 'c1')).toEqual([]);
  });

  it('flags a climber who is not bringing a helmet, and adds it back', () => {
    const trip = { ...fresh, lines: fresh.lines.map((l) => (l.typeId === 'helmet' && l.climberId === 'c2' ? { ...l, qty: 0 } : l)) };
    const [alert] = kitAlerts(trip);
    expect(alert).toMatchObject({ id: 'climber-kit:c2', data: { missing: ['helmet'] } });
    const fixed = tripOf(reducer(state(trip), { type: 'alert/fix', fix: alert.fix! }));
    expect(kitAlerts(fixed)).toEqual([]);
    expect(fixed.lines.filter((l) => l.typeId === 'helmet')).toHaveLength(fresh.lines.filter((l) => l.typeId === 'helmet').length);
  });

  it('adds a deleted row back into the same gear row, and needs two lockers', () => {
    const trip = { ...fresh, lines: fresh.lines.filter((l) => !(l.climberId === 'c1' && (l.typeId === 'harness' || l.typeId === 'sport-lockers' || l.typeId === 'locking-biners'))) };
    expect(missingOf(trip, 'c1')).toEqual(['harness', 'lockers']);
    const fixed = tripOf(reducer(state(trip), { type: 'alert/fix', fix: kitAlerts(trip)[0].fix! }));
    expect(missingOf(fixed, 'c1')).toEqual([]);
    const harness = fixed.lines.filter((l) => l.typeId === 'harness');
    expect(new Set(harness.map((l) => l.groupId)).size).toBe(1);
  });

  it('accepts a PAS instead of a sling, and a borrowed item', () => {
    const noTether = { ...fresh, lines: fresh.lines.filter((l) => !(l.climberId === 'c1' && ['cleaning-tether', 'slings'].includes(l.typeId))) };
    expect(missingOf(noTether, 'c1')).toEqual([]); // the multipitch PAS covers it
    const noShoes = { ...fresh, lines: fresh.lines.map((l) => (l.typeId === 'shoes' && l.climberId === 'c1' ? { ...l, qty: 0 } : l)) };
    const borrowed = tripOf(reducer(state(noShoes), { type: 'kit/borrowed', climberId: 'c1', need: 'shoes', borrowed: true }));
    expect(kitAlerts(borrowed)).toEqual([]);
    expect(climberKit(borrowed, typeIndex(borrowed, lib), 'c1').find((k) => k.need.id === 'shoes')).toMatchObject({ borrowed: true, have: 0 });
  });

  it('asks for a headlamp and friction hitch only on multi-pitch trips', () => {
    const sportOnly = { ...fresh, sections: { ...fresh.sections, multipitch: false } };
    const needs = climberKit(sportOnly, typeIndex(sportOnly, lib), 'c1').map((k) => k.need.id);
    expect(needs).not.toContain('headlamp');
    expect(needs).toContain('tether');
  });
});
