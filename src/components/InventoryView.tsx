import { useState } from 'react';
import { ageYears, itemFlags, todayIso, type ItemFlag } from '../domain/inventory';
import type { GearCondition, GearLockerItem } from '../domain/types';
import { uid } from '../engine/allocation';
import { typeText, useT } from '../i18n';
import { formatDate } from '../i18n/date';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { DateField } from './DateField';
import { LockerShareMenu } from './GearLocker';

const CONDITIONS: GearCondition[] = ['good', 'worn', 'retire'];
const FLAG_ORDER: ItemFlag[] = ['retire', 'retireSoon', 'inspect'];

/** Personal gear inventory: every item with its details and dates, grouped by gear type. */
export function InventoryView() {
  const { state } = useStore();
  const { types, trip } = useTripView();
  const m = useT();
  const I = m.inventory;
  const items = state.library.items;
  const [owner, setOwner] = useState('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);

  const label = (typeId: string) => {
    const t = types.get(typeId);
    return t ? typeText(t, m).label : I.unknownType;
  };
  const owners = [...new Set([...items.map((i) => i.owner.trim()), ...trip.climbers.slice(0, trip.partySize).map((c) => c.name.trim())].filter(Boolean))];
  const q = query.trim().toLowerCase();
  const shown = items.filter(
    (i) =>
      (!owner || i.owner.trim() === owner) &&
      (!q || [i.name, i.notes, i.serial, i.size, i.owner, label(i.typeId)].some((v) => v?.toLowerCase().includes(q))),
  );
  const groups = new Map<string, GearLockerItem[]>();
  for (const i of shown) groups.set(i.typeId, [...(groups.get(i.typeId) ?? []), i]);
  const sorted = [...groups].sort(([a], [b]) => label(a).localeCompare(label(b), m.numberLocale));
  const flagCounts = FLAG_ORDER.map((f) => [f, shown.filter((i) => itemFlags(i).includes(f)).length] as const).filter(([, n]) => n);

  return (
    <section className="card inventory">
      <header className="inventory-head">
        <div>
          <h2>{I.title}</h2>
          <p className="locker-intro">{I.intro}</p>
        </div>
        <div className="inventory-actions">
          <button className="primary" onClick={() => setEditing('new')}>
            {I.add}
          </button>
          <LockerShareMenu />
        </div>
      </header>

      <div className="inventory-tools">
        <select aria-label={I.owner} value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="">{I.allOwners}</option>
          {owners.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
        <input type="search" aria-label={I.search} placeholder={I.search} value={query} onChange={(e) => setQuery(e.target.value)} />
        {flagCounts.map(([f, n]) => (
          <span key={f} className={`inv-flag ${f}`}>
            {I.flags[f]} · {n}
          </span>
        ))}
      </div>

      {editing === 'new' && <ItemForm owners={owners} defaultOwner={owner} onDone={() => setEditing(null)} />}

      {!items.length && editing !== 'new' && <p className="empty">{I.empty}</p>}
      {items.length > 0 && !shown.length && <p className="empty">{I.noMatch}</p>}

      {sorted.map(([typeId, list]) => (
        <div className="locker-group" key={typeId}>
          <h3>{label(typeId)}</h3>
          {list.map((i) =>
            editing === i.id ? (
              <ItemForm key={i.id} item={i} owners={owners} onDone={() => setEditing(null)} />
            ) : (
              <ItemCard key={i.id} item={i} onEdit={() => setEditing(i.id)} />
            ),
          )}
        </div>
      ))}
    </section>
  );
}

function ItemCard({ item, onEdit }: { item: GearLockerItem; onEdit: () => void }) {
  const { dispatch } = useStore();
  const m = useT();
  const I = m.inventory;
  const flags = itemFlags(item);
  const age = ageYears(item);
  const dates = [
    item.manufactured && I.madeOn(formatDate(item.manufactured)),
    item.purchased && I.boughtOn(formatDate(item.purchased)),
    age !== null && I.age(age),
    item.inspected && I.inspectedOn(formatDate(item.inspected)),
    item.retireBy && I.retireOn(formatDate(item.retireBy)),
  ].filter(Boolean);
  const details = [item.owner, item.count && item.count > 1 && `×${item.count}`, item.size, item.serial && `#${item.serial}`, item.condition && item.condition !== 'good' && I.conditions[item.condition]].filter(Boolean);

  return (
    <div className={`inv-item ${flags.includes('retire') ? 'retire' : ''}`}>
      <button className="inv-main" onClick={onEdit} title={I.edit}>
        <b>{item.name}</b>
        {details.length > 0 && <span>{details.join(' · ')}</span>}
        {dates.length > 0 && <small>{dates.join(' · ')}</small>}
        {item.notes && <small className="inv-notes">{item.notes}</small>}
      </button>
      <span className="inv-side">
        {flags.map((f) => (
          <span key={f} className={`inv-flag ${f}`}>
            {I.flags[f]}
          </span>
        ))}
        {flags.includes('inspect') && (
          <button onClick={() => dispatch({ type: 'locker/update', id: item.id, patch: { inspected: todayIso() } })}>{I.inspectedToday}</button>
        )}
      </span>
    </div>
  );
}

/** Add or edit one item. Changes apply on Save. */
function ItemForm({ item, owners, defaultOwner = '', onDone }: { item?: GearLockerItem; owners: string[]; defaultOwner?: string; onDone: () => void }) {
  const { dispatch } = useStore();
  const { types } = useTripView();
  const m = useT();
  const I = m.inventory;
  const typeList = [...types.values()].sort((a, b) => typeText(a, m).label.localeCompare(typeText(b, m).label, m.numberLocale));
  const [d, setD] = useState<GearLockerItem>(
    item ?? { id: uid('g_'), typeId: typeList[0]?.id ?? '', name: '', notes: '', attrs: {}, owner: defaultOwner },
  );
  const set = (patch: Partial<GearLockerItem>) => setD((x) => ({ ...x, ...patch }));
  const text = (k: 'size' | 'serial') => (e: React.ChangeEvent<HTMLInputElement>) => set({ [k]: e.target.value || undefined });
  const dateField = (k: 'manufactured' | 'purchased' | 'inspected' | 'retireBy', max?: string) => (
    <label className="field">
      <span>{I[k]}</span>
      <DateField value={d[k] ?? ''} max={max} label={I[k]} onChange={(v) => set({ [k]: v || undefined })} />
    </label>
  );
  const tenYears = () => {
    const from = d.manufactured ?? d.purchased;
    if (from) set({ retireBy: `${Number(from.slice(0, 4)) + 10}${from.slice(4)}` });
  };

  const save = () => {
    if (!d.name.trim() || !d.typeId) return;
    const clean = { ...d, name: d.name.trim(), owner: d.owner.trim() };
    if (item) dispatch({ type: 'locker/update', id: item.id, patch: clean });
    else dispatch({ type: 'inventory/add', item: clean });
    onDone();
  };

  return (
    <form
      className="inv-form"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="inv-grid">
        <label className="field">
          <span>{I.type}</span>
          <select value={d.typeId} onChange={(e) => set({ typeId: e.target.value })}>
            {typeList.map((t) => (
              <option key={t.id} value={t.id}>
                {typeText(t, m).label}
              </option>
            ))}
          </select>
        </label>
        <label className="field span-2">
          <span>{I.name}</span>
          <input required value={d.name} placeholder={m.locker.namePlaceholder} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label className="field">
          <span>{I.owner}</span>
          <input list="inventory-owners" value={d.owner} onChange={(e) => set({ owner: e.target.value })} />
          <datalist id="inventory-owners">
            {owners.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>{I.count}</span>
          <input type="number" min={1} step={1} value={d.count ?? 1} onChange={(e) => set({ count: Math.max(1, Math.round(Number(e.target.value) || 1)) > 1 ? Math.round(Number(e.target.value)) : undefined })} />
        </label>
        <label className="field">
          <span>{I.size}</span>
          <input value={d.size ?? ''} onChange={text('size')} />
        </label>
        <label className="field">
          <span>{I.serial}</span>
          <input dir="ltr" value={d.serial ?? ''} onChange={text('serial')} />
        </label>
        <label className="field">
          <span>{I.condition}</span>
          <select value={d.condition ?? 'good'} onChange={(e) => set({ condition: e.target.value === 'good' ? undefined : (e.target.value as GearCondition) })}>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {I.conditions[c]}
              </option>
            ))}
          </select>
        </label>
        {dateField('manufactured', todayIso())}
        {dateField('purchased', todayIso())}
        <div className="field">
          {dateField('inspected', todayIso())}
          <button type="button" className="link-btn" onClick={() => set({ inspected: todayIso() })}>
            {I.inspectedToday}
          </button>
        </div>
        <div className="field">
          {dateField('retireBy')}
          {(d.manufactured || d.purchased) && (
            <button type="button" className="link-btn" onClick={tenYears}>
              {I.tenYears}
            </button>
          )}
        </div>
        <label className="field span-all">
          <span>{I.notes}</span>
          <input value={d.notes} placeholder={m.locker.notesPlaceholder} onChange={(e) => set({ notes: e.target.value })} />
        </label>
      </div>
      <div className="inv-form-actions">
        {item && (
          <button
            type="button"
            className="danger-text"
            onClick={() => {
              if (confirm(I.removeConfirm(item.name))) {
                dispatch({ type: 'locker/remove', id: item.id });
                onDone();
              }
            }}
          >
            {I.remove}
          </button>
        )}
        <span className="footer-right">
          <button type="button" onClick={onDone}>
            {m.common.cancel}
          </button>
          <button className="primary" type="submit" disabled={!d.name.trim()}>
            {I.save}
          </button>
        </span>
      </div>
    </form>
  );
}
