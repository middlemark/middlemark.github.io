import { useState, type CSSProperties } from 'react';
import type { Climber, SectionId, SubDomain } from '../domain/types';
import { counts, isReady } from '../engine/rules';
import { qtyText, typeText, useT } from '../i18n';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { uid } from '../engine/allocation';
import { AddItemBuilder } from './AddItemBuilder';
import { CarrierPicker } from './CarrierPicker';
import { groupRows, type Group } from './matrixUtils';
import { initials } from './initials';

function uniform<T>(values: T[]): T | undefined {
  return values.length && values.every((v) => v === values[0]) ? values[0] : undefined;
}

export function GearMatrix({ section, domain }: { section: SectionId; domain: SubDomain }) {
  const { analysis } = useTripView();
  const m = useT();
  const [adding, setAdding] = useState(false);
  const { climbers } = analysis;
  const groups = groupRows(analysis.rows.filter((r) => r.type.section === section && r.type.subDomain === domain));
  const personal = groups.filter((g) => g.type.allocation === 'perPerson' && g.rows.some((r) => r.line.climberId));
  const team = groups.filter((g) => !g.rows[0].line.climberId);
  const { me } = useUI();
  const at = climbers.findIndex((c) => c.id === me);
  // My column is tinted by position (grid column 2 + my index), in head and rows alike.
  const style = { '--n': climbers.length, '--me-col': at >= 0 ? at + 2 : 0 } as CSSProperties;

  return (
    <div className={`matrix matrix-${domain}`} style={style}>
      <div className="matrix-head">
        <h3>{m.domains[domain]}</h3>
        {personal.length > 0 &&
          climbers.map((c, i) => (
            <span className={`col-head ${me === c.id ? 'me' : ''}`} key={c.id} title={me === c.id ? `${c.name} ${m.me.meTag}` : c.name}>
              <span className={`avatar a${i}`}>{initials(c.name, i)}</span>
              <span className="col-name">{c.name}</span>
              {me === c.id && <span className="col-me">{m.me.me}</span>}
            </span>
          ))}
      </div>

      {personal.length > 0 && <div className="matrix-sub">{m.matrix.personalGear}</div>}
      {personal.map((g) => (
        <PersonalRow key={g.id} group={g} climbers={climbers} />
      ))}

      {team.length > 0 && (
        <>
          <div className="matrix-sub">{m.matrix.teamGear}</div>
          {team.map((g) => (
            <TeamRow key={g.id} group={g} />
          ))}
        </>
      )}

      {!groups.length && <p className="empty">{m.common.noItems}</p>}

      <div className="matrix-foot">
        {adding ? (
          <AddItemBuilder section={section} domain={domain} onClose={() => setAdding(false)} />
        ) : (
          <button className="add-btn" onClick={() => setAdding(true)}>
            {m.matrix.addItem}
          </button>
        )}
      </div>
    </div>
  );
}

function RowLabel({ group, name, qty }: { group: Group; name?: string; qty?: string }) {
  const { openDrawer, drawerGroup, toast } = useUI();
  const { dispatch } = useStore();
  const { flagged } = useTripView();
  const m = useT();
  const t = group.type;
  const text = typeText(t, m);
  const isFlagged = group.rows.some((r) => flagged.has(r.line.id));
  /** Another row like this one (for every climber when per person), with checks cleared. */
  const duplicate = () => {
    dispatch({ type: 'group/duplicate', groupId: group.id, newGroupId: uid('g_') });
    toast(m.drawer.duplicated(text.label));
  };
  return (
    <div className="row-head">
      <button className={`row-label ${drawerGroup === group.id ? 'active' : ''} ${isFlagged ? 'flagged' : ''}`}
        title={m.matrix.openDetails}
        onClick={() => openDrawer(group.id)}
      >
        <span className="row-title">
          {text.label}
          {qty && <span className="row-qty">{qty}</span>}
          <span className="row-open" aria-hidden="true">
            ›
          </span>
        </span>
        <span className="row-meta">
          {name && <span className="row-name">{name}</span>}
          {t.critical && <span className="tag tag-critical">‼ {text.verify}</span>}
          {!t.critical && text.verify && <span className="tag">✓ {text.verify}</span>}
          {t.conditional && <span className="tag">{m.common.optional}</span>}
          {!t.builtin && <span className="tag tag-custom">{m.common.custom}</span>}
        </span>
      </button>
      <button className="icon row-dup" aria-label={m.matrix.duplicateRow(text.label)} title={m.drawer.duplicateTitle} onClick={duplicate}>
        ⧉
      </button>
    </div>
  );
}

