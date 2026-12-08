import { weatherText } from './weatherText';
import type { ExportExtras } from './summary';
import { formatDate } from '../i18n/date';
import { linkText, safeUrl } from '../domain/links';
import { SUB_DOMAINS, type EquipmentType, type SectionId, type TripPlan } from '../domain/types';
import { analyze } from '../engine/rules';
import { formatDms, formatPoint, navLinks } from '../geo/parse';
import { attrText, carrierText, formatAlert, typeText, type Messages } from '../i18n';

/** Format-neutral spreadsheet model, rendered to .xlsx or .ods by the writers. */

/** A clickable web link: `text` is shown, `href` opens. */
export interface LinkCell {
  text: string;
  href: string;
}
export type Cell = string | number | boolean | null | LinkCell;
export const isLink = (c: Cell): c is LinkCell => !!c && typeof c === 'object';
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
  /** Sheets read right-to-left (Hebrew). */
  rtl?: boolean;
}

const SECTION_ORDER: SectionId[] = ['sport', 'multipitch', 'shared'];
const link = (href: string): LinkCell => ({ text: href, href });

/** With the inventory (retired gear alerts) and the trip day's forecast, when the app has them. */
export function buildTripWorkbook(trip: TripPlan, types: Map<string, EquipmentType>, m: Messages, { items = [], weather }: ExportExtras = {}): Workbook {
  const { rows, totals, readiness, alerts, climbers } = analyze(trip, types, items, weather);
  const name = (id: string | null) => trip.climbers.find((c) => c.id === id)?.name ?? '';
  const unitWord = (type: EquipmentType) => m.units[type.unit].word;
  const S = m.sheet;

  // ── Sheet 1: Trip overview ─────────────────────────────────────
  const overview: SheetRow[] = [
    { cells: [trip.name], style: 'title' },
    { cells: [S.crag, trip.crag] },
    ...(trip.location?.parking
      ? [{ cells: [S.parking, formatPoint(trip.location.parking)] }, { cells: [S.navigate, link(navLinks(trip.location.parking).google)] }]
      : []),
    ...(trip.location?.base ? [{ cells: [S.base, formatPoint(trip.location.base)] }, { cells: [S.baseDms, formatDms(trip.location.base)] }] : []),
    { cells: [S.date, formatDate(trip.date)] },
    { cells: [S.duration, trip.durationHours] },
    { cells: [S.party, trip.partySize] },
    { cells: [S.maxRappel, trip.maxRappelM] },
    { cells: [S.bolting, m.bolting[trip.bolting]] },
    { cells: [S.sections, SECTION_ORDER.filter((s) => trip.sections[s]).map((s) => m.sections[s].title).join(', ')] },
    ...(trip.links ?? []).flatMap((l) => {
      const href = safeUrl(l.url);
      return href ? [{ cells: [S.link, { text: linkText({ ...l, url: href }), href }] }] : [];
    }),
    ...(weather
      ? [weatherText(weather, m)].flatMap((w) => [{ cells: [m.weather.title(formatDate(trip.date)), w.line] }, ...w.warnings.map((x) => ({ cells: ['', `⚠ ${x}`] }))])
      : []),
    { cells: [] },
    { cells: [S.totals], style: 'section' },
    { cells: [S.waterPlanned, totals.waterL] },
    { cells: [S.waterNeeded, totals.waterRequiredL] },
    { cells: [S.food, totals.kcal] },
    { cells: [S.rope, totals.ropeLengthM || null] },
    { cells: [S.readiness, readiness.overall] },
    { cells: [] },
    { cells: [S.climber, S.role, S.climberReadiness, S.readyItems, S.totalItems], style: 'header' },
    ...climbers.map((c) => {
      const r = readiness.byClimber[c.id];
      return { cells: [c.name, m.roles[c.role], r.pct, r.done, r.total] };
    }),
    { cells: [] },
    { cells: [S.level, S.alert, S.detail], style: 'header' },
    ...(alerts.length
      ? alerts.map((a) => {
          const text = formatAlert(a, { m, trip, types });
          return { cells: [S.levels[a.level], text.title, text.detail] };
        })
      : [{ cells: [S.levels.ok, S.noAlerts, ''] }]),
  ];

  // ── Sheet 2: Full checklist (filterable) ───────────────────────
  const bringing = rows
    .filter((r) => r.line.qty > 0)
    .sort(
      (a, b) =>
        SECTION_ORDER.indexOf(a.type.section) - SECTION_ORDER.indexOf(b.type.section) ||
        SUB_DOMAINS.indexOf(a.type.subDomain) - SUB_DOMAINS.indexOf(b.type.subDomain) ||
        (a.line.climberId ?? '').localeCompare(b.line.climberId ?? ''),
    );
  const C = S.cols;
  const checklist: SheetRow[] = [
    {
      cells: [C.packed, C.section, C.category, C.climber, C.type, C.name, C.qty, C.unit, C.specs, C.notes, C.check, C.verified, C.carrier, C.critical],
      style: 'header',
    },
    ...bringing.map(({ line, type }) => {
      const text = typeText(type, m);
      return {
        cells: [
          line.packed,
          m.sections[type.section].title,
          m.domains[type.subDomain],
          line.climberId ? name(line.climberId) : m.common.team,
          text.label,
          line.name,
          line.qty,
          unitWord(type),
          attrText(line, type, m),
          line.notes,
          text.verify ?? '',
          type.verify ? line.verified : null,
          line.climberId ? '' : carrierText(trip, line, m),
          !!type.critical,
        ],
      };
    }),
  ];

  // ── Sheet 3: Shared load by carrier ────────────────────────────
  const team = bringing.filter((r) => !r.line.climberId);
  const carriers = [...climbers.map((c) => c.id as string), 'split', ''];
  const load: SheetRow[] = [{ cells: [C.carrier, C.type, C.name, C.qty, C.unit, C.packed], style: 'header' }];
  for (const cid of carriers) {
    for (const { line, type } of team.filter((r) => (r.line.carrier ?? '') === cid)) {
      load.push({ cells: [carrierText(trip, line, m), typeText(type, m).label, line.name, line.qty, unitWord(type), line.packed] });
    }
  }

  return {
    rtl: m.dir === 'rtl',
    sheets: [
      { name: S.trip, widths: [22, 34, 16, 13, 13], rows: overview },
      {
        name: S.checklist,
        widths: [9, 24, 24, 14, 30, 28, 7, 7, 16, 26, 32, 9, 14, 9],
        rows: checklist,
        freezeRows: 1,
        filterFromRow: 0,
      },
      { name: S.load, widths: [16, 30, 28, 7, 7, 9], rows: load, freezeRows: 1, filterFromRow: 0 },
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
