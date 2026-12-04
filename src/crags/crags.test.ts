import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CragRecord } from '../domain/types';
import { CragFileError, cragFileName, cragsToFile, mergeCrags, parseCragFile } from './format';
import { allNames, cragTitle, otherNames, upgradeNames } from './names';
import { maintainerEmail } from './share';
import { searchSaved } from '../geo/search';

const einPrat: CragRecord = {
  id: 'cr_einprat',
  name: 'עין פרת',
  names: { ar: 'عين فارة', en: 'Ein Prat' },
  aliases: ['Wadi Prat'],
  country: 'IL',
  base: { lat: 31.834, lng: 35.30156 },
  parking: { lat: 31.8282, lng: 35.2871 },
  maxRappelM: 30,
  approachMin: 20,
  access: 'Nature reserve',
  notes: 'Shade after 14:00',
  verified: '2026-11-20',
  source: 'On-site GPS',
  updatedAt: Date.parse('2026-11-21T08:30:00.000Z'),
};

describe('crag files', () => {
  it('round-trips every field', () => {
    const text = cragsToFile([einPrat, { id: 'cr_p', name: 'Secret wall', parking: { lat: 32.1, lng: 35.1 }, notes: '', private: true }]);
    const json = JSON.parse(text);
    expect(json).toMatchObject({ type: 'FeatureCollection', format: 'middlemark-crags', version: 1 });
    expect(json.features[1].geometry).toEqual({ type: 'Point', coordinates: [35.30156, 31.834] });
    expect(json.features[1].properties.parking).toEqual([35.2871, 31.8282]);
    expect(json.features[0].geometry).toBeNull();
    const { crags, skipped } = parseCragFile(text);
    expect(skipped).toBe(0);
    expect(crags.find((c) => c.id === 'cr_einprat')).toEqual(einPrat);
    expect(crags.find((c) => c.id === 'cr_p')).toMatchObject({ private: true, base: undefined });
  });

  it('rounds coordinates and drops empty fields', () => {
    const text = cragsToFile([{ id: 'x', name: ' A ', base: { lat: 31.123456789, lng: 35.987654321 }, notes: '  ', names: { en: ' ', xx1: 'bad' }, aliases: [' '] }]);
    const f = JSON.parse(text).features[0];
    expect(f.geometry.coordinates).toEqual([35.987654, 31.123457]);
    expect(f.properties).toEqual({ name: 'A' });
  });

  it('cleans untrusted input and skips unusable features', () => {
    const text = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 7, geometry: { type: 'Point', coordinates: [35, 31] }, properties: { name: 'From geojson.io', country: 'il', maxRappelM: -3, verified: 'yesterday', private: 'yes' } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [35, 31] }, properties: { name: '' } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [500, 31] }, properties: { name: 'Bad point' } },
        { type: 'Feature', geometry: { type: 'LineString', coordinates: [[35, 31]] }, properties: { name: 'A line' } },
        { type: 'Feature', id: 7, geometry: null, properties: { name: 'Same id', parking: [35.1, 31.1] } },
      ],
    });
    const { crags, skipped } = parseCragFile(text);
    expect(skipped).toBe(3);
    expect(crags[0]).toMatchObject({ id: '7', name: 'From geojson.io', country: 'IL', maxRappelM: undefined, verified: undefined, private: undefined });
    expect(crags[1].id).not.toBe('7');
  });

  it('rejects files that are not GeoJSON', () => {
    expect(() => parseCragFile('not json')).toThrow(CragFileError);
    expect(() => parseCragFile('{"format":"middlemark-trip"}')).toThrow(CragFileError);
  });

  it('merges by id and never lets an older copy undo a newer edit', () => {
    const newer = { ...einPrat, notes: 'Updated', updatedAt: einPrat.updatedAt! + 1000 };
    const older = { ...einPrat, notes: 'Old', updatedAt: einPrat.updatedAt! - 1000 };
    const other: CragRecord = { id: 'cr_other', name: 'Other', base: { lat: 32, lng: 35 }, notes: '' };

    const r1 = mergeCrags([einPrat], [newer, other]);
    expect(r1).toMatchObject({ added: 1, updated: 1, kept: 0, unchanged: 0 });
    expect(r1.crags.find((c) => c.id === einPrat.id)!.notes).toBe('Updated');

    const r2 = mergeCrags(r1.crags, [older, { ...other, updatedAt: 5 }]);
    expect(r2).toMatchObject({ added: 0, updated: 0, kept: 1, unchanged: 1 });
    expect(r2.crags.find((c) => c.id === einPrat.id)!.notes).toBe('Updated');
  });

  it('keeps archiving local: never shared, and an update does not unarchive', () => {
    const archived = { ...einPrat, archived: true };
    expect(cragsToFile([archived])).toBe(cragsToFile([einPrat]));
    const update = { ...einPrat, notes: 'New', updatedAt: einPrat.updatedAt! + 1 };
    const r = mergeCrags([archived], [update]);
    expect(r.updated).toBe(1);
    expect(r.crags[0]).toMatchObject({ notes: 'New', archived: true });
  });

  it('names files after the crag', () => {
    const day = new Date('2026-12-03T10:00:00Z');
    expect(cragFileName([einPrat], day)).toBe('ein-prat-2026-12-03.geojson');
    expect(cragFileName([{ ...einPrat, names: undefined, aliases: undefined }], day)).toBe('עין-פרת-2026-12-03.geojson');
    expect(cragFileName([einPrat, einPrat], day)).toBe('2-crags-2026-12-03.geojson');
  });
});

