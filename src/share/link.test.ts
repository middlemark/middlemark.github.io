import { describe, expect, it } from 'vitest';
import type { EquipmentType, Library } from '../domain/types';
import { createTrip } from '../engine/allocation';
import { tripFromHash, tripLink } from './link';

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
    const url = tripLink(trip, lib, 'https://middlemark.github.io/');
    expect(url.startsWith('https://middlemark.github.io/#trip=')).toBe(true);
    expect(url.split('#trip=')[1]).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = tripFromHash(new URL(url).hash)!;
    expect(back.name).toBe(trip.name);
    expect(back.location).toEqual(trip.location);
    expect(back.lines).toHaveLength(trip.lines.length);
    expect(back.customTypes.map((t) => t.id)).toContain(custom.id);
  });

  it('keeps a typical trip short enough for chat apps', () => {
    expect(tripLink(trip, lib, 'https://middlemark.github.io/').length).toBeLessThan(8000);
  });

  it('ignores other hashes and rejects damaged links', () => {
    expect(tripFromHash('')).toBeNull();
    expect(tripFromHash('#section-2')).toBeNull();
    const url = tripLink(trip, lib, 'https://x/');
    expect(() => tripFromHash(new URL(url).hash.slice(0, 60))).toThrow();
  });
});
