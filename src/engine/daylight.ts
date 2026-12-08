import type { TripPlan } from '../domain/types';
import { localMinutes, sunTimes } from '../weather/sun';

export interface Daylight {
  /** Minutes after local midnight. */
  sunrise: number;
  sunset: number;
  /** When the trip starts and ends, if it has a start time. */
  start?: number;
  end?: number;
  /** Why the trip needs light: it ends after sunset, starts before sunrise, or outlasts the daylight. */
  dark?: 'afterSunset' | 'beforeSunrise' | 'longerThanDay';
}

const minutes = (time: string | undefined) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
};

/**
 * The trip day's daylight at the crag (base, else parking), in this device's time zone, and whether
 * the trip runs into the dark. Undefined without a date and a point.
 */
export function tripDaylight(trip: TripPlan): Daylight | undefined {
  const point = trip.location?.base ?? trip.location?.parking;
  if (!point || !trip.date) return undefined;
  const sun = sunTimes(point, trip.date);
  if (!sun) return undefined;
  const sunrise = localMinutes(sun.sunrise);
  const sunset = localMinutes(sun.sunset);
  const start = minutes(trip.startTime);
  const hours = trip.durationHours > 0 ? trip.durationHours * 60 : 0;
  const end = start !== undefined ? start + hours : undefined;
  const dark =
    start !== undefined && start < sunrise
      ? 'beforeSunrise'
      : end !== undefined && end > sunset
        ? 'afterSunset'
        : start === undefined && hours > sunset - sunrise
          ? 'longerThanDay'
          : undefined;
  return { sunrise, sunset, start, end, dark };
}
