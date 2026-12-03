import { useState, type CSSProperties } from 'react';
import { SUBDOMAIN_META, type Climber, type SectionId, type SubDomain } from '../domain/types';
import { counts, isReady } from '../engine/rules';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { AddItemBuilder } from './AddItemBuilder';
import { CarrierPicker } from './CarrierPicker';
import { groupRows, qtyText, type Group } from './matrixUtils';
import { initials } from './initials';

function uniform<T>(values: T[]): T | undefined {
  return values.length && values.every((v) => v === values[0]) ? values[0] : undefined;
}

export function GearMatrix({ section, domain }: { section: SectionId; domain: SubDomain }) {
  const { analysis } = useTripView();
  const [adding, setAdding] = useState(false);
  const { climbers } = analysis;
  const groups = groupRows(analysis.rows.filter((r) => r.type.section === section && r.type.subDomain === domain));
  const personal = groups.filter((g) => g.type.allocation === 'perPerson' && g.rows.some((r) => r.line.climberId));
  const team = groups.filter((g) => !g.rows[0].line.climberId);
  const style = { '--n': climbers.length } as CSSProperties;

  return (
    <div className={`matrix matrix-${domain}`} style={style}>
      <div className="matrix-head">
        <h3>{SUBDOMAIN_META[domain]}</h3>
        {personal.length > 0 &&
          climbers.map((c, i) => (
            <span className="col-head" key={c.id} title={c.name}>
              <span className={`avatar a${i}`}>{initials(c.name, i)}</span>
              <span className="col-name">{c.name}</span>
            </span>
          ))}
      </div>

      {personal.map((g) => (
        <PersonalRow key={g.id} group={g} climbers={climbers} />
      ))}

      {team.length > 0 && (
        <>
          <div className="matrix-sub">Team gear · who carries it</div>
          {team.map((g) => (
            <TeamRow key={g.id} group={g} />
          ))}
        </>
      )}

      {!groups.length && <p className="empty">No items yet.</p>}

      <div className="matrix-foot">
        {adding ? (
          <AddItemBuilder section={section} domain={domain} onClose={() => setAdding(false)} />
        ) : (
          <button className="add-btn" onClick={() => setAdding(true)}>
            + Add item or type
          </button>
        )}
      </div>
    </div>
  );
}

function RowLabel({ group, name, qty }: { group: Group; name?: string; qty?: string }) {
  const { openDrawer, drawerGroup } = useUI();
  const { flagged } = useTripView();
  const t = group.type;
  const isFlagged = group.rows.some((r) => flagged.has(r.line.id));
  return (
    <button className={`row-label ${drawerGroup === group.id ? 'active' : ''} ${isFlagged ? 'flagged' : ''}`} onClick={() => openDrawer(group.id)}>
      <span className="row-title">
        {t.label}
        {qty && <span className="row-qty">{qty}</span>}
      </span>
      <span className="row-meta">
        {name && <span className="row-name">{name}</span>}
        {t.critical && <span className="tag tag-critical">‼ {t.verify}</span>}
        {!t.critical && t.verify && <span className="tag">✓ {t.verify}</span>}
        {t.conditional && <span className="tag">optional</span>}
        {!t.builtin && <span className="tag tag-custom">custom</span>}
      </span>
    </button>
  );
}

function PersonalRow({ group, climbers }: { group: Group; climbers: Climber[] }) {
  const { dispatch } = useStore();
  const { flagged, analysis } = useTripView();
  const byClimber = new Map(group.rows.map((r) => [r.line.climberId, r]));
  const name = uniform(group.rows.map((r) => r.line.name.trim()));
  const qty = uniform(group.rows.map((r) => r.line.qty));
  const counted = group.rows.filter((r) => counts(r, analysis.totals));
  const done = counted.filter((r) => isReady(r.line, r.type)).length;
  const allSkipped = group.rows.every((r) => r.line.qty <= 0);

  return (
    <div className={`matrix-row ${allSkipped ? 'skipped' : ''}`}>
      <RowLabel group={group} name={name || undefined} qty={qty !== undefined && qty > 0 ? qtyText(qty, group.type) : undefined} />
      {climbers.map((c) => {
        const r = byClimber.get(c.id);
        if (!r) return <span className="cell none" key={c.id} aria-label={`${c.name}: not listed`}>·</span>;
        const { line, type } = r;
        const skipped = line.qty <= 0;
        const state = skipped ? 'skip' : isReady(line, type) ? 'ready' : line.packed ? 'pending' : 'todo';
        const detail = [name === undefined && line.name.trim(), qty === undefined && !skipped && qtyText(line.qty, type)].filter(Boolean).join(' ');
        const status = { skip: 'not bringing', ready: 'ready', pending: `packed, needs check: ${type.verify}`, todo: 'not packed' }[state];
        return (
          <button
            key={c.id}
            id={`line-${line.id}`}
            className={`cell ${state} ${flagged.has(line.id) ? 'flagged' : ''}`}
            disabled={skipped}
            aria-pressed={line.packed}
            aria-label={`${c.name}: ${type.label} — ${status}`}
            title={`${c.name}: ${status}${line.name ? ` · ${line.name}` : ''}`}
            onClick={() => dispatch({ type: 'line/update', id: line.id, patch: { packed: !line.packed } })}
          >
            <span className="tick" aria-hidden="true" />
            {detail && <span className="cell-detail">{detail}</span>}
          </button>
        );
      })}
      <span className={`row-done ${counted.length && done === counted.length ? 'all' : ''}`}>
        {counted.length ? `${done}/${counted.length}` : '—'}
      </span>
    </div>
  );
}

function TeamRow({ group }: { group: Group }) {
  const { dispatch } = useStore();
  const { flagged, analysis } = useTripView();
  const { line, type } = group.rows[0];
  const skipped = line.qty <= 0;
  const state = skipped ? 'skip' : isReady(line, type) ? 'ready' : line.packed ? 'pending' : 'todo';
  const needsCarrier = !skipped && counts(group.rows[0], analysis.totals) && !line.carrier;

  return (
    <div className={`matrix-row team ${skipped ? 'skipped' : ''}`}>
      <RowLabel group={group} name={line.name.trim() || undefined} qty={skipped ? undefined : qtyText(line.qty, type)} />
      <CarrierPicker line={line} warn={needsCarrier} disabled={skipped} />
      <button
        id={`line-${line.id}`}
        className={`cell ${state} ${flagged.has(line.id) ? 'flagged' : ''}`}
        disabled={skipped}
        aria-pressed={line.packed}
        aria-label={`${type.label} packed`}
        onClick={() => dispatch({ type: 'line/update', id: line.id, patch: { packed: !line.packed } })}
      >
        <span className="tick" aria-hidden="true" />
      </button>
    </div>
  );
}
