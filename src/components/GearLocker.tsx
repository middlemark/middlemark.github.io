import { useEffect, useRef, useState } from 'react';
import { formatPoint } from '../geo/parse';
import { typeText, useT } from '../i18n';
import { useUI } from '../state/uiContext';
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
  const [tab, setTab] = useState<'items' | 'types' | 'crags'>('items');
  const ref = useRef<HTMLDialogElement>(null);

  const m = useT();
  const L = m.locker;
  const typeList = [...types.values()].sort((a, b) => typeText(a, m).label.localeCompare(typeText(b, m).label, m.numberLocale));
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
        <h2>{L.title}</h2>
        <button className="icon" aria-label={m.common.close} onClick={onClose}>
          ×
        </button>
      </header>
      <p className="locker-intro">
        {L.intro}
      </p>
      <div className="builder-modes" role="tablist">
        <button role="tab" aria-selected={tab === 'items'} className={tab === 'items' ? 'on' : ''} onClick={() => setTab('items')}>
          {L.items(library.items.length)}
        </button>
        <button role="tab" aria-selected={tab === 'types'} className={tab === 'types' ? 'on' : ''} onClick={() => setTab('types')}>
          {L.types(library.customTypes.length)}
        </button>
        <button role="tab" aria-selected={tab === 'crags'} className={tab === 'crags' ? 'on' : ''} onClick={() => setTab('crags')}>
          {L.crags(library.crags.length)}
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
            <select aria-label={m.builder.type} value={newType} onChange={(e) => setNewType(e.target.value)}>
              {typeList.map((t) => (
                <option key={t.id} value={t.id}>
                  {typeText(t, m).label}
                </option>
              ))}
            </select>
            <input aria-label={m.editor.name} placeholder={L.namePlaceholder} value={newName} onChange={(e) => setNewName(e.target.value)} />
            <input aria-label={L.notes} placeholder={L.notesPlaceholder} value={newNotes} onChange={(e) => setNewNotes(e.target.value)} />
            <input aria-label={L.owner} placeholder={L.owner} value={newOwner} onChange={(e) => setNewOwner(e.target.value)} />
            <button className="primary" type="submit">
              {m.common.add}
            </button>
          </form>

          {!library.items.length && <p className="empty">{L.empty}</p>}
          {[...groups].map(([typeId, items]) => (
            <div className="locker-group" key={typeId}>
              <h3>{(() => { const t = types.get(typeId); return t ? typeText(t, m).label : L.unknownType; })()}</h3>
              {items.map((i) => (
                <div className="locker-item" key={i.id}>
                  <input aria-label={L.name} value={i.name} onChange={(e) => dispatch({ type: 'locker/update', id: i.id, patch: { name: e.target.value } })} />
                  <input aria-label={L.notes} placeholder={L.notes} value={i.notes} onChange={(e) => dispatch({ type: 'locker/update', id: i.id, patch: { notes: e.target.value } })} />
                  <input aria-label={L.owner} placeholder={L.owner} value={i.owner} onChange={(e) => dispatch({ type: 'locker/update', id: i.id, patch: { owner: e.target.value } })} />
                  <span className="attrs">
                    {Object.entries(i.attrs)
                      .filter(([, v]) => v)
                      .map(([k, v]) => `${k.replace(/(M|Mm)$/, '')}: ${v}`)
                      .join(' · ')}
                  </span>
                  <button className="icon" aria-label={m.common.remove} onClick={() => dispatch({ type: 'locker/remove', id: i.id })}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          ))}
        </>
      ) : tab === 'types' ? (
        <>
          {!library.customTypes.length && <p className="empty">{L.noTypes}</p>}
          {library.customTypes.map((t) => (
            <div className="locker-item type-item" key={t.id}>
              <strong>{t.label}</strong>
              <span className="attrs">
                {m.sections[t.section].title} · {m.domains[t.subDomain]} · {t.allocation === 'perPerson' ? L.perPerson : L.shared} ·{' '}
                {m.units[t.unit].short}
                {t.verify ? ` · ${L.check(t.verify)}` : ''}
              </span>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!t.includeByDefault}
                  onChange={(e) => dispatch({ type: 'type/libraryUpdate', id: t.id, patch: { includeByDefault: e.target.checked } })}
                />
                {L.inNewTrips}
              </label>
              <button
                className="icon"
                aria-label={L.deleteType}
                onClick={() =>
                  confirm(L.deleteTypeConfirm(t.label)) && dispatch({ type: 'type/remove', id: t.id })
                }
              >
                ×
              </button>
            </div>
          ))}
        </>
      ) : (
        <CragList onUse={onClose} />
      )}
    </dialog>
  );
}

/** Saved crags: rename, add notes, reuse on the current trip, or delete. */
function CragList({ onUse }: { onUse: () => void }) {
  const { state, dispatch } = useStore();
  const { toast } = useUI();
  const m = useT();
  const L = m.locker;
  const crags = [...state.library.crags].sort((a, b) => a.name.localeCompare(b.name, m.numberLocale));
  if (!crags.length) return <p className="empty">{L.noCrags}</p>;
  return (
    <div className="crag-list">
      {crags.map((c) => {
        const at = c.base ?? c.parking;
        return (
          <div className="locker-item crag-item" key={c.id}>
            <input aria-label={m.trip.crag} value={c.name} onChange={(e) => dispatch({ type: 'crag/update', id: c.id, patch: { name: e.target.value } })} />
            <input
              aria-label={L.notes}
              placeholder={L.cragNotes}
              value={c.notes}
              onChange={(e) => dispatch({ type: 'crag/update', id: c.id, patch: { notes: e.target.value } })}
            />
            <span className="attrs" dir="ltr">
              {at ? formatPoint(at) : ''}
              {c.maxRappelM ? ` · ↧${c.maxRappelM} ${m.attrs.lengthM.unit}` : ''}
            </span>
            <button
              onClick={() => {
                dispatch({ type: 'trip/useCrag', crag: c });
                toast(m.location.filled(c.name));
                onUse();
              }}
            >
              {L.useCrag}
            </button>
            <button className="icon" aria-label={L.deleteCrag} onClick={() => confirm(L.deleteCragConfirm(c.name)) && dispatch({ type: 'crag/remove', id: c.id })}>
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
