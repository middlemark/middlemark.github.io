import { formatDate } from '../i18n/date';
import { useState } from 'react';
import type { CragRecord } from '../domain/types';
import { formatPoint } from '../geo/parse';
import { cragTitle, otherNames } from '../crags/names';
import { useI18n, useT } from '../i18n';
import { useStore } from '../state/store';
import { useUI } from '../state/uiContext';

type Tab = 'mine' | 'community';

/**
 * Open a crag into the trip: from My crags (saved on this device, with archive and delete)
 * or from the community list (the crags/ folder shipped with the app).
 */
export function CragBrowser({ community, onOpen }: { community: CragRecord[]; onOpen: (crag: CragRecord) => void }) {
  const { state } = useStore();
  const m = useT();
  const C = m.crags;
  const [tab, setTab] = useState<Tab>('mine');
  const [showArchived, setShowArchived] = useState(false);
  const byName = (a: CragRecord, b: CragRecord) => a.name.localeCompare(b.name, m.numberLocale);
  const mine = [...state.library.crags].sort(byName);
  const active = mine.filter((c) => !c.archived);
  const archived = mine.filter((c) => c.archived);
  const shared = [...community].sort(byName);

  return (
    <div className="crag-browser">
      <div className="segmented" role="tablist">
        <button role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>
          {C.mine(active.length)}
        </button>
        <button role="tab" aria-selected={tab === 'community'} className={tab === 'community' ? 'on' : ''} onClick={() => setTab('community')}>
          {C.communityList(shared.length)}
        </button>
      </div>

      {tab === 'mine' ? (
        <>
          {active.length ? <CragList crags={active} onOpen={onOpen} manage /> : <p className="location-note">{m.locker.noCrags}</p>}
          {archived.length > 0 && (
            <>
              <button className="link-btn" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>
                {showArchived ? C.hideArchived : C.showArchived(archived.length)}
              </button>
              {showArchived && <CragList crags={archived} onOpen={onOpen} manage />}
            </>
          )}
        </>
      ) : (
        <>
          <p className="location-note">{C.communityHint}</p>
          {shared.length ? <CragList crags={shared} onOpen={onOpen} /> : <p className="location-note">{C.communityEmpty}</p>}
        </>
      )}
    </div>
  );
}

function CragList({ crags, onOpen, manage }: { crags: CragRecord[]; onOpen: (crag: CragRecord) => void; manage?: boolean }) {
  const { dispatch } = useStore();
  const { toast } = useUI();
  const { m, locale } = useI18n();
  const C = m.crags;
  return (
    <ul className="place-results">
      {crags.map((c) => {
        const at = c.base ?? c.parking;
        return (
          <li key={c.id} className={c.archived ? 'archived' : ''}>
            <div>
              <b>
                {cragTitle(c, locale)}
                {otherNames(c, locale).length > 0 && <span className="alt"> · {otherNames(c, locale).join(' · ')}</span>}
              </b>
              <small>
                {[c.verified ? C.verifiedOn(formatDate(c.verified)) : C.unverified, c.private ? `🔒 ${C.private}` : ''].filter(Boolean).join(' · ')}
                {at && (
                  <>
                    {' · '}
                    <bdi dir="ltr">{formatPoint(at)}</bdi>
                  </>
                )}
              </small>
            </div>
            <div className="point-buttons">
              <button className="primary" onClick={() => onOpen(c)}>
                {m.locker.useCrag}
              </button>
              {manage && (
                <>
                  <button
                    onClick={() => {
                      dispatch({ type: 'crag/put', crag: { ...c, archived: c.archived ? undefined : true } });
                      toast(c.archived ? C.restored(c.name) : C.archivedToast(c.name));
                    }}
                  >
                    {c.archived ? C.restore : C.archive}
                  </button>
                  <button
                    className="icon"
                    aria-label={m.locker.deleteCrag}
                    title={m.locker.deleteCrag}
                    onClick={() => confirm(m.locker.deleteCragConfirm(c.name)) && dispatch({ type: 'crag/remove', id: c.id })}
                  >
                    ×
                  </button>
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
