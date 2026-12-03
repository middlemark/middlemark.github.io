import { useState } from 'react';
import type { ViewFilter } from '../domain/types';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { AlertList } from './AlertList';

const FILTERS: { id: ViewFilter; label: string }[] = [
  { id: 'all', label: 'All gear' },
  { id: 'climbing', label: 'Climbing' },
  { id: 'outdoor', label: 'Outdoor' },
];

export function StatusStrip() {
  const { trip, analysis } = useTripView();
  const { filter, setFilter } = useUI();
  const [alertsOpen, setAlertsOpen] = useState(false);
  const { totals, readiness, alerts } = analysis;
  const worst = alerts.some((a) => a.level === 'danger') ? 'danger' : alerts.some((a) => a.level === 'warning') ? 'warning' : 'info';
  const waterShort = totals.waterL < totals.waterRequiredL;

  return (
    <div className="status-strip">
      <div className="status-row">
        <Meter pct={readiness.overall} label={`${readiness.done}/${readiness.total}`} />
        <div className="stats">
          <span className={`stat ${waterShort ? 'warn' : ''}`} title="Water planned / needed (0.5 L per person per hour)">
            <i aria-hidden="true">💧</i>
            <b>{totals.waterL}</b>/{totals.waterRequiredL} L
          </span>
          <span className="stat" title="Food planned">
            <i aria-hidden="true">🍫</i>
            <b>{totals.kcal.toLocaleString()}</b> kcal
          </span>
          <span className="stat" title="Rope length · max rappel">
            <i aria-hidden="true">🪢</i>
            <b>{totals.ropeLengthM || '—'}</b> m{trip.maxRappelM ? ` · rap ${trip.maxRappelM} m` : ''}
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
              {alerts.length} alert{alerts.length > 1 ? 's' : ''} <span aria-hidden="true">{alertsOpen ? '▴' : '▾'}</span>
            </>
          ) : (
            '✓ No alerts'
          )}
        </button>
        <div className="segmented filter" role="radiogroup" aria-label="View filter">
          {FILTERS.map((f) => (
            <button key={f.id} role="radio" aria-checked={filter === f.id} className={filter === f.id ? 'on' : ''} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {alertsOpen && alerts.length > 0 && <AlertList onNavigate={() => setAlertsOpen(false)} />}
    </div>
  );
}

export function Meter({ pct, label, small }: { pct: number; label?: string; small?: boolean }) {
  const tone = pct >= 100 ? 'full' : pct >= 60 ? 'mid' : 'low';
  return (
    <div className={`meter ${small ? 'small' : ''} ${tone}`} role="meter" aria-label="Readiness" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <span className="meter-pct">{pct}%</span>
      <div className="meter-track">
        <div className="meter-fill" style={{ width: `${pct}%` }} />
      </div>
      {label && <span className="meter-label">{label}</span>}
    </div>
  );
}
