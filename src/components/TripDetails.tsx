import type { BoltingStyle, PartySize, Role } from '../domain/types';
import { useStore, type TripMeta } from '../state/store';
import { useTripView } from '../state/tripContext';
import { Meter } from './StatusStrip';
import { initials } from './initials';

/** Trip configuration: metadata, party size and climber profiles. */
export function TripDetails() {
  const { dispatch } = useStore();
  const { trip, analysis } = useTripView();
  const meta = (patch: TripMeta) => dispatch({ type: 'trip/meta', patch });
  const n = (v: string) => Math.max(0, parseFloat(v) || 0);
  const summary = [trip.crag || 'No crag yet', trip.date, `${trip.partySize} climbers`, `${trip.durationHours} h`].join(' · ');

  return (
    <details className="card trip-details" open>
      <summary>
        <span className="trip-title">{trip.name || 'Untitled trip'}</span>
        <span className="trip-summary">{summary}</span>
        <span className="chev" aria-hidden="true" />
      </summary>

      <div className="trip-grid">
        <label className="field span-2">
          <span>Trip name</span>
          <input value={trip.name} onChange={(e) => meta({ name: e.target.value })} />
        </label>
        <label className="field span-2">
          <span>Crag / route</span>
          <input value={trip.crag} placeholder="e.g. Yellow Spur, Eldorado" onChange={(e) => meta({ crag: e.target.value })} />
        </label>
        <label className="field">
          <span>Date</span>
          <input type="date" value={trip.date} onChange={(e) => meta({ date: e.target.value })} />
        </label>
        <label className="field">
          <span>Duration (h)</span>
          <input type="number" min={0} step={0.5} value={trip.durationHours} onChange={(e) => meta({ durationHours: n(e.target.value) })} />
        </label>
        <label className="field">
          <span>Max rappel (m)</span>
          <input type="number" min={0} step={1} value={trip.maxRappelM} onChange={(e) => meta({ maxRappelM: n(e.target.value) })} />
        </label>
        <label className="field">
          <span>Bolting</span>
          <select value={trip.bolting} onChange={(e) => meta({ bolting: e.target.value as BoltingStyle })}>
            <option value="bolted">Fully bolted</option>
            <option value="mixed">Mixed</option>
            <option value="trad">Trad</option>
          </select>
        </label>
      </div>

      <div className="party">
        <div className="field">
          <span>Party</span>
          <div className="segmented" role="radiogroup" aria-label="Party size">
            {([2, 3] as PartySize[]).map((s) => (
              <button
                key={s}
                role="radio"
                aria-checked={trip.partySize === s}
                className={trip.partySize === s ? 'on' : ''}
                onClick={() => dispatch({ type: 'trip/partySize', size: s })}
              >
                {s} climbers
              </button>
            ))}
          </div>
        </div>
        {analysis.climbers.map((c, i) => {
          const r = analysis.readiness.byClimber[c.id];
          return (
            <div className="climber-chip" key={c.id}>
              <span className={`avatar a${i}`} aria-hidden="true">
                {initials(c.name, i)}
              </span>
              <div className="climber-fields">
                <input
                  aria-label={`Climber ${i + 1} name`}
                  value={c.name}
                  onChange={(e) => dispatch({ type: 'climber/update', id: c.id, patch: { name: e.target.value } })}
                />
                <select
                  aria-label={`Climber ${i + 1} role`}
                  value={c.role}
                  onChange={(e) => dispatch({ type: 'climber/update', id: c.id, patch: { role: e.target.value as Role } })}
                >
                  <option value="leader">Leader</option>
                  <option value="second">Second</option>
                </select>
              </div>
              <Meter pct={r.pct} small />
            </div>
          );
        })}
      </div>
    </details>
  );
}
