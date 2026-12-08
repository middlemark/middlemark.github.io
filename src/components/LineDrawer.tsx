import { useEffect, useRef } from 'react';
import { uid } from '../engine/allocation';
import { typeText, useT } from '../i18n';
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
  const { openDrawer, toast, me } = useUI();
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

  const m = useT();
  const D = m.drawer;
  if (!type) return null;
  const text = typeText(type, m);
  const team = !lines[0].climberId;
  // My row first (avatars keep each climber's own color).
  const perClimber = analysis.climbers
    .map((c, i) => ({ c, i, line: lines.find((l) => l.climberId === c.id) }))
    .sort((a, b) => Number(b.c.id === me) - Number(a.c.id === me));

  return (
    <>
      <div className="drawer-scrim" onClick={() => openDrawer(null)} aria-hidden="true" />
      <aside className="drawer" ref={ref} tabIndex={-1} aria-label={D.details(text.label)}>
        <header>
          <div>
            <span className="drawer-kicker">
              {m.sections[type.section].title} · {m.domains[type.subDomain]} · {team ? D.teamGear : D.perPerson}
            </span>
            <h2>{text.label}</h2>
            {text.hint && <p className="drawer-hint">{text.hint}</p>}
          </div>
          <button className="icon" aria-label={m.common.close} onClick={() => openDrawer(null)}>
            ×
          </button>
        </header>

        <div className="drawer-body">
          {team ? (
            <section className="drawer-block">
              <div className="field">
                <span>{D.carriedBy}</span>
                <CarrierPicker line={lines[0]} />
              </div>
              <LineEditor line={lines[0]} type={type} />
            </section>
          ) : (
            perClimber.map(({ c, line, i }) => (
              <section className="drawer-block" key={c.id}>
                <h3>
                  <span className={`avatar a${i}`}>{initials(c.name, i)}</span>
                  {c.name}
                  {c.id === me && <span className="me-tag">{m.me.meTag}</span>}
                </h3>
                {line ? (
                  <LineEditor line={line} type={type} />
                ) : (
                  <p className="empty">{D.notOnList(c.name)}</p>
                )}
              </section>
            ))
          )}
        </div>

        <footer>
          <button
            className="danger-text"
            onClick={() => {
              if (confirm(D.removeConfirm(`${text.label}${lines[0].name ? ` – ${lines[0].name}` : ''}`, !team))) {
                dispatch({ type: 'group/remove', groupId });
                openDrawer(null);
              }
            }}
          >
            {D.remove}
          </button>
          <span className="footer-right">
            <button
              title={D.duplicateTitle}
              onClick={() => {
                const newGroupId = uid('g_');
                dispatch({ type: 'group/duplicate', groupId, newGroupId });
                openDrawer(newGroupId);
                toast(D.duplicated(text.label));
              }}
            >
              {D.duplicate}
            </button>
            <button className="primary" onClick={() => openDrawer(null)}>
              {m.common.done}
            </button>
          </span>
        </footer>
      </aside>
    </>
  );
}
