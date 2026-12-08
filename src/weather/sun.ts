import type { GeoPoint } from '../domain/types';

/**
 * Sunrise and sunset from the sunrise equation, at sea level (a few minutes earlier/later on high
 * ground): computed on the device, so the daylight check needs no network and works for any date.
 */
const rad = Math.PI / 180;
const J2000 = 2451545;
const julian = (ms: number) => ms / 86400000 + 2440587.5;
const fromJulian = (j: number) => (j - 2440587.5) * 86400000;

/** UTC times of sunrise and sunset on a local date (yyyy-mm-dd); null in polar day or night. */
export function sunTimes(point: GeoPoint, date: string): { sunrise: number; sunset: number } | null {
  const [y, m, d] = date.split('-').map(Number);
  // Days since J2000, counted from the date's midnight UTC.
  const n = Math.ceil(julian(Date.UTC(y, m - 1, d)) - J2000 + 0.0008);
  const meanNoon = n - point.lng / 360;
  const M = (357.5291 + 0.98560028 * meanNoon) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const transit = J2000 + meanNoon + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * lambda * rad);
  const sinDec = Math.sin(lambda * rad) * Math.sin(23.4397 * rad);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.sin(-0.833 * rad) - Math.sin(point.lat * rad) * sinDec) / (Math.cos(point.lat * rad) * cosDec);
  if (cosH < -1 || cosH > 1) return null;
  const h = Math.acos(cosH) / rad / 360;
  return { sunrise: fromJulian(transit - h), sunset: fromJulian(transit + h) };
}

/** Minutes after local midnight (this device's time zone). */
export const localMinutes = (ms: number) => {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
};

export const hhmm = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
