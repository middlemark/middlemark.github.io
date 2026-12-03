import { UNIT_META, type ChecklistLine, type EquipmentType } from '../domain/types';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { lockerListId } from './lockerListId';

/** All editable fields of one checklist line (used inside the drawer). */
export function LineEditor({ line, type, ownerName }: { line: ChecklistLine; type: EquipmentType; ownerName: string }) {
  const { dispatch } = useStore();
  const { library } = useTripView();
  const update = (patch: Partial<ChecklistLine>) => dispatch({ type: 'line/update', id: line.id, patch });
  const unit = UNIT_META[type.unit];
  const trimmed = line.name.trim();
  const inLocker = library.items.some((i) => i.typeId === type.id && trimmed && i.name.trim().toLowerCase() === trimmed.toLowerCase());

  const onName = (name: string) => {
    // Auto-fill technical notes/specs when the name matches a gear locker item.
    const match = library.items.find((i) => i.typeId === type.id && i.name === name);
    if (match) update({ name, notes: match.notes || line.notes, attrs: { ...line.attrs, ...match.attrs } });
    else update({ name });
  };

  return (
    <div className="editor">
      <div className="editor-row">
        <label className="field grow">
          <span>Name / model</span>
          <input list={lockerListId(type.id)} placeholder={type.hint ?? 'Brand / model'} value={line.name} onChange={(e) => onName(e.target.value)} />
        </label>
        <label className="field qty-field">
          <span>{type.unit === 'count' ? 'Qty' : unit.short}</span>
          <input
            type="number"
            min={0}
            step={unit.step}
            value={line.qty}
            onChange={(e) => update({ qty: Math.max(0, parseFloat(e.target.value) || 0) })}
          />
        </label>
      </div>

      {(type.attrs ?? []).length > 0 && (
        <div className="editor-row">
          {(type.attrs ?? []).map((a) => (
            <label className="field" key={a.key}>
              <span>
                {a.label}
                {a.unit ? ` (${a.unit})` : ''}
              </span>
              <input inputMode="decimal" value={line.attrs[a.key] ?? ''} onChange={(e) => update({ attrs: { ...line.attrs, [a.key]: e.target.value } })} />
            </label>
          ))}
        </div>
      )}

      <label className="field">
        <span>Notes / specs</span>
        <input value={line.notes} placeholder="Size, condition, where it's stashed…" onChange={(e) => update({ notes: e.target.value })} />
      </label>

      <div className="editor-checks">
        <label className="check big">
          <input type="checkbox" checked={line.packed} disabled={line.qty <= 0} onChange={(e) => update({ packed: e.target.checked })} />
          Packed
        </label>
        {type.verify && (
          <label className={`check big ${type.critical && !line.verified ? 'critical' : ''}`}>
            <input type="checkbox" checked={line.verified} onChange={(e) => update({ verified: e.target.checked })} />
            {type.verify}
          </label>
        )}
      </div>

      <div className="editor-actions">
        <button
          disabled={!trimmed}
          className={inLocker ? 'saved' : ''}
          title={trimmed ? 'Save name, notes and specs to your gear locker' : 'Enter a name first'}
          onClick={() =>
            dispatch({ type: 'locker/save', item: { typeId: type.id, name: trimmed, notes: line.notes, attrs: line.attrs, owner: ownerName } })
          }
        >
          {inLocker ? '★ In gear locker' : '☆ Save to gear locker'}
        </button>
        {line.qty > 0 ? (
          <button onClick={() => update({ qty: 0, packed: false })}>Not bringing</button>
        ) : (
          <button onClick={() => update({ qty: type.defaultQty })}>Bring it</button>
        )}
      </div>
    </div>
  );
}
