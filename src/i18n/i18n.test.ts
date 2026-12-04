import { describe, expect, it } from 'vitest';
import { formatDate, maskDate, parseDate } from './date';
import { BUILTIN_TYPES } from '../domain/catalog';
import { createTrip, typeIndex } from '../engine/allocation';
import { analyze } from '../engine/rules';
import { formatAlert, MESSAGES, relocalizeTrip, typeText } from './index';

const lib = { items: [], customTypes: [], crags: [] };

describe('translations', () => {
  it('cover every built-in type, check and attribute in every language', () => {
    for (const [locale, m] of Object.entries(MESSAGES)) {
      for (const t of BUILTIN_TYPES) {
        expect(m.types[t.id]?.label, `${locale}: ${t.id}`).toBeTruthy();
        if (t.verify) expect(m.types[t.id]?.verify, `${locale}: ${t.id} check`).toBeTruthy();
        for (const a of t.attrs ?? []) expect(m.attrs[a.key], `${locale}: attr ${a.key}`).toBeTruthy();
      }
    }
  });

  it('cover every seeded item name', () => {
    const seeds = BUILTIN_TYPES.flatMap((t) => (t.defaults ?? []).map((d) => d.name)).filter(Boolean);
    for (const [locale, m] of Object.entries(MESSAGES)) {
      for (const name of seeds) expect(m.seeds[name], `${locale}: ${name}`).toBeTruthy();
    }
  });

  it('show custom types exactly as the user typed them', () => {
    const custom = { ...BUILTIN_TYPES[0], id: 'ct_x', label: 'Knee Pad', builtin: false };
    expect(typeText(custom, MESSAGES.he).label).toBe('Knee Pad');
  });

  it('word every alert in every language', () => {
    let trip = createTrip(lib, undefined, MESSAGES.he);
    trip = { ...trip, partySize: 3, maxRappelM: 40, bolting: 'trad', durationHours: 10 };
    const types = typeIndex(trip, lib);
    const { alerts } = analyze(trip, types);
    expect(alerts.length).toBeGreaterThanOrEqual(5);
    for (const m of Object.values(MESSAGES)) {
      for (const a of alerts) {
        const text = formatAlert(a, { m, trip, types });
        expect(text.title).toBeTruthy();
        expect(text.detail).toBeTruthy();
      }
    }
  });
});

describe('relocalizeTrip', () => {
  it('switches default names between languages and keeps user text', () => {
    let trip = createTrip(lib, undefined, MESSAGES.en);
    const hms = trip.lines.find((l) => l.name === 'HMS belay locker')!;
    trip = { ...trip, lines: trip.lines.map((l) => (l.typeId === 'helmet' ? { ...l, name: 'Petzl Meteor' } : l)) };
    trip = { ...trip, climbers: trip.climbers.map((c, i) => (i === 1 ? { ...c, name: 'Noa' } : c)) };

    const he = relocalizeTrip(trip, 'he');
    expect(he.lines.find((l) => l.id === hms.id)!.name).toBe('טבעת HMS לאבטחה');
    expect(he.lines.find((l) => l.typeId === 'helmet')!.name).toBe('Petzl Meteor');
    expect(he.climbers.map((c) => c.name)).toEqual(['מטפס/ת 1', 'Noa', 'מטפס/ת 3']);
    expect(he.name).toBe('טיול חדש');

    const back = relocalizeTrip(he, 'en');
    expect(back.lines.find((l) => l.id === hms.id)!.name).toBe('HMS belay locker');
    expect(back.name).toBe('New trip');
    expect(relocalizeTrip(back, 'en')).toBe(back);
  });
});

describe('dates', () => {
  it('shows dates as dd/mm/yyyy in every language', () => {
    expect(formatDate('2026-12-05')).toBe('05/12/2026');
    expect(formatDate('')).toBe('');
    expect(formatDate('soon')).toBe('soon');
  });

  it('reads typed dates day first, and rejects impossible ones', () => {
    expect(parseDate('5/12/2026')).toBe('2026-12-05');
    expect(parseDate('05.12.26')).toBe('2026-12-05');
    expect(parseDate(' 5 - 1 - 2027 ')).toBe('2027-01-05');
    expect(parseDate('31/02/2026')).toBeNull();
    expect(parseDate('12/2026')).toBeNull();
    expect(parseDate('2026-12-05')).toBeNull();
  });

  it('adds slashes while typing digits', () => {
    expect(maskDate('05')).toBe('05');
    expect(maskDate('0512')).toBe('05/12');
    expect(maskDate('05122026')).toBe('05/12/2026');
    expect(maskDate('5.12')).toBe('5.12');
    expect(maskDate('06/122026')).toBe('06/12/2026');
    expect(maskDate('5/122026')).toBe('5/12/2026');
    expect(maskDate('5/12/2026')).toBe('5/12/2026');
    expect(maskDate('051220261')).toBe('05/12/2026');
  });
});
