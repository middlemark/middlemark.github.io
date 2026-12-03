import { describe, expect, it } from 'vitest';
import type { Library, TripPlan } from '../domain/types';
import { reducer, type State } from '../state/store';
import { createTrip, migrateTrip, setPartySize, typeIndex } from './allocation';
import { analyze } from './rules';

const lib: Library = { items: [], customTypes: [], crags: [] };
const run = (trip: TripPlan) => analyze(trip, typeIndex(trip, lib));
const line = (trip: TripPlan, typeId: string) => trip.lines.find((l) => l.typeId === typeId)!;
const patchLine = (trip: TripPlan, typeId: string, patch: object): TripPlan => {
  const id = line(trip, typeId).id;
  return { ...trip, lines: trip.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) };
};
const alertIds = (trip: TripPlan) => run(trip).alerts.map((a) => a.id);

describe('allocation', () => {
  it('seeds per-person rows for every climber slot and one row per shared variant', () => {
    const t = createTrip(lib);
    const helmets = t.lines.filter((l) => l.typeId === 'helmet');
    expect(helmets.map((l) => l.climberId)).toEqual(['c1', 'c2', 'c3']);
    const draws = t.lines.filter((l) => l.typeId === 'quickdraws');
    expect(draws.map((l) => l.name)).toEqual(['12cm sport draws', 'Extendable alpine draws']);
    // sport climbing is self-contained: rope, draws, belay device and lockers live there
    const types = typeIndex(t, lib);
    for (const id of ['rope', 'quickdraws', 'belay-device', 'sport-lockers']) expect(types.get(id)?.section).toBe('sport');
    expect(draws.every((l) => l.climberId === null)).toBe(true);
  });

  it('only counts active climbers for the current party size', () => {
    const t = createTrip(lib);
    expect(run(t).rows.some((r) => r.line.climberId === 'c3')).toBe(false);
    const t3 = setPartySize(t, 3);
    expect(run(t3).rows.some((r) => r.line.climberId === 'c3')).toBe(true);
  });

  it('restores missing climber-3 rows from climber 1 when scaling up', () => {
    const t = createTrip(lib);
    const stripped = { ...t, lines: t.lines.filter((l) => l.climberId !== 'c3') };
    const t3 = setPartySize(stripped, 3);
    const c1 = t3.lines.filter((l) => l.climberId === 'c1').length;
    expect(t3.lines.filter((l) => l.climberId === 'c3').length).toBe(c1);
  });

  it('releases shared items carried by climber 3 when scaling down', () => {
    let t = setPartySize(createTrip(lib), 3);
    t = patchLine(t, 'rope', { carrier: 'c3' });
    expect(line(setPartySize(t, 2), 'rope').carrier).toBeNull();
  });

  it('migrates older trips by seeding built-in types added since', () => {
    const t = createTrip(lib);
    const old = { ...t, catalogVersion: undefined, lines: t.lines.filter((l) => l.typeId !== 'belay-device') };
    const migrated = migrateTrip(old);
    expect(migrated.lines.filter((l) => l.typeId === 'belay-device')).toHaveLength(3);
    expect(migrateTrip(migrated)).toBe(migrated);
  });

  it('groups replicated per-person rows and back-fills groups for old trips', () => {
    const t = createTrip(lib);
    const helmets = t.lines.filter((l) => l.typeId === 'helmet');
    expect(new Set(helmets.map((l) => l.groupId)).size).toBe(1);
    const legacy = { ...t, lines: t.lines.map((l) => ({ ...l, groupId: undefined as unknown as string })) };
    const fixed = migrateTrip(legacy);
    const slings = fixed.lines.filter((l) => l.typeId === 'slings');
    // two variants (60cm, 120cm) × 3 climbers → two groups of three
    const groups = new Map<string, number>();
    for (const l of slings) groups.set(l.groupId, (groups.get(l.groupId) ?? 0) + 1);
    expect([...groups.values()]).toEqual([3, 3]);
  });
});

