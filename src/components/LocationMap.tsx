import { MiddlemarkSpinner } from './MiddlemarkLogo';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import type { GeoPoint } from '../domain/types';
import { climbingInBounds, type PlaceResult } from '../geo/search';
import { useT } from '../i18n';

export type PointKind = 'parking' | 'base';

const LAYERS = {
  // OpenStreetMap France's community tile server. The OSM Foundation's own tile servers
  // (tile.openstreetmap.org) block apps under their tile usage policy, and CARTO now needs a key.
  map: {
    url: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
    options: {
      maxZoom: 20,
      subdomains: 'abc',
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &middot; tiles <a href="https://www.openstreetmap.fr">OpenStreetMap France</a>',
    },
  },
  topo: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    options: {
      maxZoom: 17,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM &middot; style &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
    },
  },
} as const;
type LayerId = keyof typeof LAYERS;

const pinIcon = (kind: PointKind) =>
  L.divIcon({
    className: `map-pin pin-${kind}`,
    html: `<span>${kind === 'parking' ? 'P' : '▲'}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -14],
  });

/** How long the topo map may take to show its first tile before the street map replaces it. */
const TOPO_TIMEOUT_MS = 8000;

/** Spots closer than this zoom cover too much ground for one Overpass query. */
const MIN_SEARCH_ZOOM = 11;

interface Props {
  parking?: GeoPoint;
  base?: GeoPoint;
  /** Which point a map tap places, if any. */
  picking: PointKind | null;
  onPick: (kind: PointKind, p: GeoPoint) => void;
  onSpot: (spot: PlaceResult, kind: PointKind) => void;
  /** Bump `key` to fly the map to `point`. */
  focus?: { point: GeoPoint; key: number };
}

export default function LocationMap({ parking, base, picking, onPick, onSpot, focus }: Props) {
  const m = useT();
  const L10n = m.location;
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  const pins = useRef<Partial<Record<PointKind, L.Marker>>>({});
  const spots = useRef<L.LayerGroup | null>(null);
  const [layer, setLayer] = useState<LayerId>('topo');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [twoFingers, setTwoFingers] = useState(false);

  // Latest callbacks and labels for Leaflet's handlers, which are bound once.
  const live = useRef({ picking, onPick, onSpot, m });
  useEffect(() => {
    live.current = { picking, onPick, onSpot, m };
  });

  // Create the map once.
  useEffect(() => {
    if (!el.current) return;
    const start = base ?? parking;
    // On touch screens one finger scrolls the page past the map; two fingers move and zoom it.
    const touch = matchMedia('(pointer: coarse)').matches;
    const instance = L.map(el.current, { zoomControl: true, attributionControl: true, dragging: !touch }).setView(
      start ? [start.lat, start.lng] : [31.5, 35.0],
      start ? 14 : 7,
    );
    instance.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    instance.on('click', (e: L.LeafletMouseEvent) => {
      const { picking: kind, onPick: pick } = live.current;
      if (kind) pick(kind, { lat: round(e.latlng.lat), lng: round(e.latlng.lng) });
    });
    spots.current = L.layerGroup().addTo(instance);
    map.current = instance;
    if (parking && base) instance.fitBounds(L.latLngBounds([parking, base]).pad(0.4), { maxZoom: 16 });
    let hint: number | undefined;
    const onTouch = (e: TouchEvent) => {
      if (!touch || live.current.picking) return;
      setTwoFingers(e.touches.length === 1);
      window.clearTimeout(hint);
      if (e.touches.length === 1) hint = window.setTimeout(() => setTwoFingers(false), 1600);
    };
    // Two fingers belong to the map: keep the browser from scrolling the page with them.
    const onMove = (e: TouchEvent) => {
      if (touch && e.touches.length > 1 && e.cancelable) e.preventDefault();
    };
    const node = el.current;
    node.addEventListener('touchstart', onTouch, { passive: true });
    node.addEventListener('touchmove', onMove, { passive: false });
    return () => {
      node.removeEventListener('touchstart', onTouch);
      node.removeEventListener('touchmove', onMove);
      window.clearTimeout(hint);
      instance.remove();
      map.current = null;
      pins.current = {};
    };
    // Only the first render positions the map; later changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    tiles.current?.remove();
    // OSM's tile servers refuse requests without a Referer (tile usage policy), and some
    // browsers and privacy extensions drop it for cross-site images. Ask for it explicitly.
    const t = L.tileLayer(LAYERS[layer].url, { ...LAYERS[layer].options, referrerPolicy: 'strict-origin-when-cross-origin' });
    tiles.current = t.addTo(instance);
    if (layer !== 'topo') return;
    // OpenTopoMap is run by volunteers and sometimes stops answering, leaving the map grey.
    // If no tile arrives in time (or several fail), fall back to the street map and say why.
    let loaded = false;
    let failed = 0;
    const fallBack = () => {
      if (loaded || tiles.current !== t) return;
      setStatus(live.current.m.location.topoDown);
      setLayer('map');
    };
    t.on('tileload', () => (loaded = true));
    t.on('tileerror', () => ++failed >= 4 && fallBack());
    const timer = window.setTimeout(fallBack, TOPO_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [layer]);

  // Keep the two pins in sync with the trip.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const sync = (kind: PointKind, p?: GeoPoint) => {
      const pin = pins.current[kind];
      if (!p) {
        pin?.remove();
        delete pins.current[kind];
        return;
      }
      if (pin) pin.setLatLng(p);
      else {
        const marker = L.marker(p, { icon: pinIcon(kind), draggable: true, title: kind === 'parking' ? L10n.parking : L10n.base });
        marker.on('dragend', () => {
          const ll = marker.getLatLng();
          live.current.onPick(kind, { lat: round(ll.lat), lng: round(ll.lng) });
        });
        pins.current[kind] = marker.addTo(instance);
      }
    };
    sync('parking', parking);
    sync('base', base);
  }, [parking, base, L10n.parking, L10n.base]);

  /** Back to the trip's points: both in view, or centered on the one there is. */
  const recenter = () => {
    const instance = map.current;
    if (!instance) return;
    if (parking && base) instance.flyToBounds(L.latLngBounds([parking, base]).pad(0.4), { maxZoom: 16, duration: 0.6 });
    else if (base ?? parking) instance.flyTo((base ?? parking)!, 15, { duration: 0.6 });
  };

  useEffect(() => {
    if (focus && map.current) map.current.flyTo(focus.point, Math.max(map.current.getZoom(), 14), { duration: 0.6 });
  }, [focus]);

  const findClimbing = async () => {
    const instance = map.current;
    if (!instance || busy) return;
    if (instance.getZoom() < MIN_SEARCH_ZOOM) {
      setStatus(L10n.zoomIn);
      return;
    }
    const b = instance.getBounds();
    setBusy(true);
    setStatus(L10n.finding);
    try {
      const found = await climbingInBounds({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() });
      spots.current?.clearLayers();
      for (const spot of found) {
        const marker = L.circleMarker(spot.point, { radius: 7, color: '#1f2a26', weight: 2, fillColor: '#e4572e', fillOpacity: 0.9 });
        marker.bindPopup(() => spotPopup(spot), { closeButton: true });
        spots.current?.addLayer(marker);
      }
      setStatus(found.length ? L10n.found(found.length) : L10n.noneFound);
    } catch {
      setStatus(L10n.findFailed);
    } finally {
      setBusy(false);
    }
  };

  /** Popup built from DOM nodes so names from the map data are never parsed as HTML. */
  const spotPopup = (spot: PlaceResult) => {
    const { m: t, onSpot: applySpot } = live.current;
    const box = document.createElement('div');
    box.className = 'spot-popup';
    box.dir = t.dir;
    const title = document.createElement('strong');
    title.textContent = spot.name || t.location.unnamedSpot;
    const meta = document.createElement('small');
    meta.textContent = [t.location.kinds[spot.kind ?? 'climbing'] ?? spot.kind, spot.detail].filter(Boolean).join(' · ');
    box.append(title, meta);
    for (const kind of ['base', 'parking'] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = kind === 'base' ? 'primary' : '';
      btn.textContent = kind === 'base' ? t.location.setBase : t.location.setParking;
      btn.onclick = () => {
        applySpot(spot, kind);
        map.current?.closePopup();
      };
      box.append(btn);
    }
    return box;
  };

  return (
    <div className={`location-map ${picking ? 'picking' : ''}`}>
      <div className="map-canvas" ref={el} dir="ltr" role="application" aria-label={L10n.mapLabel} />
      {(base || parking) && (
        <button className="map-recenter" onClick={recenter} title={L10n.recenterHint} aria-label={L10n.recenterHint}>
          ⌖ {L10n.recenter}
        </button>
      )}
      {twoFingers && (
        <div className="map-hint" aria-hidden>
          {L10n.twoFingers}
        </div>
      )}
      <div className="map-tools">
        <div className="segmented" role="radiogroup">
          {(Object.keys(LAYERS) as LayerId[]).map((id) => (
            <button key={id} role="radio" aria-checked={layer === id} className={layer === id ? 'on' : ''} onClick={() => setLayer(id)}>
              {L10n.layers[id]}
            </button>
          ))}
        </div>
        <button onClick={findClimbing} disabled={busy}>
          {busy ? <MiddlemarkSpinner size={16} /> : '🧗'} {L10n.findClimbing}
        </button>
        {status && (
          <span className="map-status" role="status">
            {status}
          </span>
        )}
      </div>
    </div>
  );
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
