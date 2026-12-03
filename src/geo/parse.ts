import type { GeoPoint } from '../domain/types';

/**
 * Turns pasted text into a point without any network call:
 * decimal or DMS coordinates, Google Maps / Apple Maps / Waze / OpenStreetMap
 * links, geo: URIs and full Plus Codes.
 */
export type ParseResult =
  | { kind: 'point'; point: GeoPoint }
  /** A short share link (maps.app.goo.gl, waze.com/ul/h…) that only its server can expand. */
  | { kind: 'shortLink' }
  /** A Plus Code without its area prefix (e.g. "QQ8F+X2 Jerusalem"). */
  | { kind: 'shortPlusCode' };

export function isValid(p: GeoPoint): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && !(p.lat === 0 && p.lng === 0);
}

const pt = (lat: number, lng: number): GeoPoint | null => {
  const p = { lat, lng };
  return isValid(p) ? p : null;
};

/** "lat,lng" or "lat lng" with plain numbers. */
function pair(text: string): GeoPoint | null {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*(?:,|%2C|\s)\s*(-?\d{1,3}(?:\.\d+)?)\s*$/i.exec(text);
  return m ? pt(parseFloat(m[1]), parseFloat(m[2])) : null;
}

// ── Links ────────────────────────────────────────────────────────

const SHORT_LINK = /(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|waze\.com\/ul\/h|maps\.apple\/p\/|osm\.org\/go\/)/i;

