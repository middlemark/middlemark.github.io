import type { Climber, ClimberId } from '../domain/types';
import { climberKit, type KitItem } from '../engine/kit';
import { useT } from '../i18n';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { Menu } from './Menu';

/** ✓ or "n missing" for one climber's minimum kit; opens the list, where items can be added or borrowed from a teammate. */
export function KitBadge({ climber }: { climber: Climber }) {
  const { dispatch } = useStore();
  const { trip, types, analysis, forecast } = useTripView();
  const m = useT();
  const K = m.kit;
  const kit = climberKit(trip, types, climber.id, forecast.kind === 'done' ? forecast.day : undefined);
  if (!kit.length) return null;
  const missing = kit.filter((k) => k.add).length;
  const borrowed = kit.filter((k) => k.borrowedFrom && !k.add).length;
  const teammates = analysis.climbers.filter((c) => c.id !== climber.id);
  const nameOf = (id?: ClimberId) => trip.climbers.find((c) => c.id === id)?.name ?? '';

  /** Borrow (or stop borrowing) an item: the mark goes on this climber's rows for it, adding one if there's none. */
  const borrow = (k: KitItem, from: ClimberId | undefined) => {
    if (k.rowIds.length) {
      for (const id of k.rowIds) dispatch({ type: 'line/update', id, patch: { borrowedFrom: from, packed: false } });
    } else if (from && k.add) {
      dispatch({ type: 'alert/fix', fix: { kind: 'kitAdd', add: { ...k.add, items: k.add.items.map((i) => ({ ...i, borrowedFrom: from })) } } });
    }
  };

  return (
    <Menu
      label={K.label(climber.name)}
      trigger={missing ? `⚠ ${K.missing(missing)}` : borrowed ? `${K.ok} · ${K.borrowedCount(borrowed)}` : K.ok}
      triggerClass={`kit-badge ${missing ? 'missing' : 'ok'}`}
      align="right"
    >
      {() => (
        <div className="kit-list">
          <b>{K.label(climber.name)}</b>
          <small>{K.intro}</small>
          <ul>
            {kit.map((k) => {
              const state = k.add ? 'lacking' : k.borrowedFrom ? 'borrowed' : 'have';
              const status =
                state === 'have'
                  ? K.have
                  : state === 'borrowed'
                    ? K.borrowedFrom(nameOf(k.borrowedFrom))
                    : k.lenderLacks
                      ? analysis.climbers.some((c) => c.id === k.borrowedFrom)
                        ? K.lenderShort(nameOf(k.borrowedFrom), k.lenderHas ?? 0, k.lenderNeeds ?? 0)
                        : K.lenderAway(nameOf(k.borrowedFrom))
                      : K.lacking;
              return (
                <li key={k.need.id} className={`kit-item ${state}`}>
                  <span className="kit-name">
                    {K.needs[k.need.id] ?? k.need.id}
                    <span className="kit-state">{status}</span>
                  </span>
                  <span className="kit-actions">
                    {k.add && (
                      <button className="primary" onClick={() => dispatch({ type: 'alert/fix', fix: { kind: 'kitAdd', add: k.add! } })}>
                        {k.add.items[0].climberId === climber.id ? K.add : K.addFor(nameOf(k.add.items[0].climberId))}
                      </button>
                    )}
                    {teammates.length > 0 && (
                      <select
                        className="kit-borrow"
                        aria-label={`${K.borrowLabel}: ${K.needs[k.need.id] ?? k.need.id}`}
                        value={k.borrowedFrom ?? ''}
                        onChange={(e) => borrow(k, (e.target.value || undefined) as ClimberId | undefined)}
                      >
                        <option value="">{K.notBorrowed}</option>
                        {teammates.map((c) => (
                          <option key={c.id} value={c.id}>
                            {K.borrowedFrom(c.name)}
                          </option>
                        ))}
                      </select>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Menu>
  );
}
