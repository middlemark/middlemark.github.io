import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createTrip, typeIndex } from './allocation';
import { buildTripWorkbook } from '../export/workbook';
import { writeXlsx } from '../export/xlsx';
import { writeOds } from '../export/ods';
import { en } from '../i18n/en';

const lib = { items: [], customTypes: [], crags: [] };
const trip = { ...createTrip(lib, 'Test & <Trip>'), crag: "O'Brien Wall" };
const wb = buildTripWorkbook(trip, typeIndex(trip, lib), en);

describe('spreadsheet export', () => {
  it('builds trip, checklist and shared-load sheets', () => {
    expect(wb.sheets.map((s) => s.name)).toEqual(['Trip', 'Checklist', 'Shared load']);
    const checklist = wb.sheets[1];
    expect(checklist.rows[0].style).toBe('header');
    expect(checklist.rows.slice(1).every((r) => r.cells.length === checklist.widths.length)).toBe(true);
    expect(checklist.rows.some((r) => r.cells[4] === 'Dynamic Single Rope')).toBe(true);
  });

  it('lists the trip’s web links on the trip sheet, and only those', () => {
    const links = [{ label: 'Topo', url: 'https://example.com/topo' }, { url: 'example.com/weather' }, { label: 'Bad', url: 'javascript:alert(1)' }];
    const rows = buildTripWorkbook({ ...trip, links }, typeIndex(trip, lib), en).sheets[0].rows.map((r) => r.cells);
    expect(rows).toContainEqual(['Topo', 'https://example.com/topo']);
    expect(rows).toContainEqual(['Link', 'https://example.com/weather']);
    expect(rows.flat()).not.toContain('Bad');
  });

  it('writes a valid xlsx package', () => {
    const files = unzipSync(writeXlsx(wb));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet2.xml']));
    const sheet1 = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(sheet1).toContain('Test &amp; &lt;Trip&gt;');
    if (process.env.EXPORT_DIR) writeFileSync(`${process.env.EXPORT_DIR}/test.xlsx`, writeXlsx(wb));
  });

  it('writes an ods package with an uncompressed mimetype first', () => {
    const bytes = writeOds(wb);
    // local file header: name starts at offset 30, method (0 = stored) at offset 8
    expect(strFromU8(bytes.slice(30, 38))).toBe('mimetype');
    expect(bytes[8]).toBe(0);
    const content = strFromU8(unzipSync(bytes)['content.xml']);
    expect(content).toContain('table:name="Shared load"');
    if (process.env.EXPORT_DIR) writeFileSync(`${process.env.EXPORT_DIR}/test.ods`, bytes);
  });
});

describe('trip files', () => {
  it('round-trips and still accepts files exported under the old name', async () => {
    const { tripToFile, tripFromFile } = await import('../persistence/storage');
    expect(tripFromFile(tripToFile(trip)).id).toBe(trip.id);
    const legacy = JSON.stringify({ format: 'ascent-plan-trip', version: 1, trip });
    expect(tripFromFile(legacy).name).toBe(trip.name);
    expect(() => tripFromFile('{"format":"other"}')).toThrow('Not a Middlemark trip file');
  });
});
