import { DateField } from './DateField';
import { formatDate } from '../i18n/date';
import { MiddlemarkSpinner } from './MiddlemarkLogo';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { loadCommunityCrags } from '../crags/community';
import { mergeCrags, parseCragFile } from '../crags/format';
import { cragTitle, languageName, NAME_LANGUAGES, otherNames } from '../crags/names';
import type { CragRecord, GeoPoint } from '../domain/types';
import { uid } from '../engine/allocation';
import { formatPoint, parseLocation } from '../geo/parse';
import { useI18n, useT } from '../i18n';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import type { PointKind } from './LocationMap';
import { CragShareMenu } from './CragShareMenu';

const LocationMap = lazy(() => import('./LocationMap'));

/** Saved and community crags: create, edit, import, share with friends, submit to the community list. */
export function CragManager({ onUse }: { onUse: () => void }) {
  const { state, dispatch } = useStore();
  const { toast } = useUI();
  const m = useT();
  const C = m.crags;
  const [editing, setEditing] = useState<CragRecord | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [community, setCommunity] = useState<CragRecord[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    loadCommunityCrags().then((list) => live && setCommunity(list));
    return () => {
      live = false;
    };
  }, []);

  if (editing) return <CragEditor crag={editing} onDone={() => setEditing(null)} />;

  const all = [...state.library.crags].sort((a, b) => a.name.localeCompare(b.name, m.numberLocale));
  const savedIds = new Set(all.map((c) => c.id));
  const saved = all.filter((c) => !c.archived);
  const archived = all.filter((c) => c.archived);
  const communityOnly = community.filter((c) => !savedIds.has(c.id)).sort((a, b) => a.name.localeCompare(b.name, m.numberLocale));
  const chosen = saved.filter((c) => selected.has(c.id));
  const toggle = (id: string) => setSelected((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));

  /** Archive is local: it hides the crag on this device and doesn't count as an edit. */
  const archive = (c: CragRecord, on: boolean) => {
    dispatch({ type: 'crag/put', crag: { ...c, archived: on || undefined } });
    setSelected((s) => new Set([...s].filter((x) => x !== c.id)));
    toast(on ? C.archivedToast(c.name) : C.restored(c.name));
  };

  const use = (c: CragRecord) => {
    dispatch({ type: 'trip/useCrag', crag: c });
    toast(m.location.filled(c.name));
    onUse();
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { crags, skipped } = parseCragFile(await file.text());
      if (!crags.length) toast(C.importNone);
      else {
        const r = mergeCrags(state.library.crags, crags);
        dispatch({ type: 'crag/setAll', crags: r.crags });
        toast([C.imported(r.added, r.updated, r.kept), skipped ? C.skipped(skipped) : ''].filter(Boolean).join(' · '));
      }
    } catch {
      toast(C.notCragFile);
    }
    if (fileRef.current) fileRef.current.value = '';
  };


  return (
    <div className="crag-manager">
      <p className="locker-intro">{C.intro}</p>
      <div className="crag-toolbar">
        <button className="primary" onClick={() => setEditing({ id: uid('cr_'), name: '', notes: '' })}>
          {C.newCrag}
        </button>
        <button onClick={() => fileRef.current?.click()}>{C.importFile}</button>
        <input ref={fileRef} type="file" accept=".geojson,.json,application/geo+json,application/json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        <span className="crag-selected">{chosen.length > 0 && C.selected(chosen.length)}</span>
        <CragShareMenu getCrags={() => chosen} empty={chosen.length ? undefined : C.selectFirst} />
      </div>

      {!saved.length && <p className="empty">{m.locker.noCrags}</p>}
      {saved.length > 0 && (
        <ul className="crag-rows">
          <li className="crag-row head">
            <label className="check">
              <input
                type="checkbox"
                checked={chosen.length === saved.length}
                ref={(el) => {
                  if (el) el.indeterminate = chosen.length > 0 && chosen.length < saved.length;
                }}
                onChange={(e) => setSelected(new Set(e.target.checked ? saved.map((c) => c.id) : []))}
              />
              {C.selectAll}
            </label>
          </li>
          {saved.map((c) => (
            <CragRow key={c.id} crag={c} checked={selected.has(c.id)} onCheck={() => toggle(c.id)}>
              <button onClick={() => use(c)}>{m.locker.useCrag}</button>
              <button onClick={() => setEditing(c)}>{C.edit}</button>
              <button onClick={() => archive(c, true)}>{C.archive}</button>
              <button
                className="icon"
                aria-label={m.locker.deleteCrag}
                onClick={() => confirm(m.locker.deleteCragConfirm(c.name)) && dispatch({ type: 'crag/remove', id: c.id })}
              >
                ×
              </button>
            </CragRow>
          ))}
        </ul>
      )}

      {archived.length > 0 && (
        <details className="crag-archive">
          <summary>{C.archivedList(archived.length)}</summary>
          <ul className="crag-rows">
            {archived.map((c) => (
              <CragRow key={c.id} crag={c}>
                <button onClick={() => archive(c, false)}>{C.restore}</button>
                <button
                  className="icon"
                  aria-label={m.locker.deleteCrag}
                  onClick={() => confirm(m.locker.deleteCragConfirm(c.name)) && dispatch({ type: 'crag/remove', id: c.id })}
                >
                  ×
                </button>
              </CragRow>
            ))}
          </ul>
        </details>
      )}

      {communityOnly.length > 0 && (
        <>
          <h3 className="crag-section">{C.communityList(communityOnly.length)}</h3>
          <p className="locker-intro">{C.communityHint}</p>
          <ul className="crag-rows">
            {communityOnly.map((c) => (
              <CragRow key={c.id} crag={c}>
                <button onClick={() => use(c)}>{m.locker.useCrag}</button>
                <button onClick={() => setEditing({ ...c })}>{C.correct}</button>
              </CragRow>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function CragRow({ crag: c, checked, onCheck, children }: { crag: CragRecord; checked?: boolean; onCheck?: () => void; children: React.ReactNode }) {
  const { m, locale } = useI18n();
  const C = m.crags;
  const at = c.base ?? c.parking;
  return (
    <li className="crag-row">
      {onCheck ? <input type="checkbox" aria-label={c.name} checked={checked} onChange={onCheck} /> : <span />}
      <div className="crag-info">
        <b>
          {cragTitle(c, locale)}
          {otherNames(c, locale).length > 0 && <span className="alt"> · {otherNames(c, locale).join(' · ')}</span>}
        </b>
        <small>
          {c.country && <span className="tag">{c.country}</span>}
          {c.private && <span className="tag tag-private">🔒 {C.private}</span>}
          <span className={`tag ${c.verified ? 'tag-ok' : ''}`}>{c.verified ? C.verifiedOn(formatDate(c.verified)) : C.unverified}</span>
          {at && <bdi dir="ltr">{formatPoint(at)}</bdi>}
        </small>
      </div>
      <div className="crag-actions">{children}</div>
    </li>
  );
}

/** Today's date as YYYY-MM-DD in local time. */
const today = () => new Date().toLocaleDateString('sv-SE');

function CragEditor({ crag, onDone }: { crag: CragRecord; onDone: () => void }) {
  const { state, dispatch } = useStore();
  const { trip } = useTripView();
  const { toast } = useUI();
  const m = useT();
  const C = m.crags;
  const [draft, setDraft] = useState<CragRecord>(crag);
  const [aliasText, setAliasText] = useState((crag.aliases ?? []).join(', '));
  const [picking, setPicking] = useState<PointKind | null>(null);
  const [mapOpen, setMapOpen] = useState(!!(crag.base || crag.parking));
  const [focus, setFocus] = useState<{ point: GeoPoint; key: number }>();
  const isNew = !state.library.crags.some((c) => c.id === crag.id);
  const set = (patch: Partial<CragRecord>) => setDraft((d) => ({ ...d, ...patch }));
  const setPoint = (kind: PointKind, p: GeoPoint | undefined, fly = true) => {
    set({ [kind]: p });
    if (p) {
      setMapOpen(true);
      if (fly) setFocus({ point: p, key: Date.now() });
    }
  };
  const n = (v: string) => (v.trim() === '' ? undefined : Math.max(0, parseFloat(v) || 0) || undefined);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const name = draft.name.trim();
    if (!name) return toast(C.needName);
    if (!draft.base && !draft.parking) return toast(C.needPoint);
    const names = Object.fromEntries(Object.entries(draft.names ?? {}).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    dispatch({ type: 'crag/put', crag: { ...draft, name, names: Object.keys(names).length ? names : undefined, aliases: draft.aliases?.length ? draft.aliases : undefined, country: draft.country?.trim().toUpperCase() || undefined, updatedAt: Date.now() } });
    toast(C.saved(name));
    onDone();
  };

  return (
    <form className="crag-editor" onSubmit={save}>
      <h3>{isNew ? C.editorNew : C.editorEdit}</h3>
      <div className="crag-grid">
        <label className="field span-2">
          <span>{C.name}</span>
          <input autoFocus required value={draft.name} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <NamesField names={draft.names} onChange={(names) => set({ names })} />
        <label className="field span-2">
          <span>{C.aliases}</span>
          <input
            value={aliasText}
            placeholder={C.aliasesHint}
            onChange={(e) => {
              setAliasText(e.target.value);
              set({ aliases: e.target.value.split(/[,،]/).map((a) => a.trim()).filter(Boolean) });
            }}
          />
        </label>
        <label className="field">
          <span>{C.country}</span>
          <input
            value={draft.country ?? ''}
            maxLength={2}
            placeholder="IL"
            title={C.countryHint}
            dir="ltr"
            onChange={(e) => set({ country: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })}
          />
        </label>
        <label className="field">
          <span>{C.maxRappel}</span>
          <input type="number" min={0} step={1} value={draft.maxRappelM ?? ''} onChange={(e) => set({ maxRappelM: n(e.target.value) })} />
        </label>
        <label className="field">
          <span>{C.approach}</span>
          <input type="number" min={0} step={5} value={draft.approachMin ?? ''} onChange={(e) => set({ approachMin: n(e.target.value) })} />
        </label>
      </div>

      <div className="trip-points">
        {(['base', 'parking'] as const).map((kind) => (
          <PointField
            key={kind}
            kind={kind}
            point={draft[kind]}
            fromTrip={trip.location?.[kind]}
            picking={picking === kind}
            onPick={() => {
              setMapOpen(true);
              setPicking(picking === kind ? null : kind);
            }}
            onChange={(p) => setPoint(kind, p)}
          />
        ))}
      </div>
      {mapOpen && (
        <Suspense fallback={<div className="location-map loading"><MiddlemarkSpinner size={40} /></div>}>
          <LocationMap
            parking={draft.parking}
            base={draft.base}
            picking={picking}
            focus={focus}
            onPick={(kind, p) => {
              setPoint(kind, p, false);
              setPicking(null);
            }}
            onSpot={(spot, kind) => {
              setPoint(kind, spot.point, false);
              if (!draft.name.trim() && spot.name) set({ name: spot.name });
            }}
          />
        </Suspense>
      )}

      <label className="field">
        <span>{C.access}</span>
        <textarea rows={2} value={draft.access ?? ''} placeholder={C.accessPlaceholder} onChange={(e) => set({ access: e.target.value })} />
      </label>
      <label className="field">
        <span>{C.notes}</span>
        <textarea rows={2} value={draft.notes} placeholder={C.notesPlaceholder} onChange={(e) => set({ notes: e.target.value })} />
      </label>
      <div className="crag-grid">
        <div className="field span-2">
          <span>{C.verified}</span>
          <div className="inline">
            <DateField value={draft.verified ?? ''} max={today()} label={C.verified} onChange={(d) => set({ verified: d || undefined })} />
            <button type="button" onClick={() => set({ verified: today() })}>
              {C.today}
            </button>
          </div>
        </div>
        <label className="field span-2">
          <span>{C.source}</span>
          <input value={draft.source ?? ''} placeholder={C.sourcePlaceholder} onChange={(e) => set({ source: e.target.value })} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={!!draft.private} onChange={(e) => set({ private: e.target.checked || undefined })} />
        🔒 {C.privateLabel}
      </label>

      <div className="builder-actions">
        <button type="button" onClick={onDone}>
          {m.common.cancel}
        </button>
        <button type="submit" className="primary">
          {C.save}
        </button>
      </div>
    </form>
  );
}

function PointField({
  kind,
  point,
  fromTrip,
  picking,
  onPick,
  onChange,
}: {
  kind: PointKind;
  point?: GeoPoint;
  fromTrip?: GeoPoint;
  picking: boolean;
  onPick: () => void;
  onChange: (p: GeoPoint | undefined) => void;
}) {
  const m = useT();
  const { toast } = useUI();
  const L10n = m.location;
  const [text, setText] = useState('');
  const read = (value = text) => {
    if (!value.trim()) return;
    const r = parseLocation(value);
    if (r?.kind === 'point') {
      onChange(r.point);
      setText('');
    } else toast(r?.kind === 'shortLink' ? L10n.shortLink : r?.kind === 'shortPlusCode' ? L10n.shortPlusCode : m.crags.badPoint);
  };
  return (
    <div className={`point-card ${kind} ${point ? '' : 'empty'}`}>
      <div className="point-head">
        <span className={`pin-badge pin-${kind}`} aria-hidden="true">
          {kind === 'parking' ? 'P' : '▲'}
        </span>
        <div>
          <b>{kind === 'parking' ? L10n.parking : L10n.base}</b>
          <small>{kind === 'parking' ? L10n.parkingHint : L10n.baseHint}</small>
        </div>
      </div>
      {point ? (
        <span className="coords" dir="ltr">
          {formatPoint(point)}
        </span>
      ) : (
        <span className="coords none">{L10n.notSet}</span>
      )}
      <input
        value={text}
        placeholder={m.crags.pointPlaceholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => read()}
        onPaste={(e) => {
          // A pasted location is complete: read it right away.
          const pasted = e.clipboardData.getData('text');
          if (parseLocation(pasted)?.kind === 'point') {
            e.preventDefault();
            read(pasted);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            read();
          }
        }}
      />
      <div className="point-actions">
        <button type="button" className={picking ? 'on' : ''} aria-pressed={picking} onClick={onPick}>
          {picking ? L10n.picking : L10n.pick}
        </button>
        {fromTrip && (
          <button type="button" onClick={() => onChange(fromTrip)}>
            {m.crags.fromTrip}
          </button>
        )}
        {point && (
          <button type="button" className="icon" aria-label={L10n.clear} title={L10n.clear} onClick={() => onChange(undefined)}>
            ×
          </button>
        )}
      </div>
    </div>
  );
}

/** The crag's name in other languages: one row per language, with a language picker. */
function NamesField({ names = {}, onChange }: { names?: Record<string, string>; onChange: (names: Record<string, string>) => void }) {
  const { m, locale } = useI18n();
  const C = m.crags;
  const entries = Object.entries(names);
  const unused = NAME_LANGUAGES.filter((l) => !(l in names));
  const rename = (from: string, to: string) => onChange(Object.fromEntries(entries.map(([k, v]) => [k === from ? to : k, v])));
  return (
    <fieldset className="field span-2 crag-names">
      <legend>{C.otherLanguages}</legend>
      {entries.map(([lang, value]) => (
        <div className="crag-name-row" key={lang}>
          <select aria-label={C.language} value={lang} onChange={(e) => rename(lang, e.target.value)}>
            {[lang, ...unused].map((l) => (
              <option key={l} value={l}>
                {languageName(l, locale)}
              </option>
            ))}
          </select>
          <input
            aria-label={C.nameIn(languageName(lang, locale))}
            dir="auto"
            value={value}
            onChange={(e) => onChange({ ...names, [lang]: e.target.value })}
          />
          <button type="button" className="icon" aria-label={C.removeName} onClick={() => onChange(Object.fromEntries(entries.filter(([k]) => k !== lang)))}>
            ×
          </button>
        </div>
      ))}
      {unused.length > 0 && (
        <button type="button" className="link-btn" onClick={() => onChange({ ...names, [unused.find((l) => l !== locale) ?? unused[0]]: '' })}>
          + {C.addLanguage}
        </button>
      )}
    </fieldset>
  );
}
