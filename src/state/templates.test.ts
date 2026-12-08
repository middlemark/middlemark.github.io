import { describe, expect, it } from 'vitest';
import { createTrip } from '../engine/allocation';
import { reducer, type State } from './store';

describe('trip templates', () => {
  const lib = { items: [], customTypes: [], crags: [], templates: [] };
  const base = createTrip(lib);
  const trip = { ...base, name: 'Desert day', crag: 'Ein Fara', lines: base.lines.map((l, i) => (i === 0 ? { ...l, packed: true, verified: true, qty: 3 } : l)) };
  const state: State = { trips: [trip], activeTripId: trip.id, library: lib } as State;

  it('saves the trip without packing, checks or date, and replaces one of the same name', () => {
    const saved = reducer(state, { type: 'template/save', name: 'Desert day' });
    const [t] = saved.library.templates!;
    expect(t.trip.date).toBe('');
    expect(t.trip.lines[0]).toMatchObject({ packed: false, verified: false, qty: 3 });
    const again = reducer(saved, { type: 'template/save', name: 'Desert day' });
    expect(again.library.templates).toHaveLength(1);
  });

  it('starts a new trip from it, dated today, with new ids', () => {
    const saved = reducer(state, { type: 'template/save', name: 'Desert day' });
    const id = saved.library.templates![0].id;
    const next = reducer(saved, { type: 'trip/fromTemplate', id });
    const made = next.trips[1];
    expect(next.activeTripId).toBe(made.id);
    expect(made.id).not.toBe(trip.id);
    expect(made.date).toBe(new Date().toISOString().slice(0, 10));
    expect(made.crag).toBe('Ein Fara');
    expect(made.lines[0].qty).toBe(3);
    expect(made.lines[0].id).not.toBe(trip.lines[0].id);
    expect(reducer(next, { type: 'template/remove', id }).library.templates).toEqual([]);
  });
});
