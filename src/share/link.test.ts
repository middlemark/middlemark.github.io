import { describe, expect, it } from 'vitest';
import type { EquipmentType, Library, TripPlan } from '../domain/types';
import { MESSAGES } from '../i18n';
import { reducer, type State } from '../state/store';
import { comparable, diffTrip, OtherVersionError } from './diff';
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { createTrip, setPartySize } from '../engine/allocation';
import { tripToFile } from '../persistence/storage';
import { tripForSharing, tripFromHash, tripLink } from './link';

const custom = { id: 'ct_bolt', name: 'Bolt kit', unit: 'count', section: 'shared', perClimber: false } as unknown as EquipmentType;
const lib: Library = { items: [], customTypes: [custom], crags: [] };

describe('trip links', () => {
  const trip = {
    ...createTrip(lib),
    name: 'עין פרת בשבת',
    crag: 'עין פרת',
    location: { base: { lat: 31.834, lng: 35.30156 }, parking: { lat: 31.8282, lng: 35.2871 } },
  };
  trip.lines = [...trip.lines, { ...trip.lines[0], id: 'l_bolt', typeId: custom.id, name: 'Bolt kit' }];

  it('round-trips a trip through the hash, with its custom gear types', () => {
    const url = tripLink(trip, lib, 'he', 'https://middlemark.github.io/');
    expect(url.startsWith('https://middlemark.github.io/#trip=')).toBe(true);
    expect(url.split('#trip=')[1]).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = tripFromHash(new URL(url).hash)!;
    expect(back.name).toBe(trip.name);
    expect(back.location).toEqual(trip.location);
    expect(back.lines).toHaveLength(trip.lines.length);
    expect(back.customTypes.map((t) => t.id)).toContain(custom.id);
  });

  it('stays under Telegram’s limit for a full three-person trip', () => {
    const three = setPartySize(createTrip(lib), 3);
    expect(tripLink(three, lib, 'he', 'https://middlemark.github.io/').length).toBeLessThan(2500);
  });

  it('keeps every row’s values and grouping, and the trip’s id', () => {
    const edited = { ...trip, lines: trip.lines.map((l, i) => (i === 3 ? { ...l, qty: 4, notes: 'Orange', packed: true, attrs: { length: '60' } } : l)) };
    const back = tripFromHash(new URL(tripLink(edited, lib, 'he', 'https://x/')).hash)!;
    const strip = (t: typeof trip) => t.lines.map(({ id: _id, groupId: _g, ...rest }) => rest);
    expect(strip(back)).toEqual(strip(edited));
    const groupsOf = (t: typeof trip) => t.lines.map((l) => t.lines.findIndex((x) => x.groupId === l.groupId));
    expect(groupsOf(back)).toEqual(groupsOf(edited));
    expect(back.id).toBe(edited.id);
    expect(back.updatedAt).toBe(edited.updatedAt);
    expect(back.lines[0].id).not.toBe(edited.lines[0].id);
  });

  it('still opens links made with the full trip file', () => {
    const b64 = btoa(String.fromCharCode(...deflateSync(strToU8(tripToFile(trip))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(tripFromHash(`#trip=${b64}`)!.name).toBe(trip.name);
  });

  it('ignores other hashes and rejects damaged links', () => {
    expect(tripFromHash('')).toBeNull();
    expect(tripFromHash('#section-2')).toBeNull();
    const url = tripLink(trip, lib, 'https://x/');
    expect(() => tripFromHash(new URL(url).hash.slice(0, 60))).toThrow();
  });
});
