import { useEffect, useState } from 'react';
import type { GeoPoint } from '../domain/types';
import { useT } from '../i18n';
import { formatDate } from '../i18n/date';
import { fetchForecast, forecastWindow, gustLevel, rainLevel, weatherIcon, type DayWeather } from '../weather/forecast';

/** Asking once is enough: the forecast loads by itself afterwards. */
const CONSENT_KEY = 'middlemark.weather';

/** The answer for one request, so a newer request shows as loading until its own answer comes. */
type Load = { key: string } & ({ kind: 'error' } | { kind: 'done'; day: DayWeather });

/** Wind gusts and rain at the crag on the trip day, from Open-Meteo. */
export function WeatherPanel({ point, date }: { point: GeoPoint; date: string }) {
  const m = useT();
  const W = m.weather;
  const [on, setOn] = useState(() => localStorage.getItem(CONSENT_KEY) === '1');
  const [result, setResult] = useState<Load>();
  const [retry, setRetry] = useState(0);
  const win = forecastWindow(date);
  const ready = on && win.state === 'ok';
  const key = `${point.lat},${point.lng},${date},${retry}`;
  const load = result?.key === key ? result : { kind: 'loading' as const };

  useEffect(() => {
    if (!ready) return;
    const ctl = new AbortController();
    fetchForecast(point, date, ctl.signal).then(
      (day) => setResult({ key, kind: 'done', day }),
      (e) => !ctl.signal.aborted && (console.warn(e), setResult({ key, kind: 'error' })),
    );
    return () => ctl.abort();
  }, [ready, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const head = <h3 className="weather-title">🌦 {W.title(formatDate(date))}</h3>;
  if (win.state === 'past') return <div className="weather">{head}<p className="location-note">{W.past}</p></div>;
  if (win.state === 'far') return <div className="weather">{head}<p className="location-note">{W.far(formatDate(win.from!))}</p></div>;
  if (!on)
    return (
      <div className="weather">
        {head}
        <button onClick={() => (localStorage.setItem(CONSENT_KEY, '1'), setOn(true))}>{W.show}</button>
        <p className="location-note">{W.privacy}</p>
      </div>
    );
  if (load.kind === 'error')
    return (
      <div className="weather">
        {head}
        <p className="location-note">
          {W.failed} <button className="link-btn" onClick={() => setRetry((n) => n + 1)}>{W.retry}</button>
        </p>
      </div>
    );
  if (load.kind !== 'done') return <div className="weather">{head}<p className="location-note">{W.loading}</p></div>;

  const d = load.day;
  const gust = gustLevel(d.gustKmh);
  const rain = rainLevel(d.rainMm, d.rainChance);
  return (
    <div className="weather">
      {head}
      <div className="weather-sum">
        <span className={`wx ${gust}`}>
          💨 {W.gusts} <b>{W.kmh(d.gustKmh)}</b>
          <small>{W.wind(W.kmh(d.windKmh))}</small>
        </span>
        <span className={`wx ${rain}`}>
          💧 {W.rain} <b>{W.mm(d.rainMm)}</b>
          <small>{W.chance(d.rainChance)}</small>
        </span>
        <span className="wx">
          🌡 <b>{d.minC}°–{d.maxC}°</b>
        </span>
      </div>
      {(gust !== 'ok' || rain !== 'ok') && (
        <p className={`weather-warn ${gust === 'danger' || rain === 'danger' ? 'danger' : 'warn'}`}>
          ⚠ {[gust !== 'ok' && W.gustWarn[gust], rain !== 'ok' && W.rainWarn[rain]].filter(Boolean).join(' ')}
        </p>
      )}
      <div className="weather-hours" role="table" aria-label={W.hourly}>
        {d.hours.map((h) => (
          <div key={h.time} className="wx-hour" role="row">
            <span className="wx-time">{h.time}</span>
            <span aria-hidden>{weatherIcon(h.code)}</span>
            <span>{h.tempC}°</span>
            <span className={`wx-gust ${gustLevel(h.gustKmh)}`} title={W.wind(W.kmh(h.windKmh))}>
              <i style={{ transform: `rotate(${h.windFrom + 180}deg)` }} aria-hidden>
                ↑
              </i>
              {h.gustKmh}
            </span>
            <span className={`wx-rain ${rainLevel(h.rainMm, h.rainChance)}`}>{h.rainChance}%</span>
          </div>
        ))}
      </div>
      <p className="location-note">
        {W.daylight}. {W.legend} ·{' '}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>
      </p>
    </div>
  );
}