function PersonalRow({ group, climbers }: { group: Group; climbers: Climber[] }) {
  const { me } = useUI();
  const { flagged, analysis } = useTripView();
  const m = useT();
  const label = typeText(group.type, m);
  const byClimber = new Map(group.rows.map((r) => [r.line.climberId, r]));
  // Who uses each climber's item too, by borrowing it.
  const borrowers = new Map<string, string>();
  for (const r of group.rows) {
    const lender = r.line.borrowedFrom;
    const who = climbers.find((x) => x.id === r.line.climberId)?.name;
    if (lender && who && r.line.qty > 0) borrowers.set(lender, [borrowers.get(lender), who].filter(Boolean).join(', '));
  }
  const name = uniform(group.rows.map((r) => r.line.name.trim()));
  const qty = uniform(group.rows.map((r) => r.line.qty));
  const counted = group.rows.filter((r) => counts(r, analysis.totals));
  const done = counted.filter((r) => isReady(r.line, r.type)).length;
  const allSkipped = group.rows.every((r) => r.line.qty <= 0);

  return (
    <div className={`matrix-row ${allSkipped ? 'skipped' : ''}`}>
      <RowLabel group={group} name={name || undefined} qty={qty !== undefined && qty > 0 ? m.matrix.perHead(qtyText(qty, group.type, m)) : undefined} />
      {climbers.map((c) => {
        const r = byClimber.get(c.id);
        if (!r) return <span className="cell none" key={c.id} aria-label={`${c.name}: ${m.matrix.notListed}`}>·</span>;
        const { line, type } = r;
        const lenderAt = line.borrowedFrom ? climbers.findIndex((x) => x.id === line.borrowedFrom) : -1;
        if (lenderAt >= 0) {
          const lender = climbers[lenderAt];
          return (
            <span key={c.id} id={`line-${line.id}`} className="cell borrowed" title={`${c.name}: ${m.kit.borrowedFromLong(lender.name)}`}>
              <span className={`avatar a${lenderAt}`} aria-hidden="true">
                {initials(lender.name, lenderAt)}
              </span>
              <span className="sr-only">{`${c.name}: ${label.label} — ${m.kit.borrowedFromLong(lender.name)}`}</span>
            </span>
          );
        }
        const skipped = line.qty <= 0;
        const state = skipped ? 'skip' : isReady(line, type) ? 'ready' : line.packed ? 'pending' : 'todo';
        const detail = [name === undefined && line.name.trim(), qty === undefined && !skipped && qtyText(line.qty, type, m)].filter(Boolean).join(' ');
        const S = m.matrix.states;
        const status = { skip: S.skip, ready: S.ready, pending: S.pending(label.verify ?? ''), todo: S.todo }[state];
        return (
          // Packing status only: packing is marked in the pack view.
          <span
            key={c.id}
            id={`line-${line.id}`}
            role="img"
            className={`cell ${state} ${flagged.has(line.id) ? 'flagged' : ''} ${me === c.id ? 'mine' : ''}`}
            aria-label={`${c.name}: ${label.label} — ${status}`}
            title={`${c.name}: ${status}${line.name ? ` · ${line.name}` : ''}${borrowers.get(c.id) ? ` · ${m.kit.alsoFor(borrowers.get(c.id)!)}` : ''} · ${m.matrix.packInPack}`}
          >
            <span className="tick" aria-hidden="true" />
            {detail && <span className="cell-detail">{detail}</span>}
          </span>
        );
      })}
      <span className={`row-done ${counted.length && done === counted.length ? 'all' : ''}`}>
        {counted.length ? `${done}/${counted.length}` : '—'}
      </span>
    </div>
  );
}

/**
 * Phones only (CSS): who carries a team item, read-only. A tap opens the item's side panel to
 * change it, so a stray touch while scrolling can't reassign gear.
 */
function CarrierChip({ group, warn }: { group: Group; warn: boolean }) {
  const { openDrawer } = useUI();
  const { analysis } = useTripView();
  const m = useT();
  const { line } = group.rows[0];
  const at = analysis.climbers.findIndex((c) => c.id === line.carrier);
  const who = at >= 0 ? analysis.climbers[at] : undefined;
  return (
    <button className={`carrier-chip ${warn ? 'warn' : ''}`} title={m.carrier.change} onClick={() => openDrawer(group.id)}>
      {who ? (
        <>
          <span className={`avatar a${at}`} aria-hidden="true">
            {initials(who.name, at)}
          </span>
          <span className="carrier-chip-name">{who.name}</span>
        </>
      ) : line.carrier === 'split' ? (
        <>
          <span className="carrier-initial" aria-hidden="true">½</span>
          {m.carrier.splitShort}
        </>
      ) : (
        <span className="carrier-chip-name">{line.qty > 0 ? m.carrier.who : '—'}</span>
      )}
      <span className="row-open" aria-hidden="true">›</span>
    </button>
  );
}

function TeamRow({ group }: { group: Group }) {
  const { flagged, analysis } = useTripView();
  const m = useT();
  const { line, type } = group.rows[0];
  const skipped = line.qty <= 0;
  const state = skipped ? 'skip' : isReady(line, type) ? 'ready' : line.packed ? 'pending' : 'todo';
  const needsCarrier = !skipped && counts(group.rows[0], analysis.totals) && !line.carrier;
  const S = m.matrix.states;
  const status = { skip: S.skip, ready: S.ready, pending: S.pending(typeText(type, m).verify ?? ''), todo: S.todo }[state];

  return (
    <div className={`matrix-row team ${skipped ? 'skipped' : ''}`}>
      <RowLabel group={group} name={line.name.trim() || undefined} qty={skipped ? undefined : qtyText(line.qty, type, m)} />
      <CarrierPicker line={line} warn={needsCarrier} disabled={skipped} />
      <CarrierChip group={group} warn={needsCarrier} />
      {/* Packing status only: packing is marked in the pack view. */}
      <span
        id={`line-${line.id}`}
        role="img"
        className={`cell ${state} ${flagged.has(line.id) ? 'flagged' : ''}`}
        aria-label={`${typeText(type, m).label} — ${status}`}
        title={`${status} · ${m.matrix.packInPack}`}
      >
        <span className="tick" aria-hidden="true" />
      </span>
    </div>
  );
}
