import { hhmm } from '../weather/sun';
import { createContext, useContext } from 'react';
import type { ChecklistLine, EquipmentType, TripPlan } from '../domain/types';
import type { Alert } from '../engine/rules';
import { LITERS_PER_PERSON_HOUR, HOT_WATER_FACTOR } from '../engine/rules';
import { en, type Messages } from './en';
import { he } from './he';

export type { Messages } from './en';
export type Locale = 'he' | 'en';

export const MESSAGES: Record<Locale, Messages> = { he, en };
export const LOCALES: { id: Locale; label: string }[] = [
  { id: 'he', label: 'עב' },
  { id: 'en', label: 'EN' },
];

const STORAGE_KEY = 'middlemark.locale';

/** Saved choice; Hebrew by default. */
export function loadLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'he' || saved === 'en') return saved;
  } catch {
    /* storage unavailable */
  }
  return 'he';
}

export function saveLocale(locale: Locale): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    /* storage unavailable */
  }
}

export const I18nContext = createContext<{ locale: Locale; m: Messages; setLocale: (l: Locale) => void } | null>(null);

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('I18nContext missing');
  return ctx;
}

/** Shorthand: the current messages. */
export function useT(): Messages {
  return useI18n().m;
}

// ── Equipment text ───────────────────────────────────────────────

/** Label, check and hint for a type: built-ins are translated, custom types show what the user typed. */
export function typeText(type: EquipmentType, m: Messages): { label: string; verify?: string; hint?: string } {
  const t = type.builtin ? m.types[type.id] : undefined;
  return {
    label: t?.label ?? type.label,
    verify: type.verify ? (t?.verify ?? type.verify) : undefined,
    hint: t?.hint ?? type.hint,
  };
}

export function qtyText(qty: number, type: EquipmentType, m: Messages): string {
  return type.unit === 'count' ? `×${qty}` : `${qty} ${m.units[type.unit].short}`;
}

export function attrText(line: ChecklistLine, type: EquipmentType, m: Messages): string {
  return (type.attrs ?? [])
    .filter((a) => line.attrs[a.key])
    .map((a) => `${line.attrs[a.key]}${m.attrs[a.key]?.unit ?? a.unit ?? ''}`)
    .join(' · ');
}

export function attrLabel(key: string, fallback: string, m: Messages): { label: string; unit?: string } {
  return m.attrs[key] ?? { label: fallback };
}

export function carrierText(trip: TripPlan, line: ChecklistLine, m: Messages): string {
  if (line.carrier === 'split') return m.carrier.splitShort;
  if (!line.carrier) return m.carrier.unassigned;
  return trip.climbers.find((c) => c.id === line.carrier)?.name ?? line.carrier;
}

// ── Alerts ───────────────────────────────────────────────────────

export interface AlertText {
  title: string;
  detail: string;
  fixLabel?: string;
}