function fromUrl(text: string): ParseResult | null {
  const raw = text.trim();
  if (!/^(?:https?:\/\/|www\.|geo:|maps\.|waze\.|osm\.org)/i.test(raw)) return null;
  if (SHORT_LINK.test(raw)) return { kind: 'shortLink' };

  const geo = /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i.exec(raw);
  if (geo) return asPoint(pt(parseFloat(geo[1]), parseFloat(geo[2])));

  let url: URL;
  try {
    url = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const full = decodeURIComponent(url.href);

  // Google: the place itself (!3d…!4d…) beats the camera position (@…).
  const place = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(full);
  if (place) return asPoint(pt(parseFloat(place[1]), parseFloat(place[2])));

  // OpenStreetMap marker.
  const mlat = url.searchParams.get('mlat');
  const mlon = url.searchParams.get('mlon');
  if (mlat && mlon) return asPoint(pt(parseFloat(mlat), parseFloat(mlon)));

  // Waze "to=ll.lat,lng".
  const to = url.searchParams.get('to');
  if (to?.startsWith('ll.')) {
    const p = pair(to.slice(3));
    if (p) return asPoint(p);
  }

  for (const key of ['q', 'query', 'destination', 'daddr', 'll', 'coordinate', 'sll', 'center']) {
    const v = url.searchParams.get(key);
    const p = v ? (pair(v) ?? parseCoordinates(v)) : null;
    if (p) return asPoint(p);
  }

  const at = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(full);
  if (at) return asPoint(pt(parseFloat(at[1]), parseFloat(at[2])));

  // OpenStreetMap "#map=zoom/lat/lng".
  const hash = /map=\d+(?:\.\d+)?\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/.exec(url.hash);
  if (hash) return asPoint(pt(parseFloat(hash[1]), parseFloat(hash[2])));

  // Google search-style path: /maps/search/32.1,35.2 or /maps/place/32.1,35.2
  const path = /\/(-?\d{1,2}\.\d+),\+?(-?\d{1,3}\.\d+)/.exec(url.pathname);
  if (path) return asPoint(pt(parseFloat(path[1]), parseFloat(path[2])));
  return null;
}

const asPoint = (p: GeoPoint | null): ParseResult | null => (p ? { kind: 'point', point: p } : null);

// ── Coordinates ──────────────────────────────────────────────────

const HEMI = '[NSEW]';
const COMPONENT = new RegExp(
  `(${HEMI})?\\s*(-?\\d{1,3}(?:\\.\\d+)?)\\s*(?:°|º|˚|deg)\\s*(?:(\\d{1,2}(?:\\.\\d+)?)\\s*(?:'|′|’|min)\\s*)?(?:(\\d{1,2}(?:\\.\\d+)?)\\s*(?:"|″|”|''|sec)\\s*)?(${HEMI})?`,
  'gi',
);

/** Decimal, degree-minute or degree-minute-second coordinates. */
export function parseCoordinates(text: string): GeoPoint | null {
  const s = text.trim();
  const plain = pair(s);
  if (plain) return plain;

  // Decimal with hemisphere letters: "N32.7154 E35.1289", "32.7154N, 35.1289E".
  const lettered = new RegExp(`^(${HEMI})?\\s*(\\d{1,3}(?:\\.\\d+)?)\\s*(${HEMI})?\\s*[,;\\s]\\s*(${HEMI})?\\s*(\\d{1,3}(?:\\.\\d+)?)\\s*(${HEMI})?$`, 'i').exec(s);
  if (lettered && (lettered[1] || lettered[3]) && (lettered[4] || lettered[6])) {
    return orient(
      { value: parseFloat(lettered[2]), hemi: (lettered[1] || lettered[3]).toUpperCase() },
      { value: parseFloat(lettered[5]), hemi: (lettered[4] || lettered[6]).toUpperCase() },
    );
  }

  const parts = [...s.matchAll(COMPONENT)].filter((m) => m[0].trim());
  if (parts.length !== 2) return null;
  const [a, b] = parts.map((m) => {
    const deg = parseFloat(m[2]);
    const value = Math.abs(deg) + (parseFloat(m[3] ?? '0') || 0) / 60 + (parseFloat(m[4] ?? '0') || 0) / 3600;
    return { value: deg < 0 ? -value : value, pre: (m[1] ?? '').toUpperCase(), post: (m[5] ?? '').toUpperCase() };
  });
  // "N 39° 55' W 105° 17'": the first match swallows the second's leading letter.
  if (a.pre && a.post && !b.pre && !b.post) {
    b.pre = a.post;
    a.post = '';
  }
  return orient({ value: a.value, hemi: a.pre || a.post }, { value: b.value, hemi: b.pre || b.post });
}

function orient(a: { value: number; hemi: string }, b: { value: number; hemi: string }): GeoPoint | null {
  const signed = (c: { value: number; hemi: string }) => (c.hemi === 'S' || c.hemi === 'W' ? -Math.abs(c.value) : c.value);
  // Longitude written first ("E35.12 N32.71"): swap.
  if (a.hemi === 'E' || a.hemi === 'W' || b.hemi === 'N' || b.hemi === 'S') return pt(signed(b), signed(a));
  return pt(signed(a), signed(b));
}

// ── Plus Codes (Open Location Code) ──────────────────────────────

const OLC = '23456789CFGHJMPQRVWX';

/** Decodes a full Plus Code (e.g. "8G3QQ8FH+X2") to the center of its area. */
export function decodePlusCode(input: string): GeoPoint | null {
  const code = input.trim().toUpperCase().split(/\s/)[0];
  if (!/^[23456789CFGHJMPQRVWX0]{2,8}\+[23456789CFGHJMPQRVWX]*$/.test(code) || code.indexOf('+') !== 8) return null;
  const digits = code.replace('+', '').replace(/0+$/, '');
  let lat = -90;
  let lng = -180;
  let latPlace = 20;
  let lngPlace = 20;
  const pairs = Math.min(digits.length, 10);
  for (let i = 0; i < pairs; i += 2) {
    if (i > 0) {
      latPlace /= 20;
      lngPlace /= 20;
    }
    lat += OLC.indexOf(digits[i]) * latPlace;
    lng += OLC.indexOf(digits[i + 1] ?? '2') * lngPlace;
  }
  for (const ch of digits.slice(10)) {
    latPlace /= 5;
    lngPlace /= 4;
    const idx = OLC.indexOf(ch);
    lat += Math.floor(idx / 4) * latPlace;
    lng += (idx % 4) * lngPlace;
  }
  return pt(round(lat + latPlace / 2), round(lng + lngPlace / 2));
}

const round = (n: number) => Math.round(n * 1e7) / 1e7;

/** Anything the user might paste. Returns null when the text should go to search instead. */
export function parseLocation(text: string): ParseResult | null {
  const s = text.trim();
  if (!s) return null;
  const link = fromUrl(s);
  if (link) return link;
  const plus = decodePlusCode(s);
  if (plus) return { kind: 'point', point: plus };
  if (/^[23456789CFGHJMPQRVWX]{4,7}\+[23456789CFGHJMPQRVWX]{2,}(?:\s|,|$)/i.test(s)) return { kind: 'shortPlusCode' };
  return asPoint(parseCoordinates(s));
}

// ── Display & navigation ─────────────────────────────────────────

export const formatPoint = (p: GeoPoint) => `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;

/** 31°50'05.9"N 35°17'52.1"E: the format rescue services and guidebooks read out. */
export function formatDms(p: GeoPoint): string {
  const one = (v: number, pos: string, neg: string) => {
    const a = Math.abs(v);
    // Work in tenths of a second so rounding carries into minutes and degrees.
    const tenths = Math.round(a * 36000);
    const d = Math.floor(tenths / 36000);
    const m = Math.floor((tenths % 36000) / 600);
    const sec = ((tenths % 600) / 10).toFixed(1);
    return `${d}°${String(m).padStart(2, '0')}'${sec.padStart(4, '0')}"${v >= 0 ? pos : neg}`;
  };
  return `${one(p.lat, 'N', 'S')} ${one(p.lng, 'E', 'W')}`;
}

export const navLinks = (p: GeoPoint) => ({
  google: `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`,
  waze: `https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes`,
  osm: `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`,
});

/** Great-circle distance in meters. */
export function distanceM(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
