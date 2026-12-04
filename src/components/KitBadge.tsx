import type { Climber } from '../domain/types';
import { climberKit } from '../engine/kit';
import { useT } from '../i18n';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { Menu } from './Menu';

/** ✓ or "n missing" for one climber's minimum kit; opens the list with add and borrowed. */
export function KitBadge({ climber }: { climber: Climber }) {
  const { dispatch } = useStore();
  const { trip, types } = useTripView();
  const m = useT();
  const K = m.kit;
  const kit = climberKit(trip, types, climber.id);
  if (!kit.length) return null;
  const missing = kit.filter((k) => k.add).length;
  const borrowed = kit.filter((k) => k.borrowed).length;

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
              const state = k.add ? 'lacking' : k.borrowed ? 'borrowed' : 'have';
              return (
                <li key={k.need.id} className={`kit-item ${state}`}>
                  <span className="kit-name">{K.needs[k.need.id] ?? k.need.id}</span>
                  <span className="kit-state">{state === 'have' ? K.have : state === 'borrowed' ? K.borrowed : K.lacking}</span>
                  <span className="kit-actions">
                    {k.add && (
                      <button className="primary" onClick={() => dispatch({ type: 'alert/fix', fix: { kind: 'kitAdd', add: k.add! } })}>
                        {K.add}
                      </button>
                    )}
                    {/* A toggle: pressed while it's borrowed. */}
                    <button
                      className="kit-borrow"
                      aria-pressed={k.borrowed}
                      onClick={() => dispatch({ type: 'kit/borrowed', climberId: climber.id, need: k.need.id, borrowed: !k.borrowed })}
                    >
                      {k.borrowed ? '☑' : '☐'} {K.markBorrowed}
                    </button>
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