/** Word an engine alert in the current language. */
export function formatAlert(
  alert: Alert,
  ctx: { m: Messages; trip: TripPlan; types: Map<string, EquipmentType> },
): AlertText {
  const { m, trip, types } = ctx;
  const lines = (alert.lineIds ?? [])
    .map((id) => trip.lines.find((l) => l.id === id))
    .filter((l): l is ChecklistLine => !!l);
  const itemName = (l: ChecklistLine) => {
    const type = types.get(l.typeId);
    const label = l.name || (type ? typeText(type, m).label : '');
    const who = l.climberId ? trip.climbers.find((c) => c.id === l.climberId)?.name : undefined;
    return who ? `${label} (${who})` : label;
  };
  const d = alert.data;

  switch (d.kind) {
    case 'critical-gates':
      return {
        title: m.alerts.criticalGates(lines.length),
        detail: lines
          .map((l) => {
            const type = types.get(l.typeId);
            return `${itemName(l)}: ${type ? typeText(type, m).verify : ''}`;
          })
          .join(' · '),
      };
    case 'rappel-no-rope':
      return {
        title: m.alerts.noRope,
        detail: d.off ? m.alerts.noRopeOff(d.rappelM, m.sections[d.section].title) : m.alerts.noRopeOn(d.rappelM),
        fixLabel: alert.fix ? m.alerts.fixEnable : undefined,
      };
    case 'rappel-rope-unknown':
      return { title: m.alerts.ropeUnknown, detail: m.alerts.ropeUnknownDetail(d.rappelM) };
    case 'rappel-tag-line':
      return {
        title: m.alerts.tagLine,
        detail: m.alerts.tagLineDetail(d.rappelM, d.ropeM / 2, d.ropeM),
        fixLabel: alert.fix ? m.alerts.fixTagLine : undefined,
      };
    case 'hydration': {
      const short = Math.round((d.needL - d.haveL) * 100) / 100;
      return {
        title: m.alerts.hydration(short),
        detail:
          m.alerts.hydrationDetail(d.haveL, d.needL, LITERS_PER_PERSON_HOUR, d.party, d.hours) +
          (d.hotC !== undefined ? ` ${m.alerts.hydrationHot(d.hotC, HOT_WATER_FACTOR)}` : ''),
        fixLabel: m.alerts.fixAddWater,
      };
    }
    case 'anchor-lockers':
      return {
        title: m.alerts.lockers(d.party, d.need - d.have),
        detail: m.alerts.lockersDetail(d.have, d.need),
        fixLabel: m.alerts.fixSetTo(d.need),
      };
    case 'carriers':
      return { title: m.alerts.carriers(lines.length), detail: lines.map(itemName).join(', ') };
    case 'rack':
      return { title: m.alerts.rack(m.bolting[d.style]), detail: m.alerts.rackDetail };
    case 'daylight':
      return {
        title: m.alerts.daylight(d.why, hhmm(d.why === 'beforeSunrise' ? d.sunrise : d.why === 'afterSunset' ? d.sunset : d.sunset - d.sunrise)),
        detail: d.end !== undefined ? m.alerts.daylightDetail(hhmm(d.end)) : m.alerts.daylightZone,
      };
    case 'retired-gear':
      return { title: m.alerts.retiredGear(lines.length), detail: lines.map(itemName).join(' · ') };
    case 'climber-kit': {
      const name = trip.climbers.find((c) => c.id === d.climberId)?.name ?? '';
      return {
        title: m.alerts.climberKit(name, d.missing.length),
        detail: m.alerts.climberKitDetail(d.missing.map((n) => m.kit.needs[n] ?? n).join(', ')),
        fixLabel: m.alerts.fixAddMissing,
      };
    }
  }
}

// ── Default names follow the language ────────────────────────────

/**
 * Rewrite default text (seed item names, "Climber N", default trip names) from
 * any language into `target`. Text the user typed is left untouched.
 */
export function relocalizeTrip(trip: TripPlan, target: Locale): TripPlan {
  const to = MESSAGES[target];
  const seedMap = new Map<string, string>();
  const tripNames = new Map<string, string>();
  for (const from of Object.values(MESSAGES)) {
    for (const [key, value] of Object.entries(from.seeds)) seedMap.set(value, to.seeds[key] ?? key);
    tripNames.set(from.defaults.firstTrip, to.defaults.firstTrip);
    tripNames.set(from.defaults.newTrip, to.defaults.newTrip);
  }
  const climberDefault = (name: string, n: number) =>
    Object.values(MESSAGES).some((from) => from.defaults.climber(n) === name) ? to.defaults.climber(n) : name;

  let changed = false;
  const lines = trip.lines.map((l) => {
    const next = seedMap.get(l.name);
    if (next === undefined || next === l.name) return l;
    changed = true;
    return { ...l, name: next };
  });
  const climbers = trip.climbers.map((c, i) => {
    const name = climberDefault(c.name, i + 1);
    if (name === c.name) return c;
    changed = true;
    return { ...c, name };
  });
  const tripName = tripNames.get(trip.name) ?? trip.name;
  if (tripName !== trip.name) changed = true;
  return changed ? { ...trip, name: tripName, lines, climbers } : trip;
}
