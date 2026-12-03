import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { GeoPoint, TripLocation } from '../domain/types';
import { distanceM, formatPoint, navLinks, parseLocation } from '../geo/parse';
import { loadCommunityCrags } from '../crags/community';
import { searchOpenBeta, searchPlaces, searchSaved, type PlaceResult } from '../geo/search';
import type { CragRecord } from '../domain/types';
import { parseWaypoints, type Waypoint } from '../geo/waypoints';
import { useI18n } from '../i18n';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import type { PointKind } from './LocationMap';

const LocationMap = lazy(() => import('./LocationMap'));

type SearchState =
  | { kind: 'idle' }
  | { kind: 'searching' }
  | { kind: 'message'; text: string }
  | { kind: 'results'; results: PlaceResult[]; failed: boolean; done: boolean };

const SEARCH_DELAY_MS = 450;

/** Crag search, pasted coordinates and links, GPX/KML import, and the two trip points on an OSM map. */
export function LocationPanel() {
  const { state, dispatch } = useStore();
  const { trip } = useTripView();
  const { toast } = useUI();
  const { m, locale } = useI18n();
  const L10n = m.location;
  const loc = trip.location ?? {};

  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<SearchState>({ kind: 'idle' });
  const [picking, setPicking] = useState<PointKind | null>(null);
  const [mapOpen, setMapOpen] = useState(!!(loc.base || loc.parking));
  const [focus, setFocus] = useState<{ point: GeoPoint; key: number }>();
  const [fileWaypoints, setFileWaypoints] = useState<Waypoint[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [community, setCommunity] = useState<CragRecord[]>([]);

  useEffect(() => {
    let live = true;
    loadCommunityCrags().then((list) => live && setCommunity(list));
    return () => {
      live = false;
    };
  }, []);

  /** Saved crags, then community crags the user hasn't saved (a saved copy wins). */
  const offline = (q: string) => {
    const mine = new Set(state.library.crags.map((c) => c.id));
    return [...searchSaved(q, state.library.crags), ...searchSaved(q, community.filter((c) => !mine.has(c.id)), 'community')];
  };

  const setLocation = (patch: Partial<TripLocation>) => {
    const next = { ...loc, ...patch };
    dispatch({ type: 'trip/location', location: next.parking || next.base ? next : undefined });
  };

  const place = (kind: PointKind, point: GeoPoint, source: string, name?: string, fly = true) => {
    setLocation({ [kind]: point, source });
    if (name && kind === 'base' && !trip.crag.trim()) dispatch({ type: 'trip/meta', patch: { crag: name } });
    setMapOpen(true);
    if (fly) setFocus({ point, key: Date.now() });
  };

  // What the typed text is: a point we can read right away, a known problem, or a search.
  const parsed = useMemo(() => parseLocation(query), [query]);

  useEffect(() => {
    const q = query.trim();
    if (!q || parsed) return;
    const saved = offline(q);
    if (q.length < 3) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setSearch({ kind: 'searching' });
      // Show each service's hits as soon as they arrive: climbing database first, then places.
      const sources = [searchOpenBeta(q, ctrl.signal), searchPlaces(q, locale, ctrl.signal)];
      const found: PlaceResult[][] = sources.map(() => []);
      let pending = sources.length;
      let errors = 0;
      sources.forEach((p, i) =>
        p
          .then((hits) => {
            found[i] = hits;
          })
          .catch(() => {
            errors += 1;
          })
          .finally(() => {
            pending -= 1;
            if (ctrl.signal.aborted) return;
            const results = [...saved, ...found.flat()];
            if (pending > 0 && !results.length) return;
            setSearch({ kind: 'results', results, failed: errors === sources.length, done: pending === 0 });
          }),
      );
    }, SEARCH_DELAY_MS);
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
    };
    // offline() reads the same saved and community lists listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, parsed, locale, state.library.crags, community]);

  const choose = (r: PlaceResult, kind: PointKind) => {
    if (r.saved) {
      dispatch({ type: 'trip/useCrag', crag: r.saved });
      toast(L10n.filled(r.saved.name));
      setMapOpen(true);
      setFocus({ point: r.point, key: Date.now() });
    } else place(kind, r.point, r.source, r.name);
    setQuery('');
    setSearch({ kind: 'idle' });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const points = parseWaypoints(await file.text());
      if (!points.length) toast(L10n.noPoints);
      setFileWaypoints(points);
    } catch {
      toast(L10n.notGeoFile);
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const savedCrag = state.library.crags.find((c) => c.name.trim().toLocaleLowerCase() === trip.crag.trim().toLocaleLowerCase());
  const isSaved =
    !!savedCrag && samePoint(savedCrag.base, loc.base) && samePoint(savedCrag.parking, loc.parking) && savedCrag.maxRappelM === trip.maxRappelM;
  const saveCrag = () => {
    const name = trip.crag.trim();
    if (!name) return toast(L10n.needsName);
    dispatch({
      type: 'crag/save',
      crag: { name, parking: loc.parking, base: loc.base, maxRappelM: trip.maxRappelM, notes: savedCrag?.notes ?? '', source: loc.source, updatedAt: Date.now() },
    });
    toast(L10n.savedToast(name));
  };

  const query_ = query.trim();
  const showLive = query_ && !parsed && query_.length >= 3;
  const results = search.kind === 'results' ? search.results : [];
  const savedNow = query_ && !parsed ? offline(query_) : [];
  const listed = showLive && search.kind === 'results' ? results : savedNow;

  return (
    <section className="location" aria-labelledby="location-title">
      <div className="location-head">
        <span id="location-title" className="location-title">
          📍 {L10n.title}
        </span>
        <button className={isSaved ? 'saved' : ''} disabled={!(loc.base || loc.parking)} onClick={saveCrag}>
          {isSaved ? L10n.cragSaved : L10n.saveCrag}
        </button>
      </div>

      <div className="location-search">
        <label className="field">
          <span>{L10n.search}</span>
          <input
            type="search"
            value={query}
            placeholder={L10n.searchPlaceholder}
            autoComplete="off"
            onChange={(e) => {
              setQuery(e.target.value);
              if (!e.target.value.trim()) setSearch({ kind: 'idle' });
            }}
          />
        </label>
        <button onClick={() => fileRef.current?.click()}>{L10n.importFile}</button>
        <input ref={fileRef} type="file" accept=".gpx,.kml,application/gpx+xml,application/vnd.google-earth.kml+xml" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      </div>

      {parsed?.kind === 'point' && (
        <ul className="place-results">
          <li>
            <div>
              <b dir="ltr">{formatPoint(parsed.point)}</b>
              <small>{L10n.sources.manual}</small>
            </div>
            <PointButtons
              onPick={(kind) => {
                place(kind, parsed.point, 'manual');
                setQuery('');
              }}
            />
          </li>
        </ul>
      )}
      {parsed?.kind === 'shortLink' && <p className="location-note">{L10n.shortLink}</p>}
      {parsed?.kind === 'shortPlusCode' && <p className="location-note">{L10n.shortPlusCode}</p>}

      {!parsed && query_ && (
        <>
          {listed.length > 0 && (
            <ul className="place-results">
              {listed.map((r) => (
                <li key={r.id}>
                  <div>
                    <b>{r.name}</b>
                    <small>
                      {[r.detail, r.climbs ? L10n.routes(r.climbs) : '', L10n.sources[r.source] ?? r.source].filter(Boolean).join(' · ')}
                    </small>
                  </div>
                  {r.saved ? (
                    <button className="primary" onClick={() => choose(r, 'base')}>
                      {m.locker.useCrag}
                    </button>
                  ) : (
                    <PointButtons onPick={(kind) => choose(r, kind)} />
                  )}
                </li>
              ))}
            </ul>
          )}
          {showLive && (search.kind === 'searching' || (search.kind === 'results' && !search.done)) && <p className="location-note">{L10n.searching}</p>}
          {showLive && search.kind === 'results' && search.failed && <p className="location-note">{L10n.searchFailed}</p>}
          {showLive && search.kind === 'results' && search.done && !search.failed && !results.length && <p className="location-note">{L10n.noResults}</p>}
        </>
      )}

      {fileWaypoints.length > 0 && (
        <div className="file-points">
          <p className="location-note">{L10n.filePoints(fileWaypoints.length)}</p>
          <ul className="place-results">
            {fileWaypoints.map((w, i) => (
              <li key={i}>
                <div>
                  <b>{w.kind === 'trackStart' ? L10n.trackStart(w.name) : w.kind === 'trackEnd' ? L10n.trackEnd(w.name) : w.name || L10n.unnamed}</b>
                  <small dir="ltr">{formatPoint(w.point)}</small>
                </div>
                <PointButtons onPick={(kind) => place(kind, w.point, 'GPX', w.kind === 'waypoint' ? w.name : undefined)} />
              </li>
            ))}
          </ul>
          <button onClick={() => setFileWaypoints([])}>{m.common.done}</button>
        </div>
      )}

      <div className="trip-points">
        {(['parking', 'base'] as const).map((kind) => (
          <PointCard
            key={kind}
            kind={kind}
            point={loc[kind]}
            picking={picking === kind}
            onPick={() => {
              setMapOpen(true);
              setPicking(picking === kind ? null : kind);
            }}
            onClear={() => setLocation({ [kind]: undefined })}
          />
        ))}
      </div>
      {loc.parking && loc.base && (
        <p className="location-note">{L10n.apart((distanceM(loc.parking, loc.base) / 1000).toLocaleString(m.numberLocale, { maximumFractionDigits: 1 }))}</p>
      )}

      <button className="map-toggle" aria-expanded={mapOpen} onClick={() => setMapOpen(!mapOpen)}>
        🗺 {mapOpen ? L10n.hideMap : L10n.showMap}
      </button>
      {mapOpen && (
        <Suspense fallback={<div className="location-map loading" />}>
          <LocationMap
            parking={loc.parking}
            base={loc.base}
            picking={picking}
            focus={focus}
            onPick={(kind, p) => {
              place(kind, p, 'manual', undefined, false);
              setPicking(null);
            }}
            onSpot={(spot, kind) => place(kind, spot.point, 'OpenStreetMap', spot.name || undefined, false)}
          />
        </Suspense>
      )}
    </section>
  );
}

function PointButtons({ onPick }: { onPick: (kind: PointKind) => void }) {
  const { m } = useI18n();
  return (
    <div className="point-buttons">
      <button className="primary" onClick={() => onPick('base')}>
        ▲ {m.location.setBase}
      </button>
      <button onClick={() => onPick('parking')}>P {m.location.setParking}</button>
    </div>
  );
}

function PointCard({ kind, point, picking, onPick, onClear }: { kind: PointKind; point?: GeoPoint; picking: boolean; onPick: () => void; onClear: () => void }) {
  const { m } = useI18n();
  const { toast } = useUI();
  const L10n = m.location;
  const links = point ? navLinks(point) : null;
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
        <button
          className="coords"
          dir="ltr"
          title={L10n.copy}
          onClick={() => navigator.clipboard?.writeText(formatPoint(point)).then(() => toast(L10n.copied), () => undefined)}
        >
          {formatPoint(point)}
        </button>
      ) : (
        <span className="coords none">{L10n.notSet}</span>
      )}
      <div className="point-actions">
        <button className={picking ? 'on' : ''} aria-pressed={picking} onClick={onPick}>
          {picking ? L10n.picking : L10n.pick}
        </button>
        {links && (
          <>
            <a className="btn" href={links.google} target="_blank" rel="noopener noreferrer">
              {L10n.google}
            </a>
            <a className="btn" href={links.waze} target="_blank" rel="noopener noreferrer">
              {L10n.waze}
            </a>
            <a className="btn" href={links.osm} target="_blank" rel="noopener noreferrer">
              {L10n.osm}
            </a>
            <button className="icon" aria-label={L10n.clear} title={L10n.clear} onClick={onClear}>
              ×
            </button>
          </>
        )}
      </div>
    </div>
  );
}

const samePoint = (a?: GeoPoint, b?: GeoPoint) => (!a && !b) || (!!a && !!b && a.lat === b.lat && a.lng === b.lng);
