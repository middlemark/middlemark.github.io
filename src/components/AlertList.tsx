import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { revealLine } from './revealLine';

const ICON = { danger: '‼', warning: '!', info: 'i' } as const;

export function AlertList({ onNavigate }: { onNavigate: () => void }) {
  const { dispatch } = useStore();
  const { trip, analysis } = useTripView();
  const { mode, openDrawer } = useUI();

  const show = (ids: string[]) => {
    const line = trip.lines.find((l) => l.id === ids[0]);
    if (!line) return;
    onNavigate();
    if (mode === 'plan') openDrawer(line.groupId);
    revealLine(line.id);
  };

  return (
    <ul className="alert-list" aria-label="Safety and logistics alerts">
      {analysis.alerts.map((a) => (
        <li key={a.id} className={`alert ${a.level}`}>
          <span className="alert-icon">{ICON[a.level]}</span>
          <div className="alert-body">
            <strong>{a.title}</strong>
            <span>{a.detail}</span>
          </div>
          <div className="alert-actions">
            {a.lineIds?.length ? <button onClick={() => show(a.lineIds!)}>Show</button> : null}
            {a.fix && (
              <button className="primary" onClick={() => dispatch({ type: 'alert/fix', fix: a.fix!.action })}>
                {a.fix.label}
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
