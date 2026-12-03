import { useState } from 'react';
import { SECTION_META, SUBDOMAIN_META, type ChecklistLine, type ClimberId, type EquipmentType, type SectionId, type SubDomain } from '../domain/types';
import { counts, isReady } from '../engine/rules';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { qtyText } from './matrixUtils';
import { Meter } from './StatusStrip';
import { initials } from './initials';

type Row = { line: ChecklistLine; type: EquipmentType };
const SECTIONS: SectionId[] = ['sport', 'multipitch', 'shared'];
const DOMAINS: SubDomain[] = ['climbing', 'outdoor'];

/** Crag mode: one climber's pack list with big tap targets. */
export function PackView() {
  const { dispatch } = useStore();
  const { analysis, trip } = useTripView();
  const { packClimber, setPackClimber, filter } = useUI();
  const [hidePacked, setHidePacked] = useState(false);
  const { climbers, readiness, totals } = analysis;
  const me = climbers.find((c) => c.id === packClimber) ?? climbers[0];

  const inFilter = (r: Row) => filter === 'all' || r.type.subDomain === filter;
  const bringing = analysis.rows.filter((r) => r.line.qty > 0 && inFilter(r));
  const mine = bringing.filter((r) =>
    r.line.climberId ? r.line.climberId === me.id : r.line.carrier === me.id || r.line.carrier === 'split',
  );
  const unassigned = bringing.filter((r) => !r.line.climberId && !r.line.carrier && counts(r, totals));
  const visible = (rows: Row[]) => (hidePacked ? rows.filter((r) => !isReady(r.line, r.type)) : rows);
  const left = mine.filter((r) => counts(r, totals) && !isReady(r.line, r.type)).length;

  return (
    <div className="pack">
      <div className="pack-head card">
        <div className="pack-climbers" role="tablist" aria-label="Whose pack">
          {climbers.map((c, i) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={c.id === me.id}
              className={c.id === me.id ? 'on' : ''}
              onClick={() => setPackClimber(c.id as ClimberId)}
            >
              <span className={`avatar a${i}`}>{initials(c.name, i)}</span>
              <span className="pack-climber-name">{c.name}</span>
              <Meter pct={readiness.byClimber[c.id].pct} small />
            </button>
          ))}
        </div>
        <div className="pack-summary">
          <strong>{left === 0 ? `${me.name} is ready to climb ✓` : `${left} item${left > 1 ? 's' : ''} left for ${me.name}`}</strong>
          <label className="check">
            <input type="checkbox" checked={hidePacked} onChange={(e) => setHidePacked(e.target.checked)} /> Hide packed
          </label>
        </div>
      </div>

      {unassigned.length > 0 && (
        <section className="pack-group card unassigned">
          <h3>Nobody's carrying these yet</h3>
          {unassigned.map((r) => (
            <div className="pack-item" key={r.line.id}>
              <div className="pack-text">
                <b>{r.type.label}</b>
                <span>{[r.line.name, qtyText(r.line.qty, r.type)].filter(Boolean).join(' · ')}</span>
              </div>
              <button className="primary" onClick={() => dispatch({ type: 'line/update', id: r.line.id, patch: { carrier: me.id } })}>
                I'll carry it
              </button>
            </div>
          ))}
        </section>
      )}

      {SECTIONS.filter((s) => trip.sections[s]).flatMap((s) =>
        DOMAINS.map((d) => {
          const rows = visible(mine.filter((r) => r.type.section === s && r.type.subDomain === d));
          if (!rows.length) return null;
          return (
            <section className={`pack-group card pack-${d}`} key={`${s}-${d}`}>
              <h3>
                {SECTION_META[s].title} <small>{SUBDOMAIN_META[d]}</small>
              </h3>
              {rows.map((r) => (
                <PackItem key={r.line.id} row={r} />
              ))}
            </section>
          );
        }),
      )}

      {hidePacked && left === 0 && <p className="empty center">Everything's packed. Have a great climb!</p>}
    </div>
  );
}

function PackItem({ row }: { row: Row }) {
  const { dispatch } = useStore();
  const { flagged, analysis } = useTripView();
  const { line, type } = row;
  const update = (patch: Partial<ChecklistLine>) => dispatch({ type: 'line/update', id: line.id, patch });
  const ready = isReady(line, type);
  const optional = !counts(row, analysis.totals);
  const shared = !line.climberId;

  return (
    <div id={`line-${line.id}`} className={`pack-item ${ready ? 'ready' : ''} ${flagged.has(line.id) ? 'flagged' : ''}`}>
      <button className="pack-tick" aria-pressed={line.packed} onClick={() => update({ packed: !line.packed })}>
        <span className="tick" aria-hidden="true" />
        <span className="pack-text">
          <b>
            {type.label}
            {shared && <span className="tag">{line.carrier === 'split' ? 'split load' : 'team'}</span>}
            {optional && <span className="tag">optional</span>}
          </b>
          <span>{[line.name, qtyText(line.qty, type), line.notes].filter(Boolean).join(' · ')}</span>
        </span>
      </button>
      {type.verify && (
        <button
          className={`verify-btn ${line.verified ? 'done' : type.critical ? 'critical' : ''}`}
          aria-pressed={line.verified}
          onClick={() => update({ verified: !line.verified })}
        >
          {line.verified ? '✓ ' : type.critical ? '‼ ' : ''}
          {type.verify}
        </button>
      )}
    </div>
  );
}
