import { describe, expect, it } from 'vitest';
import { createTrip, typeIndex } from '../engine/allocation';
import { climberKit } from '../engine/kit';
import { analyze } from '../engine/rules';
import { tripFromHash, tripLink } from '../share/link';
import { tripDaylight } from '../engine/daylight';
import { hhmm, localMinutes, sunTimes } from './sun';

const almon = { lat: 31.834, lng: 35.3016 };
const utc = (ms: number) => new Date(ms).toISOString().slice(11, 16);

describe('sun times', () => {
  it('matches published sunrise and sunset times within a few minutes', () => {
    const near = (ms: number, iso: string) => Math.abs(ms - Date.parse(iso)) < 4 * 60000;
    const cases = [
      // Jerusalem (UTC+2 in winter, +3 in summer) and London on the equinox.
      [{ lat: 31.7683, lng: 35.2137 }, '2026-12-12', '2026-12-12T04:29:00Z', '2026-12-12T14:36:00Z'],
      [{ lat: 31.7683, lng: 35.2137 }, '2026-06-21', '2026-06-21T02:33:00Z', '2026-06-21T16:47:00Z'],
      [{ lat: 51.5074, lng: -0.1278 }, '2026-03-20', '2026-03-20T06:03:00Z', '2026-03-20T18:13:00Z'],
    ] as const;
    for (const [point, date, rise, set] of cases) {
      const sun = sunTimes(point, date)!;
      expect(near(sun.sunrise, rise), `${date} ${utc(sun.sunrise)}`).toBe(true);
      expect(near(sun.sunset, set), `${date} ${utc(sun.sunset)}`).toBe(true);
    }
    expect(sunTimes({ lat: 78, lng: 15 }, '2026-12-12')).toBeNull(); // polar night
  });

  it('formats minutes', () => {
    expect([hhmm(390), hhmm(1439), hhmm(1500)]).toEqual(['06:30', '23:59', '01:00']);
  });
});

describe('trip daylight', () => {
  const lib = { items: [], customTypes: [], crags: [] };
  const base = { ...createTrip(lib), date: '2026-12-12', location: { base: almon } };
  const sun = sunTimes(almon, '2026-12-12')!;
  const rise = localMinutes(sun.sunrise);
  const set = localMinutes(sun.sunset);

  it('needs a date and a point', () => {
    expect(tripDaylight({ ...base, location: undefined })).toBeUndefined();
  });

  it('flags trips that run into the dark', () => {
    expect(tripDaylight({ ...base, durationHours: 6, startTime: hhmm(rise + 60) })?.dark).toBeUndefined();
    expect(tripDaylight({ ...base, durationHours: 6, startTime: hhmm(set - 120) })?.dark).toBe('afterSunset');
    expect(tripDaylight({ ...base, durationHours: 2, startTime: hhmm(rise - 30) })?.dark).toBe('beforeSunrise');
    expect(tripDaylight({ ...base, durationHours: 13 })?.dark).toBe('longerThanDay');
    expect(tripDaylight({ ...base, durationHours: 6 })?.dark).toBeUndefined();
  });
});

describe('dark trips', () => {
  const lib = { items: [], customTypes: [], crags: [] };
  const fresh = createTrip(lib);
  const sport = { ...fresh, sections: { ...fresh.sections, multipitch: false }, date: '2026-12-12', location: { base: almon }, durationHours: 6 };
  const set = localMinutes(sunTimes(almon, '2026-12-12')!.sunset);
  const dark = { ...sport, startTime: hhmm(set - 60) };

  it("puts a headlamp on everyone's kit, from the sport list when multipitch is off", () => {
    const types = typeIndex(dark, lib);
    const lamp = climberKit(dark, types, 'c1').find((k) => k.need.id === 'headlamp');
    expect(lamp?.add).toEqual({ sections: [], items: [{ climberId: 'c1', typeId: 'day-headlamp', qty: 1, lineId: undefined }] });
    expect(climberKit({ ...dark, startTime: hhmm(set - 7 * 60) }, types, 'c1').some((k) => k.need.id === 'headlamp')).toBe(false);
    expect(analyze(dark, types).alerts.find((a) => a.data.kind === 'daylight')?.data).toMatchObject({ why: 'afterSunset' });
  });

  it('keeps the start time in share links', () => {
    const back = tripFromHash(new URL(tripLink(dark, lib, 'en', 'https://x.test/')).hash);
    expect(back?.startTime).toBe(dark.startTime);
  });
});
