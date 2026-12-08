import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { TripPlan } from '../domain/types';
import { fetchForecast, forecastWindow, type DayWeather } from './forecast';

/** Asking once is enough: forecasts load by themselves afterwards. */
const CONSENT_KEY = 'middlemark.weather';
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
const consented = () => localStorage.getItem(CONSENT_KEY) === '1';

/** The user agreed to send crag points and dates to Open-Meteo. */
export function allowWeather(): void {
  localStorage.setItem(CONSENT_KEY, '1');
  listeners.forEach((f) => f());
}

export type ForecastState =
  | { kind: 'none' } // no date or no point
  | { kind: 'past' }
  | { kind: 'far'; from: string }
  | { kind: 'off' } // not allowed yet
  | { kind: 'loading' }
  | { kind: 'error'; retry: () => void }
  | { kind: 'done'; day: DayWeather };

/** The forecast for a trip's day at its crag (base, else parking), once the user allowed it. */
export function useTripForecast(trip: TripPlan): ForecastState {
  const on = useSyncExternalStore(subscribe, consented);
  const point = trip.location?.base ?? trip.location?.parking;
  const date = trip.date;
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; day?: DayWeather }>();
  const win = date ? forecastWindow(date) : undefined;
  const key = point && date ? `${point.lat},${point.lng},${date},${retry}` : '';
  const ready = on && !!key && win?.state === 'ok';

  useEffect(() => {
    if (!ready || !point) return;
    const ctl = new AbortController();
    fetchForecast(point, date, ctl.signal).then(
      (day) => setResult({ key, day }),
      (e) => !ctl.signal.aborted && (console.warn(e), setResult({ key })),
    );
    return () => ctl.abort();
  }, [ready, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const kind = !point || !date || !win ? 'none' : win.state !== 'ok' ? win.state : !on ? 'off' : result?.key !== key ? 'loading' : result.day ? 'done' : 'error';
  const day = kind === 'done' ? result?.day : undefined;
  const from = win?.from;
  // Stable while nothing changes: the trip view and its analysis depend on it.
  return useMemo<ForecastState>(() => {
    if (kind === 'far') return { kind, from: from! };
    if (kind === 'done') return { kind, day: day! };
    if (kind === 'error') return { kind, retry: () => setRetry((n) => n + 1) };
    return { kind };
  }, [kind, day, from]);
}
