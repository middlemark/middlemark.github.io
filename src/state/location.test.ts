import { describe, expect, it } from 'vitest';
import { createTrip, typeIndex } from '../engine/allocation';
import { tripSummary } from '../export/summary';
import { buildTripWorkbook } from '../export/workbook';
import { en } from '../i18n/en';
import { activeTrip, reducer, type State } from './store';

const lib = { items: [], customTypes: [], crags: [] };
const parking = { lat: 31.8282, lng: 35.2871 };
const base = { lat: 31.834, lng: 35.30156 };

function start(): State {
  const trip = { ...createTrip(lib), crag: 'Ein Prat', maxRappelM: 30 };
  return { trips: [trip], activeTripId: trip.id, library: { items: [], customTypes: [], crags: [] } };
}

describe('trip location and saved crags', () => {
  it('saves a crag once per name and fills a later trip from it', () => {
    let s = reducer(start(), { type: 'trip/location', location: { parking, base, source: 'OpenBeta' } });
    s = reducer(s, { type: 'crag/save', crag: { name: 'Ein Prat', parking, base, maxRappelM: 30, notes: '', source: 'OpenBeta' } });
    s = reducer(s, { type: 'crag/save', crag: { name: 'ein prat ', parking, base, maxRappelM: 35, notes: 'shade after 14:00' } });
    expect(s.library.crags).toHaveLength(1);
    expect(s.library.crags[0]).toMatchObject({ maxRappelM: 35, notes: 'shade after 14:00' });

    s = reducer(s, { type: 'trip/new', m: en });
    expect(activeTrip(s)!.location).toBeUndefined();
    s = reducer(s, { type: 'trip/useCrag', crag: s.library.crags[0] });
    const t = activeTrip(s)!;
    expect(t.crag).toBe('ein prat');
    expect(t.location).toEqual({ parking, base, source: 'OpenBeta', cragId: s.library.crags[0].id });
    expect(t.maxRappelM).toBe(35);

    s = reducer(s, { type: 'crag/remove', id: s.library.crags[0].id });
    expect(s.library.crags).toHaveLength(0);
  });

  it('keeps saved crags when a custom type is removed', () => {
    let s = reducer(start(), { type: 'crag/save', crag: { name: 'X', base, notes: '' } });
    s = reducer(s, { type: 'type/remove', id: 'ct_missing' });
    expect(s.library.crags).toHaveLength(1);
  });

  it('puts coordinates, rescue DMS and navigation links in the exports', () => {
    const s = reducer(start(), { type: 'trip/location', location: { parking, base } });
    const trip = activeTrip(s)!;
    const types = typeIndex(trip, lib);
    const rows = buildTripWorkbook(trip, types, en).sheets[0].rows.map((r) => r.cells);
    expect(rows).toContainEqual([en.sheet.parking, '31.82820, 35.28710']);
    const nav = 'https://www.google.com/maps/dir/?api=1&destination=31.8282,35.2871';
    expect(rows).toContainEqual([en.sheet.navigate, { text: nav, href: nav }]);
    expect(rows).toContainEqual([en.sheet.baseDms, `31°50'02.4"N 35°18'05.6"E`]);
    const text = tripSummary(trip, types, en);
    expect(text).toContain(`Crag base: 31.83400, 35.30156 (31°50'02.4"N 35°18'05.6"E)`);
  });
});
