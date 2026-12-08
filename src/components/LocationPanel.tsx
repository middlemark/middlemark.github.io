import { MiddlemarkSpinner } from './MiddlemarkLogo';
import { otherNames } from '../crags/names';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { GeoPoint, TripLocation } from '../domain/types';
import { distanceM, formatPoint, navLinks, parseLocation } from '../geo/parse';
import { loadCommunityCrags } from '../crags/community';
import { searchOpenBeta, searchPlaces, searchSaved, type PlaceResult } from '../geo/search';
import { mergeCrags, parseCragFile } from '../crags/format';
import { uid } from '../engine/allocation';
import { CragBrowser } from './CragBrowser';
import { CragShareMenu } from './CragShareMenu';
import type { CragRecord } from '../domain/types';
import { parseWaypoints, type Waypoint } from '../geo/waypoints';
import { useI18n } from '../i18n';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import type { PointKind } from './LocationMap';
import { WeatherPanel } from './WeatherPanel';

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
  /** Crags from an imported crag file with several crags, to choose one. */
  const [fileCrags, setFileCrags] = useState<CragRecord[]>([]);
  /** Showing the full list of saved and community crags. */
  const [browsing, setBrowsing] = useState(false);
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
    // Archived crags stay out of search, and so do community copies of them.
    const active = state.library.crags.filter((c) => !c.archived);
    return [...searchSaved(q, active), ...searchSaved(q, community.filter((c) => !mine.has(c.id)), 'community')];
  };

  const setLocation = (patch: Partial<TripLocation>) => {
    const next = { ...loc, ...patch };
    dispatch({ type: 'trip/location', location: next.parking || next.base ? next : undefined });
  };

  const place = (kind: PointKind, point: GeoPoint, source: string, name?: string, fly = true) => {
    // A named place from search or a file is a different crag; a corrected point is the same one.
    setLocation({ [kind]: point, source, ...(name ? { cragId: undefined } : {}) });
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

  const openCrag = (crag: CragRecord) => {
    dispatch({ type: 'trip/useCrag', crag });
    toast(L10n.filled(crag.name));
    const at = crag.base ?? crag.parking;
    setMapOpen(true);
    if (at) setFocus({ point: at, key: Date.now() });
    setBrowsing(false);
    setFileCrags([]);
  };

  const choose = (r: PlaceResult, kind: PointKind) => {
    if (r.saved) openCrag(r.saved);
    else place(kind, r.point, r.source, r.name);
    setQuery('');
    setSearch({ kind: 'idle' });
  };

  /** A location file: GPX/KML waypoints to assign, or a crag file from a friend. */
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    if (fileRef.current) fileRef.current.value = '';
    if (/<(gpx|kml)\b/i.test(text)) {
      const points = parseWaypoints(text);
      if (!points.length) toast(L10n.noPoints);
      setFileWaypoints(points);
      return;
    }
    try {
      const { crags } = parseCragFile(text);
      if (!crags.length) return toast(L10n.noPoints);
      // Keep what was received, so it's in "My crags" later; never overwrite newer edits.
      const merged = mergeCrags(state.library.crags, crags);
      dispatch({ type: 'crag/setAll', crags: merged.crags });
      const kept = crags.map((c) => merged.crags.find((x) => x.id === c.id) ?? c);
      if (kept.length === 1) openCrag(kept[0]);
      else setFileCrags(kept);
    } catch {
      toast(L10n.notGeoFile);
    }
  };

  /** The crag this trip's location came from: by link first, then by name. */
  const linked =
    state.library.crags.find((c) => c.id === loc.cragId) ??
    community.find((c) => c.id === loc.cragId) ??
    state.library.crags.find((c) => c.name.trim().toLocaleLowerCase() === trip.crag.trim().toLocaleLowerCase());
  const savedCrag = linked && state.library.crags.some((c) => c.id === linked.id) ? linked : undefined;
  const sameAsCrag = (c?: CragRecord) =>
    !!c && c.name === trip.crag.trim() && samePoint(c.base, loc.base) && samePoint(c.parking, loc.parking) && (c.maxRappelM ?? 0) === (trip.maxRappelM || 0);
  const isSaved = sameAsCrag(savedCrag);

  /** The trip's location as a crag (keeping the linked crag's id and details), saved to My crags. */
  const saveCrag = (): CragRecord | null => {
    const name = trip.crag.trim();
    if (!name) {
      toast(L10n.needsName);
      return null;
    }
    if (savedCrag && isSaved) return savedCrag;
    const crag: CragRecord = {
      ...(linked ?? { notes: '' }),
      id: linked?.id ?? uid('cr_'),
      name,
      base: loc.base,
      parking: loc.parking,
      maxRappelM: trip.maxRappelM || undefined,
      // A crag's source says who recorded it; hand-placed points add nothing to that.
      source: linked?.source ?? (loc.source !== 'manual' ? loc.source : undefined),
      updatedAt: Date.now(),
    };
    dispatch({ type: 'crag/put', crag });
    if (loc.cragId !== crag.id) dispatch({ type: 'trip/location', location: { ...loc, cragId: crag.id } });
    toast(L10n.savedToast(name));
    return crag;
  };

  const summary = [
    trip.crag.trim() || m.trip.noCrag,
    `▲ ${L10n.base}: ${loc.base ? formatPoint(loc.base) : L10n.notSet}`,
    loc.parking ? `P ${L10n.parking} ✓` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const query_ = query.trim();
  const showLive = query_ && !parsed && query_.length >= 3;
  const results = search.kind === 'results' ? search.results : [];
  const savedNow = query_ && !parsed ? offline(query_) : [];
  const listed = showLive && search.kind === 'results' ? results : savedNow;

  return (
    <details className="card location-card" open>
      <summary>
        <span className="trip-title">📍 {L10n.title}</span>
        <span className="trip-summary">{summary}</span>
        <span className="chev" aria-hidden="true" />
      </summary>
      <div className="location">
        <div className="location-head">
          <label className="field">
            <span>{m.trip.crag}</span>
            <input value={trip.crag} placeholder={m.trip.cragPlaceholder} onChange={(e) => dispatch({ type: 'trip/meta', patch: { crag: e.target.value } })} />
          </label>
          <button className={isSaved ? 'saved' : ''} disabled={!(loc.base || loc.parking)} onClick={() => saveCrag()}>
            {isSaved ? L10n.cragSaved : L10n.saveCrag}
          </button>
          <CragShareMenu
            getCrags={() => {
              const crag = saveCrag();
              return crag ? [crag] : [];
            }}
            empty={!(loc.base || loc.parking) ? L10n.shareNeedsPoint : !trip.crag.trim() ? L10n.needsName : undefined}
          />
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
          <button aria-expanded={browsing} className={browsing ? 'on' : ''} onClick={() => setBrowsing(!browsing)}>
            {L10n.openCrag}
          </button>
          <button onClick={() => fileRef.current?.click()} title={L10n.importHint}>
            {L10n.importFile}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".gpx,.kml,.geojson,.json,application/gpx+xml,application/vnd.google-earth.kml+xml,application/geo+json,application/json"
            hidden
            onChange={(e) => onFile(e.target.files?.[0])}
          />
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
            {showLive && (search.kind === 'searching' || (search.kind === 'results' && !search.done)) && <MiddlemarkSpinner className="location-note" label={L10n.searching} />}
            {showLive && search.kind === 'results' && search.failed && <p className="location-note">{L10n.searchFailed}</p>}
            {showLive && search.kind === 'results' && search.done && !search.failed && !results.length && <p className="location-note">{L10n.noResults}</p>}
          </>
        )}

        {browsing && !query_ && <CragBrowser community={community} onOpen={openCrag} />}

        {fileCrags.length > 0 && (
          <div className="file-points">
            <p className="location-note">{L10n.fileCrags(fileCrags.length)}</p>
            <ul className="place-results">
              {fileCrags.map((c) => (
                <li key={c.id}>
                  <div>
                    <b>{c.name}</b>
                    <small>{[...otherNames(c), c.notes].filter(Boolean).join(' · ')}</small>
                  </div>
                  <button className="primary" onClick={() => openCrag(c)}>
                    {m.locker.useCrag}
                  </button>
                </li>
              ))}
            </ul>
            <button onClick={() => setFileCrags([])}>{m.common.done}</button>
          </div>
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

        {trip.date && (loc.base || loc.parking) && <WeatherPanel point={(loc.base ?? loc.parking)!} date={trip.date} />}

        <button className="map-toggle" aria-expanded={mapOpen} onClick={() => setMapOpen(!mapOpen)}>
          🗺 {mapOpen ? L10n.hideMap : L10n.showMap}
        </button>
        {mapOpen && (
          <Suspense fallback={<div className="location-map loading"><MiddlemarkSpinner size={40} /></div>}>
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
      </div>
    </details>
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
