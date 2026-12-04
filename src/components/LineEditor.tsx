import { UNIT_META, type ChecklistLine, type ClimberId, type EquipmentType } from '../domain/types';
import { attrLabel, typeText, useT } from '../i18n';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { lockerListId } from './lockerListId';

/** All editable fields of one checklist line (used inside the drawer). */
export function LineEditor({ line, type, ownerName }: { line: ChecklistLine; type: EquipmentType; ownerName: string }) {
  const { dispatch } = useStore();
  const { library, analysis, trip } = useTripView();
  const update = (patch: Partial<ChecklistLine>) => dispatch({ type: 'line/update', id: line.id, patch });
  const m = useT();
  const E = m.editor;
  const text = typeText(type, m);
  const unit = UNIT_META[type.unit];
  const trimmed = line.name.trim();
  // Per-person gear counted in items can be borrowed from a teammate on this trip.
  const teammates = line.climberId && type.unit === 'count' ? analysis.climbers.filter((c) => c.id !== line.climberId) : [];
  const lender = analysis.climbers.find((c) => c.id === line.borrowedFrom);
  // The lender's row in this gear row must hold one for them plus one for each borrower.
  const lenderLine = lender && trip.lines.find((l) => l.groupId === line.groupId && l.climberId === lender.id);
  const lenderHas = lenderLine && !lenderLine.borrowedFrom ? lenderLine.qty : 0;
  const lenderNeeds = lender
    ? Math.max(1, type.defaultQty) +
      trip.lines
        .filter((l) => l.groupId === line.groupId && l.borrowedFrom === lender.id && analysis.climbers.some((c) => c.id === l.climberId))
        .reduce((s, l) => s + Math.max(0, l.qty), 0)
    : 0;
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
          <span>{E.name}</span>
          <input list={lockerListId(type.id)} placeholder={text.hint ?? E.namePlaceholder} value={line.name} onChange={(e) => onName(e.target.value)} />
        </label>
        <label className="field qty-field">
          <span>{type.unit === 'count' ? E.qty : m.units[type.unit].short}</span>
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
          {(type.attrs ?? []).map((a) => {
            const al = attrLabel(a.key, a.label, m);
            const u = al.unit ?? a.unit;
            return (
            <label className="field" key={a.key}>
              <span>
                {al.label}
                {u ? ` (${u})` : ''}
              </span>
              <input inputMode="decimal" value={line.attrs[a.key] ?? ''} onChange={(e) => update({ attrs: { ...line.attrs, [a.key]: e.target.value } })} />
            </label>
            );
          })}
        </div>
      )}

      <label className="field">
        <span>{E.notes}</span>
        <input value={line.notes} placeholder={E.notesPlaceholder} onChange={(e) => update({ notes: e.target.value })} />
      </label>

      <div className="editor-checks">
        <label className="check big">
          <input type="checkbox" checked={line.packed} disabled={line.qty <= 0 || !!lender} onChange={(e) => update({ packed: e.target.checked })} />
          {E.packed}
        </label>
        {teammates.length > 0 && (
          <label className="borrow-field">
            <span>{E.borrowedFrom}</span>
            <select
              value={line.borrowedFrom ?? ''}
              disabled={line.qty <= 0}
              // Own gear is stored as absent, so links and comparisons don't see an empty value.
              onChange={(e) => update({ borrowedFrom: (e.target.value || undefined) as ClimberId | undefined, packed: false })}
            >
              <option value="">{E.notBorrowed}</option>
              {teammates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {type.verify && (
          <label className={`check big ${type.critical && !line.verified ? 'critical' : ''}`}>
            <input type="checkbox" checked={line.verified} onChange={(e) => update({ verified: e.target.checked })} />
            {text.verify}
          </label>
        )}
      </div>

      {lender && <p className="borrow-note">{E.borrowedNote(lender.name)}</p>}
      {lender && lenderHas < lenderNeeds && (
        <p className="borrow-note warn">
          {E.lenderShort(lender.name, lenderHas, lenderNeeds)}{' '}
          {lenderLine && (
            <button onClick={() => dispatch({ type: 'line/update', id: lenderLine.id, patch: { qty: lenderNeeds, borrowedFrom: undefined } })}>
              {E.raiseLender(lender.name, lenderNeeds)}
            </button>
          )}
        </p>
      )}

      <div className="editor-actions">
        <button
          disabled={!trimmed}
          className={inLocker ? 'saved' : ''}
          title={trimmed ? E.saveTitle : E.nameFirst}
          onClick={() =>
            dispatch({ type: 'locker/save', item: { typeId: type.id, name: trimmed, notes: line.notes, attrs: line.attrs, owner: ownerName } })
          }
        >
          {inLocker ? E.inLocker : E.saveToLocker}
        </button>
        {line.qty > 0 ? (
          <button onClick={() => update({ qty: 0, packed: false })}>{E.notBringing}</button>
        ) : (
          <button onClick={() => update({ qty: type.defaultQty })}>{E.bringIt}</button>
        )}
      </div>
    </div>
  );
}
