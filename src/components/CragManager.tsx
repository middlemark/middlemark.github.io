import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { COMMUNITY } from '../config';
import { loadCommunityCrags } from '../crags/community';
import { cragFileName, mergeCrags, parseCragFile } from '../crags/format';
import { downloadCrags, maintainerEmail, pullRequestLink, shareCrags } from '../crags/share';
import type { CragRecord, GeoPoint } from '../domain/types';
import { uid } from '../engine/allocation';
import { formatPoint, parseLocation } from '../geo/parse';
import { useT } from '../i18n';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import type { PointKind } from './LocationMap';
import { Menu } from './Menu';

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

  const saved = [...state.library.crags].sort((a, b) => a.name.localeCompare(b.name, m.numberLocale));
  const savedIds = new Set(saved.map((c) => c.id));
  const communityOnly = community.filter((c) => !savedIds.has(c.id)).sort((a, b) => a.name.localeCompare(b.name, m.numberLocale));
  const chosen = saved.filter((c) => selected.has(c.id));
  const toggle = (id: string) => setSelected((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));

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

  /** Community submissions never include crags marked private. */
  const submittable = () => {
    const list = chosen.filter((c) => !c.private);
    if (!list.length) {
      toast(C.allPrivate);
      return null;
    }
    if (list.length < chosen.length) toast(C.privateLeftOut(chosen.length - list.length));
    return list;
  };

  const email = () => {
    const list = submittable();
    if (!list) return;
    const { href, attachNeeded } = maintainerEmail(list, { subject: C.emailSubject(list.length), intro: C.emailIntro, attach: C.emailAttach });
    if (attachNeeded) {
      downloadCrags(list);
      toast(C.attachToast(cragFileName(list)));
    }
    window.location.assign(href);
  };

  const pullRequest = () => {
    const list = submittable();
    if (!list) return;
    const link = pullRequestLink(list);
    if (!link) return;
    if (link.upload) {
      downloadCrags(list);
      toast(C.uploadToast);
    }
    window.open(link.href, '_blank', 'noopener');
  };

  const canSubmit = !!(COMMUNITY.maintainerEmail || COMMUNITY.repoUrl);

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
        <Menu label={C.share} trigger={C.share} triggerClass={chosen.length ? '' : 'muted'} align="right">
          {(close) =>
            chosen.length ? (
              <>
                <span className="menu-label">{C.friends}</span>
                <button
                  role="menuitem"
                  onClick={async () => {
                    close();
                    const r = await shareCrags(chosen, C.emailSubject(chosen.length));
                    if (r !== 'cancelled') toast(r === 'shared' ? C.shared : C.downloaded);
                  }}
                >
                  <b>{C.sendFriends}</b>
                  <small>{C.sendFriendsHint}</small>
                </button>
                <button role="menuitem" onClick={() => (close(), downloadCrags(chosen), toast(C.downloaded))}>
                  <b>{C.download}</b>
                  <small>{C.downloadHint}</small>
                </button>
                <span className="menu-label">{C.community}</span>
                {COMMUNITY.maintainerEmail && (
                  <button role="menuitem" onClick={() => (close(), email())}>
                    <b>{C.email}</b>
                    <small>{C.emailHint}</small>
                  </button>
                )}
                {COMMUNITY.repoUrl && (
                  <button role="menuitem" onClick={() => (close(), pullRequest())}>
                    <b>{C.pullRequest}</b>
                    <small>{C.pullRequestHint}</small>
                  </button>
                )}
                {!canSubmit && <p className="menu-note">{C.notSetUp}</p>}
              </>
            ) : (
              <p className="menu-note">{C.selectFirst}</p>
            )
          }
        </Menu>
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
  const m = useT();
  const C = m.crags;
  const at = c.base ?? c.parking;
  return (
    <li className="crag-row">
      {onCheck ? <input type="checkbox" aria-label={c.name} checked={checked} onChange={onCheck} /> : <span />}
      <div className="crag-info">
        <b>
          {c.name}
          {c.altName && <span className="alt"> · {c.altName}</span>}
        </b>
        <small>
          {c.country && <span className="tag">{c.country}</span>}
          {c.private && <span className="tag tag-private">🔒 {C.private}</span>}
          <span className={`tag ${c.verified ? 'tag-ok' : ''}`}>{c.verified ? C.verifiedOn(c.verified) : C.unverified}</span>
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
    dispatch({ type: 'crag/put', crag: { ...draft, name, country: draft.country?.trim().toUpperCase() || undefined, updatedAt: Date.now() } });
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
        <label className="field span-2">
          <span>{C.altName}</span>
          <input value={draft.altName ?? ''} onChange={(e) => set({ altName: e.target.value })} />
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
        <Suspense fallback={<div className="location-map loading" />}>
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
            <input type="date" value={draft.verified ?? ''} max={today()} onChange={(e) => set({ verified: e.target.value || undefined })} />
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
