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

  it('carries rows borrowed from a teammate', () => {
    const fresh = createTrip({ items: [], customTypes: [], crags: [] }, undefined, MESSAGES.he);
    const at = fresh.lines.findIndex((l) => l.climberId === 'c2');
    const borrowed = { ...fresh, lines: fresh.lines.map((l, i) => (i === at ? { ...l, borrowedFrom: 'c1' as const } : l)) };
    const back = tripFromHash(new URL(tripLink(borrowed, lib, 'he', 'https://middlemark.github.io/')).hash)!;
    expect(back.lines[at].borrowedFrom).toBe('c1');
    expect(back.lines.filter((l) => l.borrowedFrom)).toHaveLength(1);
    expect(diffTrip(borrowed, 'he').f).toBe(diffTrip(fresh, 'he').f);
  });

  it('carries the trip’s links', () => {
    const links = [{ label: 'Topo', url: 'https://example.com/topo' }, { url: 'https://example.com/weather' }];
    for (const t of [{ ...trip, links }, { ...createTrip({ items: [], customTypes: [], crags: [] }, undefined, MESSAGES.he), links }]) {
      expect(tripFromHash(new URL(tripLink(t, lib, 'he', 'https://middlemark.github.io/')).hash)!.links).toEqual(links);
    }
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
    const url = tripLink(trip, lib, 'he', 'https://x/');
    expect(() => tripFromHash(new URL(url).hash.slice(0, 60))).toThrow();
  });
});

describe('changes-only trip links', () => {
  const payload = (url: string) => {
    const b = atob(url.split('#trip=')[1].replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(strFromU8(inflateSync(Uint8Array.from(b, (c) => c.charCodeAt(0)))));
  };
  const fresh = (locale: 'he' | 'en') => createTrip(lib, undefined, MESSAGES[locale]);

  for (const locale of ['he', 'en'] as const) {
    it(`sends only the changes from a fresh ${locale} trip`, () => {
      const t = fresh(locale);
      const edited: TripPlan = {
        ...t,
        name: 'Ein Prat Saturday',
        crag: 'עין פרת',
        location: { base: { lat: 31.834, lng: 35.30156 }, parking: { lat: 31.8282, lng: 35.2871 } },
        lines: [
          ...t.lines.map((l, i) => (i === 2 ? { ...l, qty: 4, notes: '70 m' } : i === 7 ? { ...l, packed: true } : l)).filter((_, i) => i !== 10),
          { ...t.lines[0], id: 'l_new', groupId: 'g_new', typeId: custom.id, name: 'Bolt kit', climberId: null },
        ],
      };
      const url = tripLink(edited, lib, locale, 'https://middlemark.github.io/');
      expect(payload(url).version).toBe(3);
      expect(url.length).toBeLessThan(600);
      const back = tripFromHash(new URL(url).hash)!;
      expect(comparable(back)).toEqual(comparable(tripForSharing(edited, lib)));
    });
  }

  it('falls back to every row when rows were regrouped, and stays exact', () => {
    const t = fresh('he');
    const regrouped = { ...t, lines: t.lines.map((l, i) => (i === 1 ? { ...l, groupId: t.lines[5].groupId } : l)) };
    const url = tripLink(regrouped, lib, 'he', 'https://x/');
    expect(payload(url).version).toBe(2);
    expect(comparable(tripFromHash(new URL(url).hash)!)).toEqual(comparable(regrouped));
  });

  it('refuses a link whose starting trip differs from this version', () => {
    const data = { ...diffTrip(fresh('he'), 'he'), f: 'older' };
    const hash = '#trip=' + btoa(String.fromCharCode(...deflateSync(strToU8(JSON.stringify(data))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(() => tripFromHash(hash)).toThrow(OtherVersionError);
  });
});

describe('sending a trip back and forth', () => {
  it('updates the copy with the same id instead of adding another trip', () => {
    const t = createTrip(lib, undefined, MESSAGES.he);
    let s: State = { trips: [t], activeTripId: t.id, library: lib };
    // Sent to a friend, who changes it and sends it back.
    const theirs = tripFromHash(new URL(tripLink(t, lib, 'he', 'https://x/')).hash)!;
    const edited = { ...theirs, crag: 'עין פרת', updatedAt: theirs.updatedAt + 1000 };
    const back = tripFromHash(new URL(tripLink(edited, lib, 'he', 'https://x/')).hash)!;
    s = reducer(s, { type: 'trip/receive', trip: back });
    expect(s.trips).toHaveLength(1);
    expect(s.trips[0]).toMatchObject({ id: t.id, crag: 'עין פרת' });
    // A different trip is added, keeping its id for later updates.
    const other = { ...createTrip(lib), name: 'Other' };
    s = reducer(s, { type: 'trip/receive', trip: tripFromHash(new URL(tripLink(other, lib, 'en', 'https://x/')).hash)! });
    expect(s.trips.map((x) => x.id)).toEqual([t.id, other.id]);
  });
});
