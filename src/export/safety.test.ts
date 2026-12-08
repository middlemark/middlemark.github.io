import { describe, expect, it } from 'vitest';
import { createTrip } from '../engine/allocation';
import { tripDaylight } from '../engine/daylight';
import { en } from '../i18n/en';
import { hhmm } from '../weather/sun';
import { safetyCard, safetyFingerprint, safetyGaps, safetyText } from './safety';

describe('safety card', () => {
  const lib = { items: [], customTypes: [], crags: [] };
  const trip = {
    ...createTrip(lib),
    name: 'Ein Fara',
    crag: 'Ein Fara',
    date: '2026-12-12',
    startTime: '08:00',
    durationHours: 7,
    location: { base: { lat: 31.834, lng: 35.3016 }, parking: { lat: 31.83, lng: 35.29 } },
  };

  it('says where, who, until when and whom to call', () => {
    const card = safetyCard(trip, en);
    const text = safetyText(card, en);
    expect(text).toContain('Safety card: Ein Fara');
    expect(text).toContain(`Expected back: 15:00`);
    expect(text).toContain('31.834');
    expect(text).toContain('Climber 1, Climber 2');
    expect(text).toContain('112');
    expect(text).toContain(en.safety.advice);
    const light = tripDaylight(trip)!;
    expect(text).toContain(hhmm(light.sunset));
  });

  it('tells when the card changed since it was sent', () => {
    const print = safetyFingerprint(trip);
    expect(safetyFingerprint({ ...trip, notes: 'x', lines: [] } as typeof trip)).toBe(print);
    expect(safetyFingerprint({ ...trip, startTime: '09:00' })).not.toBe(print);
    expect(safetyFingerprint({ ...trip, partySize: 3 })).not.toBe(print);
  });

  it('lists what the card is missing', () => {
    expect(safetyGaps(trip)).toEqual(['names']);
    const named = { ...trip, climbers: trip.climbers.map((c, i) => ({ ...c, name: ['Noa', 'Dan', 'Lior'][i] })) };
    expect(safetyGaps(named)).toEqual([]);
    expect(safetyGaps({ ...named, startTime: undefined, location: undefined })).toEqual(['startTime', 'base']);
  });

  it('works without a start time or a point', () => {
    const text = safetyText(safetyCard({ ...trip, startTime: undefined, location: undefined }, en), en);
    expect(text).toContain('Duration: 7 h');
    expect(text).toContain(en.safety.adviceNoPoint);
  });
});