describe('rules', () => {
  it('flags a planned rappel when the rope section is off', () => {
    const t = { ...createTrip(lib), maxRappelM: 25, sections: { sport: false, multipitch: true, shared: true } };
    const a = run(t).alerts.find((x) => x.id === 'rappel-no-rope')!;
    expect(a.fix).toEqual({ kind: 'enableSection', section: 'sport' });
  });

  it('flags a rappel longer than half the rope without a ready tag line', () => {
    let t = { ...createTrip(lib), maxRappelM: 35 }; // 60 m rope by default
    expect(alertIds(t)).toContain('rappel-tag-line');
    expect(run(t).totals.tagLineRequired).toBe(true);
    t = patchLine(t, 'tag-line', { packed: true });
    expect(alertIds(t)).not.toContain('rappel-tag-line');
  });

  it('does not flag a rappel within half the rope', () => {
    const t = { ...createTrip(lib), maxRappelM: 30 };
    expect(alertIds(t)).not.toContain('rappel-tag-line');
  });

  it('asks for rope length when a rappel is planned and length is blank', () => {
    const t = patchLine({ ...createTrip(lib), maxRappelM: 25 }, 'rope', { attrs: { lengthM: '' } });
    expect(alertIds(t)).toContain('rappel-rope-unknown');
  });

  it('aggregates water across all sections against 0.5 L/person/hour', () => {
    const t = { ...createTrip(lib), durationHours: 6 }; // need 0.5*2*6 = 6 L
    // default: sport 1.5 + mp 1 per person (×2) + 1 shared = 6 L
    expect(run(t).totals.waterL).toBe(6);
    expect(alertIds(t)).not.toContain('hydration');
    expect(alertIds({ ...t, durationHours: 8 })).toContain('hydration');
    // disabling a section removes its water from the total
    expect(run({ ...t, sections: { ...t.sections, multipitch: false } }).totals.waterL).toBe(4);
  });

  it('recommends extra anchor lockers for a party of three', () => {
    const t2 = createTrip(lib);
    expect(alertIds(t2)).not.toContain('anchor-lockers');
    const t3 = setPartySize(t2, 3);
    const alert = run(t3).alerts.find((a) => a.id === 'anchor-lockers')!;
    expect(alert).toBeDefined();
    expect(alert.fix).toMatchObject({ kind: 'setQty', qty: 5 });
  });

  it('gates unverified safety-critical items and clears when verified', () => {
    let t = createTrip(lib);
    const gate = run(t).alerts.find((a) => a.id === 'critical-gates')!;
    // rope + friction hitch ×2 + headlamp ×2
    expect(gate.lineIds).toHaveLength(5);
    t = { ...t, lines: t.lines.map((l) => ({ ...l, verified: true })) };
    expect(alertIds(t)).not.toContain('critical-gates');
  });

  it('computes readiness per climber including carried shared gear', () => {
    let t = createTrip(lib);
    t = { ...t, lines: t.lines.map((l) => (l.climberId === 'c1' ? { ...l, packed: true, verified: true } : l)) };
    const r = run(t).readiness;
    expect(r.byClimber.c1.pct).toBe(100);
    expect(r.byClimber.c2.pct).toBe(0);
    t = patchLine(t, 'rope', { carrier: 'c1' });
    expect(run(t).readiness.byClimber.c1.pct).toBeLessThan(100);
  });

  it('warns about shared items without a carrier, ignoring optional gear', () => {
    const t = createTrip(lib);
    const alert = run(t).alerts.find((a) => a.id === 'carriers')!;
    const ids = new Set(alert.lineIds);
    expect(ids.has(line(t, 'rope').id)).toBe(true);
    expect(ids.has(line(t, 'stick-clip').id)).toBe(false);
  });
});

describe('store', () => {
  const base = (): State => {
    const trip = createTrip(lib);
    return { trips: [trip], activeTripId: trip.id, library: { items: [], customTypes: [], crags: [] } };
  };

  it('creates a custom per-person type, replicates rows, and saves it to the library', () => {
    const s = reducer(base(), {
      type: 'type/create',
      save: true,
      name: 'Kneepad Pro',
      qty: 1,
      equipmentType: {
        id: 'ct_knee', label: 'Knee Pad', section: 'sport', subDomain: 'climbing',
        allocation: 'perPerson', unit: 'count', defaultQty: 1, builtin: false, includeByDefault: true,
      },
    });
    expect(s.trips[0].lines.filter((l) => l.typeId === 'ct_knee')).toHaveLength(3);
    expect(s.library.customTypes.map((t) => t.id)).toEqual(['ct_knee']);
    // included by default in the next trip
    const next = reducer(s, { type: 'trip/new' });
    expect(next.trips[1].lines.some((l) => l.typeId === 'ct_knee')).toBe(true);
  });

  it('upserts gear locker items by type + name', () => {
    let s = base();
    const item = { typeId: 'rope', name: 'Beal Joker 9.1', notes: 'dry', attrs: { lengthM: '70' }, owner: 'Ana' };
    s = reducer(s, { type: 'locker/save', item });
    s = reducer(s, { type: 'locker/save', item: { ...item, name: 'beal joker 9.1', notes: 'golden dry' } });
    expect(s.library.items).toHaveLength(1);
    expect(s.library.items[0].notes).toBe('golden dry');
  });
});

describe('duplicate items', () => {
  it('copies a group as a separate row with fresh ids and cleared checks', () => {
    const trip = createTrip(lib);
    const ropeId = trip.lines.find((l) => l.typeId === 'rope')!.id;
    let s: State = { trips: [trip], activeTripId: trip.id, library: lib };
    s = reducer(s, { type: 'line/update', id: ropeId, patch: { name: 'Joker 9.1', packed: true, verified: true, carrier: 'c1', attrs: { lengthM: '70' } } });
    const group = s.trips[0].lines.find((l) => l.id === ropeId)!.groupId;
    s = reducer(s, { type: 'group/duplicate', groupId: group, newGroupId: 'g_copy' });
    const ropes = s.trips[0].lines.filter((l) => l.typeId === 'rope');
    expect(ropes).toHaveLength(2);
    expect(ropes[1]).toMatchObject({ groupId: 'g_copy', name: 'Joker 9.1', packed: false, verified: false, carrier: null, attrs: { lengthM: '70' } });
    expect(ropes[1].id).not.toBe(ropeId);
    // per-person groups duplicate for every climber slot
    const helmetGroup = s.trips[0].lines.find((l) => l.typeId === 'helmet')!.groupId;
    s = reducer(s, { type: 'group/duplicate', groupId: helmetGroup, newGroupId: 'g_h2' });
    expect(s.trips[0].lines.filter((l) => l.groupId === 'g_h2')).toHaveLength(3);
  });
});
