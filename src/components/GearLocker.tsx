import { useEffect, useRef, useState } from 'react';
import { SECTION_META, SUBDOMAIN_META, UNIT_META } from '../domain/types';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { lockerListId } from './lockerListId';

/** One <datalist> per equipment type, powering name autocomplete on every row. */
export function LockerDatalists() {
  const { library } = useTripView();
  const byType = new Map<string, typeof library.items>();
  for (const item of library.items) byType.set(item.typeId, [...(byType.get(item.typeId) ?? []), item]);
  return (
    <>
      {[...byType].map(([typeId, items]) => (
        <datalist key={typeId} id={lockerListId(typeId)}>
          {items.map((i) => (
            <option key={i.id} value={i.name}>
              {[i.owner, i.notes].filter(Boolean).join(' · ')}
            </option>
          ))}
        </datalist>
      ))}
    </>
  );
}

export function GearLocker({ onClose }: { onClose: () => void }) {
  const { dispatch } = useStore();
  const { library, types } = useTripView();
  const [tab, setTab] = useState<'items' | 'types'>('items');
  const ref = useRef<HTMLDialogElement>(null);

  const typeList = [...types.values()].sort((a, b) => a.label.localeCompare(b.label));
  const [newType, setNewType] = useState(typeList[0]?.id ?? '');
  const [newName, setNewName] = useState('');
  const [newOwner, setNewOwner] = useState('');
  const [newNotes, setNewNotes] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const groups = new Map<string, typeof library.items>();
  for (const i of library.items) groups.set(i.typeId, [...(groups.get(i.typeId) ?? []), i]);

  return (
    <dialog ref={ref} className="locker" onClose={onClose} onCancel={onClose}>
      <header>
        <h2>My Gear Locker</h2>
        <button className="icon" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      <p className="locker-intro">
        Saved gear autocompletes in every trip's name fields and fills in notes &amp; specs. Stored only on this device.
      </p>
      <div className="builder-modes" role="tablist">
        <button role="tab" aria-selected={tab === 'items'} className={tab === 'items' ? 'on' : ''} onClick={() => setTab('items')}>
          Named gear ({library.items.length})
        </button>
        <button role="tab" aria-selected={tab === 'types'} className={tab === 'types' ? 'on' : ''} onClick={() => setTab('types')}>
          Custom types ({library.customTypes.length})
        </button>
      </div>

      {tab === 'items' ? (
        <>
          <form
            className="locker-add"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim() || !newType) return;
              dispatch({ type: 'locker/save', item: { typeId: newType, name: newName.trim(), notes: newNotes, attrs: {}, owner: newOwner } });
              setNewName('');
              setNewNotes('');
            }}
          >
            <select aria-label="Equipment type" value={newType} onChange={(e) => setNewType(e.target.value)}>
              {typeList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <input aria-label="Name / model" placeholder="Brand / model, e.g. Petzl Reverso" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <input aria-label="Notes" placeholder="Specs / notes" value={newNotes} onChange={(e) => setNewNotes(e.target.value)} />
            <input aria-label="Owner" placeholder="Owner" value={newOwner} onChange={(e) => setNewOwner(e.target.value)} />
            <button className="primary" type="submit">
              Add
            </button>
          </form>

          {!library.items.length && <p className="empty">No saved gear yet. Use ☆ on any row, or add gear above.</p>}
          {[...groups].map(([typeId, items]) => (
            <div className="locker-group" key={typeId}>
              <h3>{types.get(typeId)?.label ?? 'Unknown type'}</h3>
              {items.map((i) => (
                <div className="locker-item" key={i.id}>
                  <input aria-label="Name" value={i.name} onChange={(e) => dispatch({ type: 'locker/update', id: i.id, patch: { name: e.target.value } })} />
                  <input aria-label="Notes" placeholder="Notes" value={i.notes} onChange={(e) => dispatch({ type: 'locker/update', id: i.id, patch: { notes: e.target.value } })} />
                  <input aria-label="Owner" placeholder="Owner" value={i.owner} onChange={(e) => dispatch({ type: 'locker/update', id: i.id, patch: { owner: e.target.value } })} />
                  <span className="attrs">
                    {Object.entries(i.attrs)
                      .filter(([, v]) => v)
                      .map(([k, v]) => `${k.replace(/(M|Mm)$/, '')}: ${v}`)
                      .join(' · ')}
                  </span>
                  <button className="icon" aria-label="Delete" onClick={() => dispatch({ type: 'locker/remove', id: i.id })}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          ))}
        </>
      ) : (
        <>
          {!library.customTypes.length && <p className="empty">No custom types saved. Create one with "+ Add item or type" → New equipment type.</p>}
          {library.customTypes.map((t) => (
            <div className="locker-item type-item" key={t.id}>
              <strong>{t.label}</strong>
              <span className="attrs">
                {SECTION_META[t.section].title} · {SUBDOMAIN_META[t.subDomain]} · {t.allocation === 'perPerson' ? 'per person' : 'shared'} ·{' '}
                {UNIT_META[t.unit].short}
                {t.verify ? ` · check: ${t.verify}` : ''}
              </span>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!t.includeByDefault}
                  onChange={(e) => dispatch({ type: 'type/libraryUpdate', id: t.id, patch: { includeByDefault: e.target.checked } })}
                />
                In new trips
              </label>
              <button
                className="icon"
                aria-label="Delete type"
                onClick={() =>
                  confirm(`Remove "${t.label}" from your custom types? Existing trips keep their rows.`) && dispatch({ type: 'type/remove', id: t.id })
                }
              >
                ×
              </button>
            </div>
          ))}
        </>
      )}
    </dialog>
  );
}
