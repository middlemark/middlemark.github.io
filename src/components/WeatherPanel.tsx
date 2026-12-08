import { useT } from '../i18n';
import { formatDate } from '../i18n/date';
import { useTripView } from '../state/tripContext';
import { allowWeather } from '../weather/useForecast';
import { gustLevel, rainLevel, weatherIcon } from '../weather/forecast';

/** Wind gusts and rain at the crag on the trip day, from Open-Meteo. */
export function WeatherPanel() {
  const m = useT();
  const W = m.weather;
  const { forecast, trip } = useTripView();
  if (forecast.kind === 'none') return null;

  const head = <h3 className="weather-title">🌦 {W.title(formatDate(trip.date))}</h3>;
  const note = (text: React.ReactNode) => (
    <div className="weather">
      {head}
      <p className="location-note">{text}</p>
    </div>
  );
  if (forecast.kind === 'past') return note(W.past);
  if (forecast.kind === 'far') return note(W.far(formatDate(forecast.from)));
  if (forecast.kind === 'off')
    return (
      <div className="weather">
        {head}
        <button onClick={allowWeather}>{W.show}</button>
        <p className="location-note">{W.privacy}</p>
      </div>
    );
  if (forecast.kind === 'error')
    return note(
      <>
        {W.failed} <button className="link-btn" onClick={forecast.retry}>{W.retry}</button>
      </>,
    );
  if (forecast.kind === 'loading') return note(W.loading);

  const d = forecast.day;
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
