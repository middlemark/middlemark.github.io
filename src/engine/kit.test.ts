import { describe, expect, it } from 'vitest';
import type { TripPlan } from '../domain/types';
import { reducer, type State } from '../state/store';
import { createTrip, migrateTrip, typeIndex } from './allocation';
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

  it('accepts a PAS instead of a sling', () => {
    const noTether = { ...fresh, lines: fresh.lines.filter((l) => !(l.climberId === 'c1' && ['cleaning-tether', 'slings'].includes(l.typeId))) };
    expect(missingOf(noTether, 'c1')).toEqual([]); // the multipitch PAS covers it
  });

  const borrowHelmet = (t: TripPlan, lenderQty: number) => ({
    ...t,
    lines: t.lines.map((l) =>
      l.typeId === 'helmet' && l.climberId === 'c2' ? { ...l, borrowedFrom: 'c1' as const } : l.typeId === 'helmet' && l.climberId === 'c1' ? { ...l, qty: lenderQty } : l,
    ),
  });
  const helmetOf = (t: TripPlan, c: 'c1' | 'c2') => climberKit(t, typeIndex(t, lib), c).find((k) => k.need.id === 'helmet')!;

  it('covers an item borrowed from a teammate who lists one for each of them', () => {
    const trip = borrowHelmet(fresh, 2);
    expect(helmetOf(trip, 'c2')).toMatchObject({ borrowedFrom: 'c1', lenderHas: 2, lenderNeeds: 2, have: 0 });
    expect(helmetOf(trip, 'c2').lenderLacks).toBeFalsy();
    expect(kitAlerts(trip)).toEqual([]);
    // The borrowed row isn't packed or counted by the borrower.
    const c2 = analyze(trip, typeIndex(trip, lib)).readiness.byClimber.c2;
    expect(c2.total).toBe(analyze(fresh, typeIndex(fresh, lib)).readiness.byClimber.c2.total - 1);
  });

  it('asks the lender to list one more when they list only their own, keeping the borrow', () => {
    const trip = borrowHelmet(fresh, 1);
    expect(helmetOf(trip, 'c2')).toMatchObject({ lenderLacks: true, lenderHas: 1, lenderNeeds: 2 });
    const alert = kitAlerts(trip).find((a) => a.id === 'climber-kit:c2')!;
    expect(alert.fix).toMatchObject({ kind: 'kitAdd', add: { items: [{ climberId: 'c1', typeId: 'helmet', qty: 2 }] } });
    const fixed = tripOf(reducer(state(trip), { type: 'alert/fix', fix: alert.fix! }));
    expect(fixed.lines.find((l) => l.typeId === 'helmet' && l.climberId === 'c1')!.qty).toBe(2);
    expect(fixed.lines.find((l) => l.typeId === 'helmet' && l.climberId === 'c2')!.borrowedFrom).toBe('c1');
    expect(kitAlerts(fixed)).toEqual([]);
  });

  it('flags both climbers when the lender brings none', () => {
    const trip = borrowHelmet(fresh, 0);
    expect(helmetOf(trip, 'c2')).toMatchObject({ lenderLacks: true, lenderHas: 0, lenderNeeds: 2 });
    expect(kitAlerts(trip).map((a) => a.id).sort()).toEqual(['climber-kit:c1', 'climber-kit:c2']);
  });

  it('makes a borrower bring their own when the lender is not on the trip', () => {
    const trip = { ...fresh, lines: fresh.lines.map((l) => (l.typeId === 'helmet' && l.climberId === 'c2' ? { ...l, borrowedFrom: 'c3' as const } : l)) };
    const alert = kitAlerts(trip).find((a) => a.id === 'climber-kit:c2')!;
    const fixed = tripOf(reducer(state(trip), { type: 'alert/fix', fix: alert.fix! }));
    expect(fixed.lines.find((l) => l.typeId === 'helmet' && l.climberId === 'c2')).toMatchObject({ qty: 1, borrowedFrom: undefined });
  });

  it('drops old borrowed-from-outside marks', () => {
    const old = { ...fresh, lines: fresh.lines.filter((l) => !(l.typeId === 'shoes' && l.climberId === 'c2')), kitBorrowed: { c2: ['shoes'] } };
    const moved = migrateTrip(old);
    expect(moved.kitBorrowed).toBeUndefined();
    expect(kitAlerts(moved).map((a) => a.id)).toEqual(['climber-kit:c2']);
  });

  it('asks for a headlamp and friction hitch only on multi-pitch trips', () => {
    const sportOnly = { ...fresh, sections: { ...fresh.sections, multipitch: false } };
    const needs = climberKit(sportOnly, typeIndex(sportOnly, lib), 'c1').map((k) => k.need.id);
    expect(needs).not.toContain('headlamp');
    expect(needs).toContain('tether');
  });
});
