import type { GeoPoint } from '../domain/types';

/**
 * Weather for a trip day from Open-Meteo (open-meteo.com): free, no key, callable from the
 * browser. Only the point and the date are sent, and only when the person asks for it.
 */
const API = 'https://api.open-meteo.com/v1/forecast';
/** Open-Meteo forecasts reach this many days ahead, today included. */
export const FORECAST_DAYS = 16;

export interface HourWeather {
  /** Local time at the crag, "HH:00". */
  time: string;
  tempC: number;
  rainMm: number;
  rainChance: number;
  windKmh: number;
  gustKmh: number;
  /** Where the wind comes from, degrees (0 = north). */
  windFrom: number;
  code: number;
}

export interface DayWeather {
  date: string;
  minC: number;
  maxC: number;
  /** Rain, wind and gusts below are for the daylight hours. */
  rainMm: number;
  rainChance: number;
  windKmh: number;
  gustKmh: number;
  /** Daylight hours (sunrise to sunset), or 06:00–20:00 when the sun times are missing. */
  hours: HourWeather[];
}

export type Level = 'ok' | 'warn' | 'danger';

/** Gusts that make climbing unpleasant (warn) or risky, especially on exposed rock (danger). */
export const gustLevel = (kmh: number): Level => (kmh >= 60 ? 'danger' : kmh >= 40 ? 'warn' : 'ok');
/** Rain that wets rock: likely (warn), or likely and heavy (danger). */
export const rainLevel = (mm: number, chance: number): Level => (chance >= 70 && mm >= 2 ? 'danger' : chance >= 40 || mm >= 0.5 ? 'warn' : 'ok');

/** Whether a forecast exists for the date yet: 'past', 'far' (more than 16 days ahead) or 'ok'. */
export function forecastWindow(date: string, today = new Date().toISOString().slice(0, 10)): { state: 'past' | 'far' | 'ok'; from?: string } {
  if (date < today) return { state: 'past' };
  const first = new Date(`${date}T00:00:00Z`);
  first.setUTCDate(first.getUTCDate() - (FORECAST_DAYS - 1));
  const from = first.toISOString().slice(0, 10);
  return from > today ? { state: 'far', from } : { state: 'ok' };
}

export function forecastUrl(point: GeoPoint, date: string): string {
  const q = new URLSearchParams({
    latitude: point.lat.toFixed(4),
    longitude: point.lng.toFixed(4),
    hourly: 'temperature_2m,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code',
    daily: 'temperature_2m_min,temperature_2m_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset',
    timezone: 'auto',
    start_date: date,
    end_date: date,
  });
  return `${API}?${q}`;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const round = (v: unknown) => Math.round(num(v));

/** Reads Open-Meteo's answer for one day. Throws when it isn't one. */
export function parseForecast(data: unknown, date: string): DayWeather {
  const d = data as { hourly?: Record<string, unknown[]>; daily?: Record<string, unknown[]> };
  const h = d?.hourly;
  const day = d?.daily;
  if (!h || !day || !Array.isArray(h.time) || !Array.isArray(day.time)) throw new Error('Not a forecast');
  const at = (k: string, i: number) => (Array.isArray(h[k]) ? h[k][i] : undefined);
  const hourOf = (t: unknown) => (typeof t === 'string' ? Number(t.slice(11, 13)) : NaN);
  const first = hourOf(day.sunrise?.[0]);
  const last = hourOf(day.sunset?.[0]);
  const [from, to] = Number.isFinite(first) && Number.isFinite(last) ? [first, last] : [6, 20];
  const hours = h.time
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => typeof t === 'string' && t.startsWith(date) && hourOf(t) >= from && hourOf(t) <= to)
    .map(({ t, i }) => ({
      time: (t as string).slice(11, 16),
      tempC: round(at('temperature_2m', i)),
      rainMm: Math.round(num(at('precipitation', i)) * 10) / 10,
      rainChance: round(at('precipitation_probability', i)),
      windKmh: round(at('wind_speed_10m', i)),
      gustKmh: round(at('wind_gusts_10m', i)),
      windFrom: round(at('wind_direction_10m', i)),
      code: round(at('weather_code', i)),
    }));
  // Wind and rain while climbing: over the daylight hours, so they match the hourly strip.
  // Temperatures cover the whole day, since the night low matters for sleeping out.
  const max = (k: keyof HourWeather, whole: unknown) => (hours.length ? Math.max(...hours.map((x) => x[k] as number)) : round(whole));
  return {
    date,
    minC: round(day.temperature_2m_min?.[0]),
    maxC: round(day.temperature_2m_max?.[0]),
    rainMm: Math.round((hours.length ? hours.reduce((t, x) => t + x.rainMm, 0) : num(day.precipitation_sum?.[0])) * 10) / 10,
    rainChance: max('rainChance', day.precipitation_probability_max?.[0]),
    windKmh: max('windKmh', day.wind_speed_10m_max?.[0]),
    gustKmh: max('gustKmh', day.wind_gusts_10m_max?.[0]),
    hours,
  };
}

const cache = new Map<string, DayWeather>();

export async function fetchForecast(point: GeoPoint, date: string, signal?: AbortSignal): Promise<DayWeather> {
  const url = forecastUrl(point, date);
  const hit = cache.get(url);
  if (hit) return hit;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Forecast failed: ${res.status}`);
  const day = parseForecast(await res.json(), date);
  cache.set(url, day);
  return day;
}

/** A small picture for a WMO weather code. */
export function weatherIcon(code: number): string {
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code === 45 || code === 48) return '🌫️';
  if (code >= 95) return '⛈️';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return '❄️';
  if (code >= 80) return '🌦️';
  if (code >= 51) return '🌧️';
  return '☁️';
}
