import type { Messages } from '../i18n';
import { gustLevel, rainLevel, type DayWeather } from '../weather/forecast';

/** The day's forecast as one line, plus its warnings, for the summary, spreadsheet and print. */
export function weatherText(day: DayWeather, m: Messages): { line: string; warnings: string[] } {
  const W = m.weather;
  const gust = gustLevel(day.gustKmh);
  const rain = rainLevel(day.rainMm, day.rainChance);
  return {
    line: [
      `${W.gusts} ${W.kmh(day.gustKmh)} (${W.wind(W.kmh(day.windKmh))})`,
      `${W.rain} ${W.mm(day.rainMm)} (${W.chance(day.rainChance)})`,
      `${day.minC}°–${day.maxC}°`,
    ].join(' · '),
    warnings: [gust !== 'ok' ? W.gustWarn[gust] : '', rain !== 'ok' ? W.rainWarn[rain] : ''].filter(Boolean),
  };
}
