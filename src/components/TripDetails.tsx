import { balanceCarriers, computeLoads, kg } from '../engine/weight';
import { tripDaylight } from '../engine/daylight';
import { hhmm } from '../weather/sun';
import type { ClimberId } from '../domain/types';
import { useUI } from '../state/uiContext';
import { DateField } from './DateField';
import { formatDate } from '../i18n/date';
import type { BoltingStyle, PartySize, Role } from '../domain/types';
import { useStore, type TripMeta } from '../state/store';
import { useT } from '../i18n';
import { useTripView } from '../state/tripContext';
import { Meter } from './StatusStrip';
import { TripLinks } from './TripLinks';
import { KitBadge } from './KitBadge';
import { initials } from './initials';

/** Trip configuration: metadata, party size and climber profiles. */
export function TripDetails() {
  const { me, setMe } = useUI();
  const { dispatch } = useStore();
  const { trip, analysis } = useTripView();
  const light = tripDaylight(trip);
  const m = useT();
  const T = m.trip;
  const meta = (patch: TripMeta) => dispatch({ type: 'trip/meta', patch });
  const n = (v: string) => Math.max(0, parseFloat(v) || 0);
  const summary = [trip.crag || T.noCrag, formatDate(trip.date), T.climbers(trip.partySize), T.hours(trip.durationHours)].join(' · ');

  return (
    <details className="card trip-details" open>
      <summary>
        <span className="trip-title">{trip.name || m.defaults.untitled}</span>
        <span className="trip-summary">{summary}</span>
        <span className="chev" aria-hidden="true" />
      </summary>

      <div className="trip-grid">
        <label className="field span-2">
          <span>{T.name}</span>
          <input value={trip.name} onChange={(e) => meta({ name: e.target.value })} />
        </label>
        <label className="field">
          <span>{T.date}</span>
          <DateField value={trip.date} onChange={(date) => meta({ date })} />
        </label>
        <label className="field">
          <span>{T.startTime}</span>
          <input id="trip-start-time" type="time" value={trip.startTime ?? ''} onChange={(e) => meta({ startTime: e.target.value || undefined })} />
        </label>
        <label className="field">
          <span>{T.duration}</span>
          <input type="number" min={0} step={0.5} value={trip.durationHours} onChange={(e) => meta({ durationHours: n(e.target.value) })} />
        </label>
        <label className="field">
          <span>{T.maxRappel}</span>
          <input type="number" min={0} step={1} value={trip.maxRappelM} onChange={(e) => meta({ maxRappelM: n(e.target.value) })} />
        </label>
        <label className="field">
          <span>{T.bolting}</span>
          <select value={trip.bolting} onChange={(e) => meta({ bolting: e.target.value as BoltingStyle })}>
            <option value="bolted">{m.bolting.bolted}</option>
            <option value="mixed">{m.bolting.mixed}</option>
            <option value="trad">{m.bolting.trad}</option>
          </select>
        </label>
      </div>
      {light && (
        <p className={`sun-line ${light.dark ? 'dark' : ''}`}>
          {T.sunLine(hhmm(light.sunrise), hhmm(light.sunset), hhmm(light.sunset - light.sunrise))}
          {light.end !== undefined && ` · ${T.until(hhmm(light.end))}`}
          {light.dark && ` · 🔦 ${T.needsHeadlamp}`}
        </p>
      )}

      <TripLinks />

      <div className="party" id="trip-party">
        <div className="field">
          <span>{T.party}</span>
          <div className="segmented" role="radiogroup" aria-label={T.partySize}>
            {([2, 3] as PartySize[]).map((s) => (
              <button
                key={s}
                role="radio"
                aria-checked={trip.partySize === s}
                className={trip.partySize === s ? 'on' : ''}
                onClick={() => dispatch({ type: 'trip/partySize', size: s })}
              >
                {T.climbers(s)}
              </button>
            ))}
          </div>
        </div>
        {analysis.climbers.map((c, i) => {
          const r = analysis.readiness.byClimber[c.id];
          return (
            <div className={`climber-chip ${me === c.id ? 'me' : ''}`} key={c.id}>
              <span className={`avatar a${i}`} aria-hidden="true">
                {initials(c.name, i)}
              </span>
              <div className="climber-fields">
                <input
                  aria-label={T.climberName(i + 1)}
                  value={c.name}
                  onChange={(e) => dispatch({ type: 'climber/update', id: c.id, patch: { name: e.target.value } })}
                />
                <select
                  aria-label={T.climberRole(i + 1)}
                  value={c.role}
                  onChange={(e) => dispatch({ type: 'climber/update', id: c.id, patch: { role: e.target.value as Role } })}
                >
                  <option value="leader">{m.roles.leader}</option>
                  <option value="second">{m.roles.second}</option>
                </select>
              </div>
              <div className="climber-status">
                <Meter pct={r.pct} small />
                <KitBadge climber={c} />
                <button className={`me-toggle ${me === c.id ? 'on' : ''}`} aria-pressed={me === c.id} onClick={() => setMe(me === c.id ? undefined : (c.id as ClimberId))}>
                  {me === c.id ? `✓ ${m.me.me}` : m.me.thisIsMe}
                </button>
              </div>
            </div>
          );
        })}
        <LoadLine />
        <label className="check me-planner">
          <input type="checkbox" checked={me === 'none'} onChange={(e) => setMe(e.target.checked ? 'none' : undefined)} />
          {m.me.plannerOnly}
        </label>
      </div>
    </details>
  );
}

/** Each climber's estimated load, and a fairer split of the team gear one person carries. */
function LoadLine() {
  const { dispatch } = useStore();
  const { trip, analysis, library } = useTripView();
  const { toast } = useUI();
  const m = useT();
  const L = m.load;
  const loads = computeLoads(trip, analysis.rows, library.items);
  const changes = balanceCarriers(trip, analysis.rows, library.items);
  const balance = () => {
    if (!confirm(L.balanceConfirm(changes.length))) return;
    for (const c of changes) dispatch({ type: 'line/update', id: c.lineId, patch: { carrier: c.carrier } });
    toast(L.balanced);
  };
  return (
    <div className="load-line">
      <span>
        ⚖ {L.title}:{' '}
        {analysis.climbers.map((c, i) => (
          <span key={c.id} className="load-climber">
            {i > 0 && ' · '}
            {c.name} <b>{L.kg(kg(loads.byClimber[c.id] ?? 0))}</b>
          </span>
        ))}
        {loads.unassigned > 0 && <span className="load-unassigned"> · {L.unassigned(L.kg(kg(loads.unassigned)))}</span>}
      </span>
      {changes.length > 0 && (
        <button className="link-btn" onClick={balance} title={L.balanceHint}>
          {L.balance}
        </button>
      )}
      <small className="field-note">{L.note}</small>
    </div>
  );
}
