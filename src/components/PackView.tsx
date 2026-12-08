import { SafetyReminder } from './SafetyPanel';
import { computeLoads, kg } from '../engine/weight';
import { useState } from 'react';
import { SUB_DOMAINS, type ChecklistLine, type ClimberId, type EquipmentType, type SectionId } from '../domain/types';
import { counts, isReady } from '../engine/rules';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { qtyText, typeText, useT } from '../i18n';
import { Meter } from './StatusStrip';
import { initials } from './initials';

type Row = { line: ChecklistLine; type: EquipmentType };
const SECTIONS: SectionId[] = ['sport', 'multipitch', 'shared'];

/** Crag mode: one climber's pack list with big tap targets. */
export function PackView() {
  const { dispatch } = useStore();
  const { analysis, trip } = useTripView();
  const m = useT();
  const P = m.pack;
  const { packClimber, setPackClimber, filter, me: myId } = useUI();
  const [hidePacked, setHidePacked] = useState(false);
  const { library } = useTripView();
  const loads = computeLoads(trip, analysis.rows, library.items);
  const { climbers, readiness, totals } = analysis;
  // Whose list: null when the user only plans the trip and hasn't picked a climber.
  const me = climbers.find((c) => c.id === packClimber);

  const inFilter = (r: Row) => filter === 'all' || r.type.subDomain === filter;
  const bringing = analysis.rows.filter((r) => r.line.qty > 0 && inFilter(r));
  const mine = bringing.filter((r) =>
    !me ? false : r.line.climberId ? r.line.climberId === me.id : r.line.carrier === me.id || r.line.carrier === 'split',
  );
  const unassigned = bringing.filter((r) => !r.line.climberId && !r.line.carrier && counts(r, totals));
  const visible = (rows: Row[]) => (hidePacked ? rows.filter((r) => !isReady(r.line, r.type)) : rows);
  const left = mine.filter((r) => counts(r, totals) && !isReady(r.line, r.type)).length;

  return (
    <div className="pack">
      <SafetyReminder />
      <div className="pack-head card">
        <div className="pack-climbers" role="tablist" aria-label={P.whose}>
          {climbers.map((c, i) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={c.id === me?.id}
              className={c.id === me?.id ? 'on' : ''}
              onClick={() => setPackClimber(c.id as ClimberId)}
            >
              <span className={`avatar a${i}`}>{initials(c.name, i)}</span>
              <span className="pack-climber-name">
                {c.name}
                {c.id === myId && <small className="me-tag"> {m.me.meTag}</small>}
              </span>
              <Meter pct={readiness.byClimber[c.id].pct} small />
              <small className="pack-load">⚖ {m.load.kg(kg(loads.byClimber[c.id] ?? 0))}</small>
            </button>
          ))}
        </div>
        {!me ? (
          <div className="pack-summary">
            <strong>{m.me.pickWhose}</strong>
            <small>{m.me.pickWhoseHint}</small>
          </div>
        ) : (
        <div className="pack-summary">
          <strong>{left === 0 ? P.ready(me.name) : P.left(left, me.name)}</strong>
          <label className="check">
            <input type="checkbox" checked={hidePacked} onChange={(e) => setHidePacked(e.target.checked)} /> {P.hidePacked}
          </label>
        </div>
        )}
      </div>

      {me && unassigned.length > 0 && (
        <section className="pack-group card unassigned">
          <h3>{P.unassigned}</h3>
          {unassigned.map((r) => (
            <div className="pack-item" key={r.line.id}>
              <div className="pack-text">
                <b>{typeText(r.type, m).label}</b>
                <span>{[r.line.name, qtyText(r.line.qty, r.type, m)].filter(Boolean).join(' · ')}</span>
              </div>
              <button className="primary" onClick={() => dispatch({ type: 'line/update', id: r.line.id, patch: { carrier: me.id } })}>
                {P.illCarry}
              </button>
            </div>
          ))}
        </section>
      )}

      {SECTIONS.filter((s) => trip.sections[s]).flatMap((s) =>
        SUB_DOMAINS.map((d) => {
          const rows = visible(mine.filter((r) => r.type.section === s && r.type.subDomain === d));
          if (!rows.length) return null;
          return (
            <section className={`pack-group card pack-${d}`} key={`${s}-${d}`}>
              <h3>
                {m.sections[s].title} <small>{m.domains[d]}</small>
              </h3>
              {rows.map((r) => (
                <PackItem key={r.line.id} row={r} />
              ))}
            </section>
          );
        }),
      )}

      {me && hidePacked && left === 0 && <p className="empty center">{P.allPacked}</p>}
    </div>
  );
}

function PackItem({ row }: { row: Row }) {
  const { dispatch } = useStore();
  const { flagged, analysis, trip } = useTripView();
  const m = useT();
  const P = m.pack;
  const text = typeText(row.type, m);
  const { line, type } = row;
  const update = (patch: Partial<ChecklistLine>) => dispatch({ type: 'line/update', id: line.id, patch });
  const ready = isReady(line, type);
  const optional = !counts(row, analysis.totals);
  const shared = !line.climberId;
  const name = (id: string | null | undefined) => trip.climbers.find((c) => c.id === id)?.name;
  const lender = line.borrowedFrom ? name(line.borrowedFrom) : undefined;
  // Teammates borrowing this climber's item: the same gear row, borrowed from them.
  const alsoFor = line.climberId
    ? trip.lines
        .filter((l) => l.groupId === line.groupId && l.borrowedFrom === line.climberId && l.qty > 0)
        .map((l) => name(l.climberId))
        .filter(Boolean)
        .join(', ')
    : '';

  return (
    <div id={`line-${line.id}`} className={`pack-item ${ready ? 'ready' : ''} ${flagged.has(line.id) ? 'flagged' : ''}`}>
      <button className="pack-tick" aria-pressed={line.packed} disabled={!!lender} onClick={() => update({ packed: !line.packed })}>
        <span className="tick" aria-hidden="true" />
        <span className="pack-text">
          <b>
            {text.label}
            {shared && <span className="tag">{line.carrier === 'split' ? P.split : P.team}</span>}
            {optional && <span className="tag">{m.common.optional}</span>}
            {lender && <span className="tag">{m.kit.borrowedFromLong(lender)}</span>}
            {alsoFor && <span className="tag">{m.kit.alsoFor(alsoFor)}</span>}
          </b>
          <span>{[line.name, qtyText(line.qty, type, m), line.notes].filter(Boolean).join(' · ')}</span>
        </span>
      </button>
      {type.verify && (
        <button
          className={`verify-btn ${line.verified ? 'done' : type.critical ? 'critical' : ''}`}
          aria-pressed={line.verified}
          onClick={() => update({ verified: !line.verified })}
        >
          {line.verified ? '✓ ' : type.critical ? '‼ ' : ''}
          {text.verify}
        </button>
      )}
    </div>
  );
}
