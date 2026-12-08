import { uid } from '../engine/allocation';
import { formatDate } from '../i18n/date';
import { useEffect, useRef, useState } from 'react';
import type { TripPlan } from '../domain/types';
import { useT } from '../i18n';
import { OtherVersionError, sameTrip } from '../share/diff';
import { tripFromHash } from '../share/link';
import { useStore } from '../state/store';
import { useUI } from '../state/uiContext';

/** Drops the trip from the address bar, so a reload or a bookmark doesn't offer it again. */
const clearHash = () => history.replaceState(null, '', window.location.pathname);

/**
 * Opened from a shared trip link (…#trip=…): shows what was shared, then adds it, or updates
 * the copy already here when the trip was shared before, only when the person agrees.
 */
export function SharedTripDialog() {
  const { state, dispatch } = useStore();
  const { toast, askWho } = useUI();
  const m = useT();
  const H = m.header;
  const ref = useRef<HTMLDialogElement>(null);
  const [shared, setShared] = useState<TripPlan | null>(null);
  // The link is read in an event handler, which needs the latest trips.
  const trips = useRef(state.trips);
  useEffect(() => {
    trips.current = state.trips;
  });

  useEffect(() => {
    const read = () => {
      try {
        const trip = tripFromHash(window.location.hash);
        if (!trip) return;
        const have = trips.current.find((t) => t.id === trip.id);
        if (have && sameTrip(have, trip)) {
          // Already have this version: just open it.
          dispatch({ type: 'trip/select', id: have.id });
          toast(H.sharedSame);
          clearHash();
        } else setShared(trip);
      } catch (err) {
        toast(err instanceof OtherVersionError ? H.sharedOtherVersion : H.sharedBroken);
        clearHash();
      }
    };
    read();
    // A link pasted into the address bar of an open tab only changes the hash.
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [dispatch, toast, H.sharedBroken, H.sharedOtherVersion, H.sharedSame]);

  useEffect(() => {
    const d = ref.current;
    if (shared && d && !d.open) d.showModal();
  }, [shared]);

  if (!shared) return null;
  const mine = state.trips.find((t) => t.id === shared.id);
  const close = () => {
    clearHash();
    setShared(null);
  };
  /** Adds the trip, or replaces our copy of it, under the sender's id. */
  const receive = () => {
    dispatch({ type: 'trip/receive', trip: shared });
    toast(mine ? H.sharedUpdated : H.sharedAdded);
    askWho(shared.id, true);
    close();
  };
  const separate = () => {
    const id = uid('t_');
    dispatch({ type: 'trip/import', trip: shared, id });
    toast(H.sharedAdded);
    askWho(id, true);
    close();
  };
  const mineIsNewer = !!mine && (mine.updatedAt ?? 0) > (shared.updatedAt ?? 0);

  return (
    <dialog ref={ref} className="locker shared-trip" onClose={close} onCancel={close}>
      <header>
        <h2>{mine ? H.sharedUpdateTitle : H.sharedTitle}</h2>
        <button className="icon" aria-label={m.common.close} onClick={close}>
          ×
        </button>
      </header>
      <div className="shared-card">
        <b>{shared.name}</b>
        <small>{H.sharedMeta(formatDate(shared.date), shared.crag, shared.partySize)}</small>
      </div>
      <p className="locker-intro">{mine ? H.sharedUpdateIntro : H.sharedIntro}</p>
      {mineIsNewer && <p className="shared-warning">{H.sharedMineNewer}</p>}
      <div className="shared-actions">
        <button onClick={close}>{m.common.cancel}</button>
        {mine && <button onClick={separate}>{H.sharedSeparate}</button>}
        <button className="primary" autoFocus onClick={receive}>
          {mine ? H.sharedUpdate : H.sharedAdd}
        </button>
      </div>
    </dialog>
  );
}
