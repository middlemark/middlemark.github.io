import { useEffect, useRef } from 'react';
import { SECTION_META, SUBDOMAIN_META } from '../domain/types';
import { uid } from '../engine/allocation';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { CarrierPicker } from './CarrierPicker';
import { LineEditor } from './LineEditor';
import { initials } from './initials';

/** Side drawer (bottom sheet on phones) for editing one matrix row across climbers. */
export function LineDrawer({ groupId }: { groupId: string }) {
  const { dispatch } = useStore();
  const { trip, types, analysis } = useTripView();
  const { openDrawer, toast } = useUI();
  const ref = useRef<HTMLElement>(null);

  const lines = trip.lines.filter((l) => l.groupId === groupId);
  const type = types.get(lines[0]?.typeId ?? '');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && openDrawer(null);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openDrawer]);

  useEffect(() => {
    ref.current?.focus();
  }, [groupId]);

  if (!type) return null;
  const team = !lines[0].climberId;
  const perClimber = analysis.climbers.map((c) => ({ c, line: lines.find((l) => l.climberId === c.id) }));

  return (
    <>
      <div className="drawer-scrim" onClick={() => openDrawer(null)} aria-hidden="true" />
      <aside className="drawer" ref={ref} tabIndex={-1} aria-label={`${type.label} details`}>
        <header>
          <div>
            <span className="drawer-kicker">
              {SECTION_META[type.section].title} · {SUBDOMAIN_META[type.subDomain]} · {team ? 'Team gear' : 'Per person'}
            </span>
            <h2>{type.label}</h2>
            {type.hint && <p className="drawer-hint">{type.hint}</p>}
          </div>
          <button className="icon" aria-label="Close" onClick={() => openDrawer(null)}>
            ×
          </button>
        </header>

        <div className="drawer-body">
          {team ? (
            <section className="drawer-block">
              <div className="field">
                <span>Carried by</span>
                <CarrierPicker line={lines[0]} />
              </div>
              <LineEditor line={lines[0]} type={type} ownerName="" />
            </section>
          ) : (
            perClimber.map(({ c, line }, i) => (
              <section className="drawer-block" key={c.id}>
                <h3>
                  <span className={`avatar a${i}`}>{initials(c.name, i)}</span>
                  {c.name}
                </h3>
                {line ? (
                  <LineEditor line={line} type={type} ownerName={c.name} />
                ) : (
                  <p className="empty">Not on {c.name}'s list.</p>
                )}
              </section>
            ))
          )}
        </div>

        <footer>
          <button
            className="danger-text"
            onClick={() => {
              if (confirm(`Remove "${type.label}${lines[0].name ? ` – ${lines[0].name}` : ''}" from this trip${team ? '' : ' for everyone'}?`)) {
                dispatch({ type: 'group/remove', groupId });
                openDrawer(null);
              }
            }}
          >
            Remove from trip
          </button>
          <span className="footer-right">
            <button
              title="Add another one of these as a separate row, to give it its own details"
              onClick={() => {
                const newGroupId = uid('g_');
                dispatch({ type: 'group/duplicate', groupId, newGroupId });
                openDrawer(newGroupId);
                toast(`Added another ${type.label}. Fill in its details.`);
              }}
            >
              ⧉ Duplicate
            </button>
            <button className="primary" onClick={() => openDrawer(null)}>
              Done
            </button>
          </span>
        </footer>
      </aside>
    </>
  );
}
