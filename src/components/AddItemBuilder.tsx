import { useMemo, useState } from 'react';
import {
  UNIT_META,
  type Allocation,
  type EquipmentType,
  type SectionId,
  type SubDomain,
  type Unit,
} from '../domain/types';
import { uid } from '../engine/allocation';
import { typeText, useT } from '../i18n';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { lockerListId } from './lockerListId';

type Mode = 'variant' | 'type';

export function AddItemBuilder({ section, domain, onClose }: { section: SectionId; domain: SubDomain; onClose: () => void }) {
  const { dispatch } = useStore();
  const { types } = useTripView();
  const m = useT();
  const B = m.builder;
  const [mode, setMode] = useState<Mode>('variant');

  const panelTypes = useMemo(
    () => [...types.values()].filter((t) => t.section === section && t.subDomain === domain).sort((a, b) => typeText(a, m).label.localeCompare(typeText(b, m).label, m.numberLocale)),
    [types, section, domain, m],
  );

  // Mode A — named variant of an existing type
  const [typeId, setTypeId] = useState(panelTypes[0]?.id ?? '');
  const chosen = types.get(typeId);
  const [name, setName] = useState('');
  const [qty, setQty] = useState<number | ''>('');
  const [saveItem, setSaveItem] = useState(false);

  // Mode B — new equipment type
  const [label, setLabel] = useState('');
  const [tSection, setTSection] = useState<SectionId>(section);
  const [tDomain, setTDomain] = useState<SubDomain>(domain);
  const [allocation, setAllocation] = useState<Allocation>(section === 'shared' ? 'shared' : 'perPerson');
  const [unit, setUnit] = useState<Unit>('count');
  const [verify, setVerify] = useState('');
  const [critical, setCritical] = useState(false);
  const [saveType, setSaveType] = useState(true);
  const [includeByDefault, setIncludeByDefault] = useState(false);

  const effectiveQty = (fallback: number) => (qty === '' ? fallback : qty);

  const submitVariant = () => {
    if (!chosen) return;
    const finalQty = effectiveQty(chosen.defaultQty);
    dispatch({ type: 'line/add', typeId: chosen.id, name: name.trim(), qty: finalQty });
    if (saveItem && name.trim()) {
      dispatch({ type: 'locker/save', item: { typeId: chosen.id, name: name.trim(), notes: '', attrs: {}, owner: '' } });
    }
    onClose();
  };

  const submitType = () => {
    if (!label.trim()) return;
    const defaultQty = unit === 'liters' ? 1 : unit === 'kcal' ? 300 : 1;
    const equipmentType: EquipmentType = {
      id: uid('ct_'),
      label: label.trim(),
      section: tSection,
      subDomain: tDomain,
      allocation,
      unit,
      defaultQty,
      verify: verify.trim() || undefined,
      critical: verify.trim() ? critical : undefined,
      builtin: false,
      includeByDefault: saveType ? includeByDefault : undefined,
    };
    dispatch({ type: 'type/create', equipmentType, save: saveType, name: name.trim(), qty: effectiveQty(defaultQty) });
    onClose();
  };

  return (
    <form
      className="builder"
      onSubmit={(e) => {
        e.preventDefault();
        if (mode === 'variant') submitVariant();
        else submitType();
      }}
    >
      <div className="builder-modes" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'variant'} className={mode === 'variant' ? 'on' : ''} onClick={() => setMode('variant')}>
          {B.variantMode}
        </button>
        <button type="button" role="tab" aria-selected={mode === 'type'} className={mode === 'type' ? 'on' : ''} onClick={() => setMode('type')}>
          {B.typeMode}
        </button>
      </div>

      {mode === 'variant' ? (
        <div className="builder-grid">
          <label className="field">
            <span>{B.type}</span>
            <select value={typeId} onChange={(e) => setTypeId(e.target.value)} required>
              {panelTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {typeText(t, m).label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{B.name}</span>
            <input
              autoFocus
              value={name}
              list={chosen ? lockerListId(chosen.id) : undefined}
              placeholder={B.variantPlaceholder}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="field narrow">
            <span>{chosen ? m.units[chosen.unit].label : B.qty}</span>
            <input
              type="number"
              min={0}
              step={chosen ? UNIT_META[chosen.unit].step : 1}
              value={qty}
              placeholder={String(chosen?.defaultQty ?? 1)}
              onChange={(e) => setQty(e.target.value === '' ? '' : Math.max(0, parseFloat(e.target.value) || 0))}
            />
          </label>
          {chosen && (
            <p className="builder-note">
              {chosen.allocation === 'perPerson' ? B.perPersonNote : B.sharedNote}
            </p>
          )}
          <label className="check">
            <input type="checkbox" checked={saveItem} onChange={(e) => setSaveItem(e.target.checked)} /> {B.saveItem}
          </label>
        </div>
      ) : (
        <div className="builder-grid">
          <label className="field">
            <span>{B.typeName}</span>
            <input autoFocus required value={label} placeholder={B.typeNamePlaceholder} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <label className="field">
            <span>{B.section}</span>
            <select
              value={tSection}
              onChange={(e) => {
                const s = e.target.value as SectionId;
                setTSection(s);
                setAllocation(s === 'shared' ? 'shared' : 'perPerson');
              }}
            >
              {(Object.keys(m.sections) as SectionId[]).map((s) => (
                <option key={s} value={s}>
                  {m.sections[s].title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{B.subDomain}</span>
            <select value={tDomain} onChange={(e) => setTDomain(e.target.value as SubDomain)}>
              {(Object.keys(m.domains) as SubDomain[]).map((d) => (
                <option key={d} value={d}>
                  {m.domains[d]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{B.allocation}</span>
            <select value={allocation} onChange={(e) => setAllocation(e.target.value as Allocation)}>
              <option value="perPerson">{B.perPerson}</option>
              <option value="shared">{B.shared}</option>
            </select>
          </label>
          <label className="field">
            <span>{B.unit}</span>
            <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
              {(Object.keys(UNIT_META) as Unit[]).map((u) => (
                <option key={u} value={u}>
                  {m.units[u].label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{B.firstItem}</span>
            <input value={name} placeholder={B.firstItemPlaceholder} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field narrow">
            <span>{B.qty}</span>
            <input
              type="number"
              min={0}
              step={UNIT_META[unit].step}
              value={qty}
              placeholder={unit === 'kcal' ? '300' : '1'}
              onChange={(e) => setQty(e.target.value === '' ? '' : Math.max(0, parseFloat(e.target.value) || 0))}
            />
          </label>
          <label className="field">
            <span>{B.verify}</span>
            <input value={verify} placeholder={B.verifyPlaceholder} onChange={(e) => setVerify(e.target.value)} />
          </label>
          {verify.trim() && (
            <label className="check">
              <input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} /> {B.critical}
            </label>
          )}
          {unit === 'liters' && <p className="builder-note">{B.litersNote}</p>}
          <label className="check">
            <input type="checkbox" checked={saveType} onChange={(e) => setSaveType(e.target.checked)} /> {B.saveType}
          </label>
          {saveType && (
            <label className="check">
              <input type="checkbox" checked={includeByDefault} onChange={(e) => setIncludeByDefault(e.target.checked)} /> {B.includeByDefault}
            </label>
          )}
        </div>
      )}

      <div className="builder-actions">
        <button type="button" onClick={onClose}>
          {m.common.cancel}
        </button>
        <button type="submit" className="primary">
          {mode === 'variant' ? B.addItem : B.createType}
        </button>
      </div>
    </form>
  );
}
