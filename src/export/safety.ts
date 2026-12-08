import { tripDaylight } from '../engine/daylight';
import { formatDms, formatPoint, navLinks } from '../geo/parse';
import type { Messages } from '../i18n';
import { formatDate } from '../i18n/date';
import type { TripPlan } from '../domain/types';
import type { DayWeather } from '../weather/forecast';
import { hhmm } from '../weather/sun';
import { weatherText } from './weatherText';

export interface SafetyCard {
  title: string;
  /** Label and value rows; `href` makes the value a link. */
  rows: { label: string; value: string; href?: string; strong?: boolean }[];
  emergency: string[];
  advice: string;
}

/** What someone staying home needs: where, who, until when, and whom to call. */
export function safetyCard(trip: TripPlan, m: Messages, weather?: DayWeather): SafetyCard {
  const S = m.safety;
  const light = tripDaylight(trip);
  const { base, parking } = trip.location ?? {};
  const rows: SafetyCard['rows'] = [];
  const when = [formatDate(trip.date), light?.start !== undefined && S.start(hhmm(light.start))].filter(Boolean).join(' · ');
  rows.push({ label: S.when, value: when });
  if (light?.end !== undefined) rows.push({ label: S.back, value: hhmm(light.end), strong: true });
  else rows.push({ label: S.duration, value: m.trip.hours(trip.durationHours) });
  if (trip.crag.trim()) rows.push({ label: S.crag, value: trip.crag.trim() });
  rows.push({ label: S.who, value: trip.climbers.slice(0, trip.partySize).map((c) => c.name).join(', ') });
  if (base) {
    rows.push({ label: S.base, value: `${formatPoint(base)} · ${formatDms(base)}`, strong: true });
    rows.push({ label: S.baseMap, value: navLinks(base).google, href: navLinks(base).google });
  }
  if (parking) rows.push({ label: S.parking, value: formatPoint(parking), href: navLinks(parking).google });
  if (light) rows.push({ label: S.sun, value: S.sunTimes(hhmm(light.sunrise), hhmm(light.sunset)) });
  if (weather) rows.push({ label: S.weather, value: weatherText(weather, m).line });
  return { title: S.title(trip.name), rows, emergency: S.numbers, advice: base ? S.advice : S.adviceNoPoint };
}

/**
 * What the card says that matters to someone looking for you, in any language:
 * when it changes after the card was sent, the card should go out again. The forecast is left out.
 */
export function safetyFingerprint(trip: TripPlan): string {
  const { base, parking } = trip.location ?? {};
  return JSON.stringify([
    trip.date,
    trip.startTime ?? '',
    trip.durationHours,
    trip.crag.trim(),
    base ? [base.lat, base.lng] : null,
    parking ? [parking.lat, parking.lng] : null,
    trip.climbers.slice(0, trip.partySize).map((c) => c.name.trim()),
  ]);
}

export type SafetyGap = 'startTime' | 'base' | 'names';

/** Climber names still the defaults ("Climber 1", "מטפס/ת 1"). */
const DEFAULT_NAME = /^(Climber|מטפס\/ת) \d$/;

/** What the card is missing to be useful to rescuers. */
export function safetyGaps(trip: TripPlan): SafetyGap[] {
  const gaps: SafetyGap[] = [];
  if (!trip.startTime) gaps.push('startTime');
  if (!trip.location?.base) gaps.push('base');
  if (trip.climbers.slice(0, trip.partySize).some((c) => !c.name.trim() || DEFAULT_NAME.test(c.name.trim()))) gaps.push('names');
  return gaps;
}

/** The card as a message. */
export function safetyText(card: SafetyCard, m: Messages): string {
  return [
    `🆘 ${card.title}`,
    ...card.rows.map((r) => `${r.label}: ${r.value}`),
    '',
    `☎ ${m.safety.emergency}:`,
    ...card.emergency.map((n) => `  ${n}`),
    '',
    card.advice,
  ].join('\n');
}
