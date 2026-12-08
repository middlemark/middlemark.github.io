import { useEffect, useRef } from 'react';
import type { ClimberId } from '../domain/types';
import { useT } from '../i18n';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { initials } from './initials';

/** Asks who the user is on the active trip: one of the climbers, or only planning it. */
export function WhoAmIDialog({ onClose }: { onClose: () => void }) {
  const { analysis, trip } = useTripView();
  const { me, setMe } = useUI();
  const m = useT();
  const W = m.me;
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const pick = (value: ClimberId | 'none') => {
    setMe(value);
    onClose();
  };

  return (
    <dialog ref={ref} className="locker who-am-i" onClose={onClose} onCancel={onClose}>
      <header>
        <h2>{W.title}</h2>
        <button className="icon" aria-label={m.common.close} onClick={onClose}>
          ×
        </button>
      </header>
      <p className="locker-intro">
        <b>{trip.name}</b> · {W.intro}
      </p>
      <div className="who-options">
        {analysis.climbers.map((c, i) => (
          <button key={c.id} className={me === c.id ? 'on' : ''} aria-pressed={me === c.id} onClick={() => pick(c.id as ClimberId)}>
            <span className={`avatar a${i}`} aria-hidden="true">
              {initials(c.name, i)}
            </span>
            {c.name}
          </button>
        ))}
        <button className={`who-planner ${me === 'none' ? 'on' : ''}`} aria-pressed={me === 'none'} onClick={() => pick('none')}>
          <span className="avatar planner" aria-hidden="true">
            ✎
          </span>
          {W.notInGroup}
        </button>
      </div>
      <div className="shared-actions">
        <button onClick={onClose}>{W.later}</button>
      </div>
    </dialog>
  );
}

/** Header chip: who the user is on this trip, opening the question. */
export function WhoAmIChip() {
  const { analysis, trip } = useTripView();
  const { me, askWho } = useUI();
  const m = useT();
  const at = analysis.climbers.findIndex((c) => c.id === me);
  const who = at >= 0 ? analysis.climbers[at] : undefined;
  return (
    <button className={`me-chip ${me ? '' : 'unset'}`} title={m.me.chipTitle} aria-label={`${m.me.chipTitle}: ${who?.name ?? (me === 'none' ? m.me.planner : m.me.unset)}`} onClick={() => askWho(trip.id)}>
      {who ? (
        <span className={`avatar a${at}`} aria-hidden="true">
          {initials(who.name, at)}
        </span>
      ) : (
        <span className="avatar planner" aria-hidden="true">
          {me === 'none' ? '✎' : '?'}
        </span>
      )}
      <span className="me-chip-text">{who ? m.me.me : me === 'none' ? m.me.planner : m.me.unset}</span>
    </button>
  );
}
