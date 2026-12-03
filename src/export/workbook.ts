import {
  SECTION_META,
  SUBDOMAIN_META,
  UNIT_META,
  type EquipmentType,
  type SectionId,
  type TripPlan,
} from '../domain/types';
import { analyze } from '../engine/rules';
import { attrText, carrierText } from './summary';

/** Format-neutral spreadsheet model, rendered to .xlsx or .ods by the writers. */

export type Cell = string | number | boolean | null;
export type RowStyle = 'title' | 'header' | 'section';

export interface SheetRow {
  cells: Cell[];
  style?: RowStyle;
}

export interface Sheet {
  name: string;
  /** Column widths in characters. */
  widths: number[];
  rows: SheetRow[];
  /** Freeze rows above this index (1 = keep the header row visible). */
  freezeRows?: number;
  /** Add filter buttons to the table that starts at this row index (0-based) and spans `widths.length` columns. */
  filterFromRow?: number;
}

export interface Workbook {
  sheets: Sheet[];
}

const SECTION_ORDER: SectionId[] = ['sport', 'multipitch', 'shared'];

export function buildTripWorkbook(trip: TripPlan, types: Map<string, EquipmentType>): Workbook {
  const { rows, totals, readiness, alerts, climbers } = analyze(trip, types);
  const name = (id: string | null) => trip.climbers.find((c) => c.id === id)?.name ?? '';

  // ── Sheet 1: Trip overview ─────────────────────────────────────
  const overview: SheetRow[] = [
    { cells: [trip.name], style: 'title' },
    { cells: ['Crag / route', trip.crag] },
    { cells: ['Date', trip.date] },
    { cells: ['Duration (h)', trip.durationHours] },
    { cells: ['Party size', trip.partySize] },
    { cells: ['Max rappel (m)', trip.maxRappelM] },
    { cells: ['Bolting', trip.bolting] },
    { cells: ['Sections', SECTION_ORDER.filter((s) => trip.sections[s]).map((s) => SECTION_META[s].title).join(', ')] },
    { cells: [] },
    { cells: ['Totals'], style: 'section' },
    { cells: ['Water planned (L)', totals.waterL] },
    { cells: ['Water needed (L)', totals.waterRequiredL] },
    { cells: ['Food (kcal)', totals.kcal] },
    { cells: ['Rope length (m)', totals.ropeLengthM || null] },
    { cells: ['Team readiness (%)', readiness.overall] },
    { cells: [] },
    { cells: ['Climber', 'Role', 'Readiness (%)', 'Ready items', 'Total items'], style: 'header' },
    ...climbers.map((c) => {
      const r = readiness.byClimber[c.id];
      return { cells: [c.name, c.role === 'leader' ? 'Leader' : 'Second', r.pct, r.done, r.total] };
    }),
    { cells: [] },
    { cells: ['Level', 'Alert', 'Detail'], style: 'header' },
    ...(alerts.length
      ? alerts.map((a) => ({ cells: [a.level, a.title, a.detail] }))
      : [{ cells: ['ok', 'No alerts', ''] }]),
  ];

  // ── Sheet 2: Full checklist (filterable) ───────────────────────
  const bringing = rows
    .filter((r) => r.line.qty > 0)
    .sort(
      (a, b) =>
        SECTION_ORDER.indexOf(a.type.section) - SECTION_ORDER.indexOf(b.type.section) ||
        a.type.subDomain.localeCompare(b.type.subDomain) ||
        (a.line.climberId ?? '').localeCompare(b.line.climberId ?? ''),
    );
  const checklistHeader = [
    'Packed', 'Section', 'Category', 'Climber', 'Equipment type', 'Name / model', 'Qty', 'Unit',
    'Specs', 'Notes', 'Safety check', 'Verified', 'Carrier', 'Critical',
  ];
  const checklist: SheetRow[] = [
    { cells: checklistHeader, style: 'header' },
    ...bringing.map(({ line, type }) => ({
      cells: [
        line.packed,
        SECTION_META[type.section].title,
        SUBDOMAIN_META[type.subDomain],
        line.climberId ? name(line.climberId) : 'Team',
        type.label,
        line.name,
        line.qty,
        UNIT_META[type.unit].short === '×' ? 'count' : UNIT_META[type.unit].short,
        attrText(line, type),
        line.notes,
        type.verify ?? '',
        type.verify ? line.verified : null,
        line.climberId ? '' : carrierText(trip, line),
        !!type.critical,
      ],
    })),
  ];

  // ── Sheet 3: Shared load by carrier ────────────────────────────
  const team = bringing.filter((r) => !r.line.climberId);
  const carriers = [...climbers.map((c) => c.id as string), 'split', ''];
  const load: SheetRow[] = [{ cells: ['Carrier', 'Equipment type', 'Name / model', 'Qty', 'Unit', 'Packed'], style: 'header' }];
  for (const cid of carriers) {
    for (const { line, type } of team.filter((r) => (r.line.carrier ?? '') === cid)) {
      load.push({
        cells: [carrierText(trip, line), type.label, line.name, line.qty, UNIT_META[type.unit].short === '×' ? 'count' : UNIT_META[type.unit].short, line.packed],
      });
    }
  }

  return {
    sheets: [
      { name: 'Trip', widths: [22, 34, 16, 13, 13], rows: overview },
      {
        name: 'Checklist',
        widths: [9, 24, 24, 14, 30, 28, 7, 7, 16, 26, 32, 9, 14, 9],
        rows: checklist,
        freezeRows: 1,
        filterFromRow: 0,
      },
      { name: 'Shared load', widths: [16, 30, 28, 7, 7, 9], rows: load, freezeRows: 1, filterFromRow: 0 },
    ],
  };
}

// ── Shared helpers for the writers ───────────────────────────────

export function xmlEscape(s: string): string {
  return s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 0 → A, 25 → Z, 26 → AA */
export function colName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
