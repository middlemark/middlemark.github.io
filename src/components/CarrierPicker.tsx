import type { Carrier, ChecklistLine } from '../domain/types';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { initials } from './initials';
import { useT } from '../i18n';

/** One-tap carrier assignment: a chip per climber plus "Split". */
export function CarrierPicker({ line, warn, disabled }: { line: ChecklistLine; warn?: boolean; disabled?: boolean }) {
  const { dispatch } = useStore();
  const { analysis } = useTripView();
  const m = useT();
  const set = (carrier: Carrier) =>
    dispatch({ type: 'line/update', id: line.id, patch: { carrier: line.carrier === carrier ? null : carrier } });
  const options: { id: Carrier; label: string; initial: string }[] = [
    ...analysis.climbers.map((c, i) => ({ id: c.id as Carrier, label: c.name, initial: initials(c.name, i) })),
    { id: 'split', label: m.carrier.split, initial: '½' },
  ];
  return (
    <div className={`carrier-picker ${warn ? 'warn' : ''}`} role="radiogroup" aria-label={m.carrier.label}>
      {options.map((o, i) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={line.carrier === o.id}
          disabled={disabled}
          className={`${line.carrier === o.id ? 'on' : ''} ${o.id === 'split' ? 'split-opt' : `a${i}`}`}
          title={o.label}
          onClick={() => set(o.id)}
        >
          <span className="carrier-initial">{o.initial}</span>
          <span className="carrier-name">{o.label}</span>
        </button>
      ))}
      {warn && <span className="carrier-warn">{m.carrier.who}</span>}
    </div>
  );
}