describe('crag names', () => {
  it('shows the name in the reader’s language and lists the others', () => {
    expect(cragTitle(einPrat, 'en')).toBe('Ein Prat');
    expect(cragTitle(einPrat, 'he')).toBe('עין פרת');
    expect(otherNames(einPrat, 'en')).toEqual(['עין פרת', 'عين فارة', 'Wadi Prat']);
    expect(allNames({ ...einPrat, aliases: ['ein prat'] })).toHaveLength(3);
  });

  it('finds a crag by any of its names', () => {
    for (const q of ['פרת', 'ein', 'فارة', 'wadi']) expect(searchSaved(q, [einPrat]), q).toHaveLength(1);
  });

  it('upgrades the old single other-language name', () => {
    expect(upgradeNames({ id: 'a', name: 'עין פרת', notes: '', altName: 'Ein Prat' } as never)).toMatchObject({ names: { en: 'Ein Prat' } });
    expect(upgradeNames({ id: 'a', name: 'Ein Prat', notes: '', altName: 'עין פרת' } as never)).toMatchObject({ aliases: ['עין פרת'] });
    const old = JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [35, 31] }, properties: { name: 'א', altName: 'A' } }] });
    expect(parseCragFile(old).crags[0]).toMatchObject({ names: { en: 'A' } });
    expect(parseCragFile(old).crags[0]).not.toHaveProperty('altName');
  });
});

describe('maintainer email', () => {
  const text = { subject: 'Crag', intro: 'Please add', attach: (f: string) => `Attached: ${f}` };

  it('puts a small submission in the body', () => {
    const { href, attachNeeded } = maintainerEmail([einPrat], text);
    expect(attachNeeded).toBe(false);
    expect(decodeURIComponent(href)).toContain('"cr_einprat"');
  });

  it('asks for an attachment when the file is too long for a mailto link', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...einPrat, id: `cr_${i}` }));
    const { href, attachNeeded } = maintainerEmail(many, text);
    expect(attachNeeded).toBe(true);
    expect(decodeURIComponent(href)).toContain('Attached: 12-crags-');
  });
});

describe('community crag list', () => {
  const dir = join(__dirname, '../../crags');
  const files = readdirSync(dir).filter((f) => f.endsWith('.geojson'));

  it('has valid files with unique ids', () => {
    expect(files.length).toBeGreaterThan(0);
    const ids = new Set<string>();
    for (const f of files) {
      const text = readFileSync(join(dir, f), 'utf8');
      const raw = JSON.parse(text);
      expect(raw.format, f).toBe('middlemark-crags');
      const { crags, skipped } = parseCragFile(text);
      expect(skipped, `${f}: features without a name or valid point`).toBe(0);
      expect(crags.length, f).toBe(raw.features.length);
      for (const c of crags) {
        expect(ids.has(c.id), `${f}: duplicate id ${c.id}`).toBe(false);
        expect(c.private, `${f}: ${c.name} is marked private`).toBeUndefined();
        ids.add(c.id);
      }
    }
  });
});
