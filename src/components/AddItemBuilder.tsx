import { useMemo, useState } from 'react';
import {
  SECTION_META,
  SUBDOMAIN_META,
  UNIT_META,
  type Allocation,
  type EquipmentType,
  type SectionId,
  type SubDomain,
  type Unit,
} from '../domain/types';
import { uid } from '../engine/allocation';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { lockerListId } from './lockerListId';

type Mode = 'variant' | 'type';

export function AddItemBuilder({ section, domain, onClose }: { section: SectionId; domain: SubDomain; onClose: () => void }) {
  const { dispatch } = useStore();
  const { types } = useTripView();
  const [mode, setMode] = useState<Mode>('variant');

  const panelTypes = useMemo(
    () => [...types.values()].filter((t) => t.section === section && t.subDomain === domain).sort((a, b) => a.label.localeCompare(b.label)),
    [types, section, domain],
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
          Named item of existing type
        </button>
        <button type="button" role="tab" aria-selected={mode === 'type'} className={mode === 'type' ? 'on' : ''} onClick={() => setMode('type')}>
          New equipment type
        </button>
      </div>

      {mode === 'variant' ? (
        <div className="builder-grid">
          <label className="field">
            <span>Equipment type</span>
            <select value={typeId} onChange={(e) => setTypeId(e.target.value)} required>
              {panelTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Name / model</span>
            <input
              autoFocus
              value={name}
              list={chosen ? lockerListId(chosen.id) : undefined}
              placeholder="e.g. 24cm alpine draws"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="field narrow">
            <span>{chosen ? UNIT_META[chosen.unit].label : 'Qty'}</span>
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
              {chosen.allocation === 'perPerson' ? 'Per person: a row is added for every climber.' : 'Shared team gear: one row with a carrier.'}
            </p>
          )}
          <label className="check">
            <input type="checkbox" checked={saveItem} onChange={(e) => setSaveItem(e.target.checked)} /> Save to My Gear Locker
          </label>
        </div>
      ) : (
        <div className="builder-grid">
          <label className="field">
            <span>Type name</span>
            <input autoFocus required value={label} placeholder="e.g. Stick Clip, Knee Pad, Electrolyte Tabs" onChange={(e) => setLabel(e.target.value)} />
          </label>
          <label className="field">
            <span>Section</span>
            <select
              value={tSection}
              onChange={(e) => {
                const s = e.target.value as SectionId;
                setTSection(s);
                setAllocation(s === 'shared' ? 'shared' : 'perPerson');
              }}
            >
              {(Object.keys(SECTION_META) as SectionId[]).map((s) => (
                <option key={s} value={s}>
                  {SECTION_META[s].title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Sub-domain</span>
            <select value={tDomain} onChange={(e) => setTDomain(e.target.value as SubDomain)}>
              {(Object.keys(SUBDOMAIN_META) as SubDomain[]).map((d) => (
                <option key={d} value={d}>
                  {SUBDOMAIN_META[d]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Allocation</span>
            <select value={allocation} onChange={(e) => setAllocation(e.target.value as Allocation)}>
              <option value="perPerson">Per person (one per climber)</option>
              <option value="shared">Shared team gear (with carrier)</option>
            </select>
          </label>
          <label className="field">
            <span>Tracking unit</span>
            <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
              {(Object.keys(UNIT_META) as Unit[]).map((u) => (
                <option key={u} value={u}>
                  {UNIT_META[u].label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>First item name (optional)</span>
            <input value={name} placeholder="e.g. Beta Stick Evo" onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field narrow">
            <span>Qty</span>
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
            <span>Verification check (optional)</span>
            <input value={verify} placeholder="e.g. Gate checked" onChange={(e) => setVerify(e.target.value)} />
          </label>
          {verify.trim() && (
            <label className="check">
              <input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} /> Safety-critical (pre-climb gate)
            </label>
          )}
          {unit === 'liters' && <p className="builder-note">Liters entries count toward the hydration check.</p>}
          <label className="check">
            <input type="checkbox" checked={saveType} onChange={(e) => setSaveType(e.target.checked)} /> Save to My Custom Types
          </label>
          {saveType && (
            <label className="check">
              <input type="checkbox" checked={includeByDefault} onChange={(e) => setIncludeByDefault(e.target.checked)} /> Include in every new trip
            </label>
          )}
        </div>
      )}

      <div className="builder-actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary">
          {mode === 'variant' ? 'Add item' : 'Create type'}
        </button>
      </div>
    </form>
  );
}
