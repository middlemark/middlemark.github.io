import { describe, expect, it } from 'vitest';
import { ageYears, gearDay, itemFlags } from './inventory';
import type { GearLockerItem } from './types';
import { createTrip, typeIndex } from '../engine/allocation';
import { analyze } from '../engine/rules';
import { tripForSharing } from '../share/link';
import { tripSummary } from '../export/summary';
import { buildTripWorkbook } from '../export/workbook';
import { en } from '../i18n/en';

const item = (patch: Partial<GearLockerItem>): GearLockerItem => ({ id: 'g', typeId: 'harness', name: 'Corax', notes: '', attrs: {}, owner: 'Noa', ...patch });

describe('inventory', () => {
  it('works out age from the manufacture date, or the purchase date', () => {
    expect(ageYears(item({ manufactured: '2016-06-01' }), '2026-12-05')).toBe(10);
    expect(ageYears(item({ purchased: '2024-12-06' }), '2026-12-05')).toBe(1);
    expect(ageYears(item({}), '2026-12-05')).toBeNull();
  });

  it('flags gear to retire, to retire soon, and overdue inspections', () => {
    expect(itemFlags(item({ retireBy: '2026-12-05' }), '2026-12-05')).toEqual(['retire']);
    expect(itemFlags(item({ condition: 'retire' }), '2026-12-05')).toEqual(['retire']);
    expect(itemFlags(item({ retireBy: '2027-02-01' }), '2026-12-05')).toEqual(['retireSoon']);
    expect(itemFlags(item({ retireBy: '2030-01-01', inspected: '2025-11-01' }), '2026-12-05')).toEqual(['inspect']);
    expect(itemFlags(item({ inspected: '2026-01-01' }), '2026-12-05')).toEqual([]);
  });

  it('checks a future trip on its own date', () => {
    expect(gearDay('2099-01-01')).toBe('2099-01-01');
    expect(gearDay('2000-01-01')).not.toBe('2000-01-01');
  });
});

describe('inventory in trips', () => {
  const lib = { items: [], customTypes: [], crags: [] };
  const fresh = createTrip(lib);
  const old = item({ id: 'g_old', typeId: 'harness', retireBy: '2020-01-01' });
  const trip = { ...fresh, lines: fresh.lines.map((l) => (l.typeId === 'harness' && l.climberId === 'c1' ? { ...l, itemId: 'g_old', name: 'Corax' } : l)) };

  it('alerts when a trip uses gear past its retire-by date', () => {
    const alert = analyze(trip, typeIndex(trip, lib), [old]).alerts.find((a) => a.data.kind === 'retired-gear');
    expect(alert?.lineIds).toHaveLength(1);
    expect(analyze(trip, typeIndex(trip, lib), [{ ...old, retireBy: '2099-01-01' }]).alerts.some((a) => a.data.kind === 'retired-gear')).toBe(false);
  });

  it('lists retired gear in the text summary and the spreadsheet', () => {
    const types = typeIndex(trip, lib);
    const title = en.alerts.retiredGear(1);
    expect(tripSummary(trip, types, en, { items: [old] })).toContain(title);
    expect(tripSummary(trip, types, en)).not.toContain(title);
    expect(JSON.stringify(buildTripWorkbook(trip, types, en, { items: [old] }).sheets[0].rows)).toContain(title);
  });

  it('leaves inventory links out of shared trips', () => {
    expect(tripForSharing(trip, lib).lines.some((l) => l.itemId)).toBe(false);
  });
});
