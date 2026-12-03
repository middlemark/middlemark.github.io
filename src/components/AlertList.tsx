import { formatAlert, useT } from '../i18n';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { revealLine } from './revealLine';

const ICON = { danger: '‼', warning: '!', info: 'i' } as const;

export function AlertList({ onNavigate }: { onNavigate: () => void }) {
  const { dispatch } = useStore();
  const { trip, types, analysis } = useTripView();
  const { mode, openDrawer } = useUI();
  const m = useT();

  const show = (ids: string[]) => {
    const line = trip.lines.find((l) => l.id === ids[0]);
    if (!line) return;
    onNavigate();
    if (mode === 'plan') openDrawer(line.groupId);
    revealLine(line.id);
  };

  return (
    <ul className="alert-list" aria-label={m.status.alertList}>
      {analysis.alerts.map((a) => {
        const text = formatAlert(a, { m, trip, types });
        return (
          <li key={a.id} className={`alert ${a.level}`}>
            <span className="alert-icon">{ICON[a.level]}</span>
            <div className="alert-body">
              <strong>{text.title}</strong>
              <span>{text.detail}</span>
            </div>
            <div className="alert-actions">
              {a.lineIds?.length ? <button onClick={() => show(a.lineIds!)}>{m.common.show}</button> : null}
              {a.fix && text.fixLabel && (
                <button className="primary" onClick={() => dispatch({ type: 'alert/fix', fix: a.fix! })}>
                  {text.fixLabel}
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
