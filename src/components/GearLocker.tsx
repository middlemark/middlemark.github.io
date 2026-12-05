import { useEffect, useRef, useState } from 'react';
import { download } from '../export/download';
import { useT } from '../i18n';
import { lockerFileName, lockerToFile, mergeLocker, parseLockerFile } from '../share/locker';
import { useUI } from '../state/uiContext';
import { Menu } from './Menu';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { CragManager } from './CragManager';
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
  const { library } = useTripView();
  const [tab, setTab] = useState<'types' | 'crags'>('types');
  const { setMode } = useUI();
  const ref = useRef<HTMLDialogElement>(null);

  const m = useT();
  const L = m.locker;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog ref={ref} className="locker" onClose={onClose} onCancel={onClose}>
      <header>
        <h2>{L.title}</h2>
        <button className="icon" aria-label={m.common.close} onClick={onClose}>
          ×
        </button>
      </header>
      <div className="builder-modes" role="tablist">
        {/* Named gear lives on the inventory screen now: this opens it. */}
        <button onClick={() => (setMode('inventory'), onClose())}>
          {L.items(library.items.length)}
        </button>
        <button role="tab" aria-selected={tab === 'types'} className={tab === 'types' ? 'on' : ''} onClick={() => setTab('types')}>
          {L.types(library.customTypes.length)}
        </button>
        <button role="tab" aria-selected={tab === 'crags'} className={tab === 'crags' ? 'on' : ''} onClick={() => setTab('crags')}>
          {L.crags(library.crags.length)}
        </button>
      </div>

      {tab === 'types' ? (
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
        <CragManager onUse={onClose} />
      )}
    </dialog>
  );
}


/** Share the gear locker (saved gear and own gear types) as a file, or merge one in. */
export function LockerShareMenu() {
  const { state, dispatch } = useStore();
  const { toast } = useUI();
  const m = useT();
  const L = m.locker;
  const fileRef = useRef<HTMLInputElement>(null);
  const { library } = state;
  const empty = !library.items.length && !library.customTypes.length;

  const send = async () => {
    const name = lockerFileName();
    const text = lockerToFile(library);
    const file = new File([text], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], title: L.title });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
    }
    download(name, text, 'application/json');
    toast(L.downloaded);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (fileRef.current) fileRef.current.value = '';
    try {
      const r = mergeLocker(library, parseLockerFile(await file.text()));
      dispatch({ type: 'locker/setGear', items: r.library.items, customTypes: r.library.customTypes });
      toast(r.added || r.updated || r.types ? L.imported(r.added, r.updated, r.types) : L.importNothing);
    } catch {
      toast(L.notLockerFile);
    }
  };

  return (
    <>
      <Menu label={L.share} trigger={L.share} align="right">
        {(close) => (
          <>
            {empty ? (
              <p className="menu-note">{L.emptyShare}</p>
            ) : (
              <>
                <button role="menuitem" onClick={() => (close(), send())}>
                  <b>{L.send}</b>
                  <small>{L.sendHint}</small>
                </button>
                <button role="menuitem" onClick={() => (close(), download(lockerFileName(), lockerToFile(library), 'application/json'), toast(L.downloaded))}>
                  <b>{L.download}</b>
                  <small>{L.downloadHint}</small>
                </button>
              </>
            )}
            <button role="menuitem" onClick={() => (close(), fileRef.current?.click())}>
              <b>{L.importFile}</b>
              <small>{L.importHint}</small>
            </button>
          </>
        )}
      </Menu>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
    </>
  );
}
