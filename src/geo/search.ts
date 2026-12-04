import { allNames, otherNames } from '../crags/names';
import type { CragRecord, GeoPoint } from '../domain/types';
import { isValid } from './parse';

/** One search hit, whatever service it came from. */
export interface PlaceResult {
  id: string;
  name: string;
  /** Region / path, e.g. "Boulder, Colorado, USA". */
  detail: string;
  point: GeoPoint;
  source: 'saved' | 'community' | 'OpenBeta' | 'OpenStreetMap';
  /** Number of routes, when the source knows it. */
  climbs?: number;
  /** OSM climbing tag value (crag, area, route_bottom…) for map spots. */
  kind?: string;
  saved?: CragRecord;
}

const TIMEOUT_MS = 10000;
/** Overpass queries can queue for a long time on the busy main server. */
const OVERPASS_TIMEOUT_MS = 45000;

function withTimeout(signal?: AbortSignal, ms = TIMEOUT_MS): AbortSignal {
  const t = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, t]) : t;
}

/** Saved and community crags first: instant and offline. Matches either language's name. */
export function searchSaved(q: string, crags: CragRecord[], source: 'saved' | 'community' = 'saved'): PlaceResult[] {
  const needle = q.trim().toLocaleLowerCase();
  if (!needle) return [];
  return cragResults(
    crags.filter((c) => allNames(c).some((n) => n.toLocaleLowerCase().includes(needle))),
    source,
  );
}

/** Crags as results, for browsing the whole list. */
export function cragResults(crags: CragRecord[], source: 'saved' | 'community' = 'saved'): PlaceResult[] {
  return crags
    .filter((c) => c.base || c.parking)
    .map((c) => ({ id: `${source}:${c.id}`, name: c.name, detail: [otherNames(c).join(' · '), c.notes].filter(Boolean).join(' · '), point: (c.base ?? c.parking)!, source, saved: c }));
}

interface OpenBetaArea {
  uuid: string;
  areaName: string;
  pathTokens: string[];
  totalClimbs: number;
  metadata: { lat: number; lng: number };
}

/** OpenBeta: open climbing database with areas, crags and route counts. */
export async function searchOpenBeta(q: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const query = `query($q:String!){ areas(filter:{area_name:{match:$q}}){ uuid areaName pathTokens totalClimbs metadata { lat lng } } }`;
  const res = await fetch('https://api.openbeta.io/', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { q } }),
    signal: withTimeout(signal),
  });
  if (!res.ok) throw new Error(`OpenBeta ${res.status}`);
  const json = (await res.json()) as { data?: { areas?: OpenBetaArea[] } };
  return (json.data?.areas ?? [])
    .filter((a) => isValid(a.metadata))
    .sort((a, b) => b.totalClimbs - a.totalClimbs)
    .slice(0, 8)
    .map((a) => ({
      id: `ob:${a.uuid}`,
      name: a.areaName,
      detail: a.pathTokens.slice(0, -1).reverse().slice(0, 3).join(', '),
      point: { lat: a.metadata.lat, lng: a.metadata.lng },
      source: 'OpenBeta',
      climbs: a.totalClimbs,
    }));
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { osm_type: string; osm_id: number; name?: string; city?: string; county?: string; state?: string; country?: string; osm_value?: string };
}

/** Photon: OpenStreetMap place search, for cliffs, canyons and parks that aren't tagged as climbing. */
export async function searchPlaces(q: string, lang: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const params = new URLSearchParams({ q, limit: '6' });
  // Photon only knows a few languages; others fall back to local names.
  if (['en', 'de', 'fr'].includes(lang)) params.set('lang', lang);
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal: withTimeout(signal) });
  if (!res.ok) throw new Error(`Photon ${res.status}`);
  const json = (await res.json()) as { features: PhotonFeature[] };
  return json.features
    .filter((f) => f.properties.name)
    .map((f) => {
      const p = f.properties;
      return {
        id: `osm:${p.osm_type}${p.osm_id}`,
        name: p.name!,
        detail: [p.city ?? p.county, p.state, p.country].filter(Boolean).join(', '),
        point: { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] },
        source: 'OpenStreetMap' as const,
        kind: p.osm_value,
      };
    })
    .filter((r) => isValid(r.point));
}

/** Public Overpass servers, tried in order (the main one is often busy). */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

export interface Bounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** Climbing crags, areas and route starts tagged in OpenStreetMap inside the given box. */
export async function climbingInBounds(b: Bounds, signal?: AbortSignal): Promise<PlaceResult[]> {
  const box = `(${b.south},${b.west},${b.north},${b.east})`;
  const data = `[out:json][timeout:40];(nwr["sport"="climbing"]${box};nwr["climbing"~"^(crag|area|route_bottom)$"]${box};);out center 300;`;
  // Servers differ a lot in load (the main one can take 30+ s); ask all and keep the first good answer.
  const race = new AbortController();
  const stop = signal ? AbortSignal.any([signal, race.signal]) : race.signal;
  const attempt = async (url: string) => {
    const res = await fetch(`${url}?data=${encodeURIComponent(data)}`, { signal: withTimeout(stop, OVERPASS_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Overpass ${res.status}`);
    // Busy mirrors answer 200 with an HTML error page, which fails here and loses the race.
    return (await res.json()) as { elements: OverpassElement[] };
  };
  try {
    const json = await Promise.any(OVERPASS.map(attempt));
    return json.elements.map(toPlace).filter((r) => isValid(r.point));
  } finally {
    race.abort();
  }
}

function toPlace(e: OverpassElement): PlaceResult {
  const t = e.tags ?? {};
  return {
    id: `osm:${e.type}${e.id}`,
    name: t.name ?? t['name:en'] ?? '',
    detail: [t['climbing:grade:french'] ?? t['climbing:grade:uiaa']].filter(Boolean).join(' · '),
    point: { lat: e.lat ?? e.center?.lat ?? NaN, lng: e.lon ?? e.center?.lon ?? NaN },
    source: 'OpenStreetMap',
    kind: t.climbing ?? 'climbing',
    climbs: t['climbing:routes'] ? Number(t['climbing:routes']) || undefined : undefined,
  };
}
