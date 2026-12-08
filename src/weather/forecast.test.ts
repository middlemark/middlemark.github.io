import { describe, expect, it } from 'vitest';
import { forecastUrl, forecastWindow, gustLevel, parseForecast, rainLevel } from './forecast';
import { createTrip, typeIndex } from '../engine/allocation';
import { tripSummary } from '../export/summary';
import { buildTripWorkbook } from '../export/workbook';
import { en } from '../i18n/en';

const sample = {
  daily: {
    time: ['2026-12-12'],
    temperature_2m_min: [8.2],
    temperature_2m_max: [17.6],
    precipitation_sum: [3.44],
    precipitation_probability_max: [80],
    wind_speed_10m_max: [28.1],
    wind_gusts_10m_max: [61.9],
    sunrise: ['2026-12-12T06:24'],
    sunset: ['2026-12-12T16:39'],
  },
  hourly: {
    time: Array.from({ length: 24 }, (_, h) => `2026-12-12T${String(h).padStart(2, '0')}:00`),
    temperature_2m: Array(24).fill(12.4),
    precipitation: Array(24).fill(0.14),
    precipitation_probability: Array(24).fill(55),
    wind_speed_10m: Array(24).fill(20),
    wind_gusts_10m: Array(24).fill(44.6),
    wind_direction_10m: Array(24).fill(270),
    weather_code: Array(24).fill(61),
  },
};

describe('weather forecast', () => {
  it('reads the day and its daylight hours', () => {
    const day = parseForecast(sample, '2026-12-12');
    // Wind and rain over the 11 daylight hours; temperatures for the whole day.
    expect(day).toMatchObject({ minC: 8, maxC: 18, rainMm: 1.1, rainChance: 55, windKmh: 20, gustKmh: 45 });
    expect(day.hours.map((h) => h.time)).toEqual(['06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00']);
    expect(day.hours[0]).toMatchObject({ tempC: 12, rainMm: 0.1, rainChance: 55, gustKmh: 45, windFrom: 270, code: 61 });
    expect(() => parseForecast({ error: true }, '2026-12-12')).toThrow();
  });

  it('asks for one day at the point, in local time', () => {
    const url = new URL(forecastUrl({ lat: 31.83401, lng: 35.301564 }, '2026-12-12'));
    expect(url.searchParams.get('latitude')).toBe('31.8340');
    expect(url.searchParams.get('start_date')).toBe('2026-12-12');
    expect(url.searchParams.get('end_date')).toBe('2026-12-12');
    expect(url.searchParams.get('timezone')).toBe('auto');
  });

  it('knows when a forecast exists', () => {
    expect(forecastWindow('2026-12-01', '2026-12-08')).toEqual({ state: 'past' });
    expect(forecastWindow('2026-12-23', '2026-12-08')).toEqual({ state: 'ok' });
    expect(forecastWindow('2026-12-24', '2026-12-08')).toEqual({ state: 'far', from: '2026-12-09' });
  });

  it('rates gusts and rain', () => {
    expect([gustLevel(30), gustLevel(45), gustLevel(70)]).toEqual(['ok', 'warn', 'danger']);
    expect([rainLevel(0, 10), rainLevel(0.2, 50), rainLevel(4, 80)]).toEqual(['ok', 'warn', 'danger']);
  });
});

describe('weather in exports', () => {
  const lib = { items: [], customTypes: [], crags: [] };
  const trip = { ...createTrip(lib), date: '2026-12-12' };
  const types = typeIndex(trip, lib);
  const weather = parseForecast(sample, '2026-12-12');

  it('adds the forecast and its warnings to the summary and the spreadsheet', () => {
    const text = tripSummary(trip, types, en, { weather });
    expect(text).toContain('Gusts 45 km/h');
    expect(text).toContain(en.weather.gustWarn.warn);
    expect(tripSummary(trip, types, en)).not.toContain('Gusts');
    expect(JSON.stringify(buildTripWorkbook(trip, types, en, { weather }).sheets[0].rows)).toContain('Rain 1.1 mm');
  });
});
