import {
  SECTION_META,
  SUBDOMAIN_META,
  UNIT_META,
  type ChecklistLine,
  type EquipmentType,
  type SectionId,
  type SubDomain,
  type TripPlan,
} from '../domain/types';
import { analyze } from '../engine/rules';

export function formatQty(line: ChecklistLine, type: EquipmentType): string {
  if (type.unit === 'count') return `${line.qty}×`;
  return `${line.qty} ${UNIT_META[type.unit].short}`;
}

export function attrText(line: ChecklistLine, type: EquipmentType): string {
  return (type.attrs ?? [])
    .filter((a) => line.attrs[a.key])
    .map((a) => `${line.attrs[a.key]}${a.unit ?? ''}`)
    .join(' · ');
}

export function carrierText(trip: TripPlan, line: ChecklistLine): string {
  if (line.carrier === 'split') return 'split load';
  if (!line.carrier) return 'UNASSIGNED';
  return trip.climbers.find((c) => c.id === line.carrier)?.name ?? line.carrier;
}

/** Plain-text trip summary for messaging apps / notes. */
export function tripSummary(trip: TripPlan, types: Map<string, EquipmentType>): string {
  const { rows, totals, readiness, alerts, climbers } = analyze(trip, types);
  const out: string[] = [];
  out.push(`⛰ ${trip.name}${trip.crag ? ` — ${trip.crag}` : ''}`);
  out.push(
    `${trip.date} · ${trip.partySize} climbers (${climbers.map((c) => `${c.name}${c.role === 'leader' ? ' ★' : ''}`).join(', ')}) · ${trip.durationHours} h · ${trip.bolting}` +
      (trip.maxRappelM ? ` · max rappel ${trip.maxRappelM} m` : ''),
  );
  out.push(`Water ${totals.waterL}/${totals.waterRequiredL} L · Food ${totals.kcal} kcal · Ready ${readiness.overall}%`);
  if (alerts.length) {
    out.push('', 'ALERTS');
    for (const a of alerts) out.push(`  ${a.level === 'danger' ? '‼' : a.level === 'warning' ? '!' : 'i'} ${a.title}`);
  }

  const sections: SectionId[] = ['sport', 'multipitch', 'shared'];
  const domains: SubDomain[] = ['climbing', 'outdoor'];
  for (const s of sections) {
    if (!trip.sections[s]) continue;
    out.push('', `== ${SECTION_META[s].title.toUpperCase()} ==`);
    for (const d of domains) {
      const inPanel = rows.filter((r) => r.type.section === s && r.type.subDomain === d && r.line.qty > 0);
      if (!inPanel.length) continue;
      out.push(`-- ${SUBDOMAIN_META[d]}`);
      const team = inPanel.filter((r) => !r.line.climberId);
      for (const r of team) out.push(lineText(r.line, r.type, `→ ${carrierText(trip, r.line)}`));
      for (const c of climbers) {
        const mine = inPanel.filter((r) => r.line.climberId === c.id);
        if (!mine.length) continue;
        out.push(`  ${c.name}:`);
        for (const r of mine) out.push('  ' + lineText(r.line, r.type));
      }
    }
  }
  return out.join('\n');
}

function lineText(line: ChecklistLine, type: EquipmentType, suffix = ''): string {
  const box = line.packed ? '[x]' : '[ ]';
  const name = line.name ? `${type.label}: ${line.name}` : type.label;
  const extra = [attrText(line, type), line.notes].filter(Boolean).join(' · ');
  return `  ${box} ${formatQty(line, type)} ${name}${extra ? ` (${extra})` : ''}${suffix ? ` ${suffix}` : ''}`;
}
