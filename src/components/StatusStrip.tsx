import { useState } from 'react';
import { SUB_DOMAINS, type ViewFilter } from '../domain/types';
import { useT } from '../i18n';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { AlertList } from './AlertList';

const FILTERS: ViewFilter[] = ['all', ...SUB_DOMAINS];

export function StatusStrip() {
  const { trip, analysis } = useTripView();
  const { filter, setFilter } = useUI();
  const m = useT();
  const S = m.status;
  const [alertsOpen, setAlertsOpen] = useState(false);
  const { totals, readiness, alerts } = analysis;
  const worst = alerts.some((a) => a.level === 'danger') ? 'danger' : alerts.some((a) => a.level === 'warning') ? 'warning' : 'info';
  const waterShort = totals.waterL < totals.waterRequiredL;

  return (
    <div className="status-strip">
      <div className="status-row">
        <Meter pct={readiness.overall} label={`${readiness.done}/${readiness.total}`} />
        <div className="stats">
          <span className={`stat ${waterShort ? 'warn' : ''}`} title={S.waterTitle}>
            <i aria-hidden="true">💧</i>
            <bdi dir="ltr">
              <b>{totals.waterL}</b>/{totals.waterRequiredL}
            </bdi>{' '}
            {m.units.liters.short}
          </span>
          <span className="stat" title={S.foodTitle}>
            <i aria-hidden="true">🍫</i>
            <b>{totals.kcal.toLocaleString(m.numberLocale)}</b> {m.units.kcal.short}
          </span>
          <span className="stat" title={S.ropeTitle}>
            <i aria-hidden="true">🪢</i>
            <b>{totals.ropeLengthM || '—'}</b> {m.attrs.lengthM.unit}
            {trip.maxRappelM ? ` · ${S.rap(trip.maxRappelM)}` : ''}
          </span>
        </div>
        <button
          className={`alert-chip ${alerts.length ? worst : 'clear'}`}
          aria-expanded={alertsOpen}
          onClick={() => setAlertsOpen(!alertsOpen)}
          disabled={!alerts.length}
        >
          {alerts.length ? (
            <>
              <span className="dot" aria-hidden="true" />
              {S.alerts(alerts.length)} <span aria-hidden="true">{alertsOpen ? '▴' : '▾'}</span>
            </>
          ) : (
            S.noAlerts
          )}
        </button>
        <div className="segmented filter" role="radiogroup" aria-label={S.filter}>
          {FILTERS.map((f) => (
            <button key={f} role="radio" aria-checked={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
              {S.filters[f]}
            </button>
          ))}
        </div>
      </div>
      {alertsOpen && alerts.length > 0 && <AlertList onNavigate={() => setAlertsOpen(false)} />}
    </div>
  );
}

export function Meter({ pct, label, small }: { pct: number; label?: string; small?: boolean }) {
  const m = useT();
  const tone = pct >= 100 ? 'full' : pct >= 60 ? 'mid' : 'low';
  return (
    <div
      className={`meter ${small ? 'small' : ''} ${tone}`}
      role="meter"
      aria-label={m.status.readiness}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span className="meter-pct" dir="ltr">
        {pct}%
      </span>
      <div className="meter-track">
        <div className="meter-fill" style={{ width: `${pct}%` }} />
      </div>
      {label && (
        <span className="meter-label" dir="ltr">
          {label}
        </span>
      )}
    </div>
  );
}
