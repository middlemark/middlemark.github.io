import { safeUrl } from '../domain/links';
import type { DayWeather } from '../weather/forecast';
import { weatherText } from './weatherText';
import { formatDate } from '../i18n/date';
import { SUB_DOMAINS, type ChecklistLine, type EquipmentType, type GearLockerItem, type SectionId, type TripPlan } from '../domain/types';
import { analyze } from '../engine/rules';
import { formatDms, formatPoint, navLinks } from '../geo/parse';
import { attrText, carrierText, formatAlert, qtyText, typeText, type Messages } from '../i18n';

/** What the exports add when the app has it: the inventory and the forecast. */
export interface ExportExtras {
  items?: GearLockerItem[];
  weather?: DayWeather;
}

/** Plain-text trip summary for messaging apps / notes. */
/**
 * `items` is the inventory, so gear past its retire-by date is in the alerts; `weather` is the
 * trip day's forecast, when one was loaded.
 */
export function tripSummary(trip: TripPlan, types: Map<string, EquipmentType>, m: Messages, { items = [], weather }: ExportExtras = {}): string {
  const { rows, totals, readiness, alerts, climbers } = analyze(trip, types, items, weather);
  const out: string[] = [];
  out.push(`⛰ ${trip.name}${trip.crag ? ` — ${trip.crag}` : ''}`);
  out.push(
    [
      formatDate(trip.date),
      `${m.summary.climbers(trip.partySize)} (${climbers.map((c) => `${c.name}${c.role === 'leader' ? ' ★' : ''}`).join(', ')})`,
      m.trip.hours(trip.durationHours),
      m.bolting[trip.bolting],
      trip.maxRappelM ? m.print.maxRappel(trip.maxRappelM) : '',
    ]
      .filter(Boolean)
      .join(' · '),
  );
  out.push(m.summary.line(totals.waterL, totals.waterRequiredL, totals.kcal, readiness.overall));
  const { parking, base } = trip.location ?? {};
  if (parking) out.push(`🅿 ${m.summary.parking}: ${navLinks(parking).google}`);
  if (base) out.push(`▲ ${m.summary.base}: ${formatPoint(base)} (${formatDms(base)}) ${navLinks(base).google}`);
  for (const link of trip.links ?? []) {
    const href = safeUrl(link.url);
    if (href) out.push(`🔗 ${link.label?.trim() ? `${link.label.trim()}: ` : ''}${href}`);
  }
  if (weather) {
    const w = weatherText(weather, m);
    out.push(`🌦 ${m.weather.title(formatDate(trip.date))}: ${w.line}`, ...w.warnings.map((x) => `  ⚠ ${x}`));
  }
  if (alerts.length) {
    out.push('', m.summary.alerts);
    for (const a of alerts) {
      const icon = a.level === 'danger' ? '‼' : a.level === 'warning' ? '!' : 'i';
      out.push(`  ${icon} ${formatAlert(a, { m, trip, types }).title}`);
    }
  }

  const sections: SectionId[] = ['sport', 'multipitch', 'shared'];
  const domains = SUB_DOMAINS;
  for (const s of sections) {
    if (!trip.sections[s]) continue;
    out.push('', `== ${m.sections[s].title.toUpperCase()} ==`);
    for (const d of domains) {
      const inPanel = rows.filter((r) => r.type.section === s && r.type.subDomain === d && r.line.qty > 0);
      if (!inPanel.length) continue;
      out.push(`-- ${m.domains[d]}`);
      for (const r of inPanel.filter((r) => !r.line.climberId)) {
        out.push(lineText(r.line, r.type, m, `→ ${carrierText(trip, r.line, m)}`));
      }
      for (const c of climbers) {
        const mine = inPanel.filter((r) => r.line.climberId === c.id);
        if (!mine.length) continue;
        out.push(`  ${c.name}:`);
        for (const r of mine) out.push('  ' + lineText(r.line, r.type, m));
      }
    }
  }
  return out.join('\n');
}

function lineText(line: ChecklistLine, type: EquipmentType, m: Messages, suffix = ''): string {
  const box = line.packed ? '[x]' : '[ ]';
  const label = typeText(type, m).label;
  const name = line.name ? `${label}: ${line.name}` : label;
  const extra = [attrText(line, type, m), line.notes].filter(Boolean).join(' · ');
  return `  ${box} ${qtyText(line.qty, type, m)} ${name}${extra ? ` (${extra})` : ''}${suffix ? ` ${suffix}` : ''}`;
}
