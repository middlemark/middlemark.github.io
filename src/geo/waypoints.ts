import type { GeoPoint } from '../domain/types';
import { isValid } from './parse';

/** A point read from a GPX or KML file. Track/line ends are offered as approach start (parking) and end (crag). */
export interface Waypoint {
  name: string;
  point: GeoPoint;
  kind: 'waypoint' | 'trackStart' | 'trackEnd';
}

const text = (xml: string, tag: string) => {
  const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(xml);
  return m ? decode(m[1]) : '';
};

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
    .trim();
}

const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(tag);
  return m ? parseFloat(m[1]) : NaN;
};

function push(out: Waypoint[], name: string, point: GeoPoint, kind: Waypoint['kind']) {
  if (isValid(point)) out.push({ name, point, kind });
}

function gpx(xml: string): Waypoint[] {
  const out: Waypoint[] = [];
  for (const m of xml.matchAll(/<(wpt|rtept)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi)) {
    push(out, text(m[3] ?? '', 'name'), { lat: attr(m[2], 'lat'), lng: attr(m[2], 'lon') }, 'waypoint');
  }
  for (const trk of xml.matchAll(/<trk\b[^>]*>([\s\S]*?)<\/trk>/gi)) {
    const pts = [...trk[1].matchAll(/<trkpt\b([^>]*?)(?:\/>|>)/gi)].map((p) => ({ lat: attr(p[1], 'lat'), lng: attr(p[1], 'lon') }));
    if (!pts.length) continue;
    const name = text(trk[1].replace(/<trkseg[\s\S]*$/i, ''), 'name');
    push(out, name, pts[0], 'trackStart');
    if (pts.length > 1) push(out, name, pts[pts.length - 1], 'trackEnd');
  }
  return out;
}

/** KML coordinates are "lng,lat[,alt]" separated by whitespace. */
const kmlCoords = (s: string): GeoPoint[] =>
  s
    .trim()
    .split(/\s+/)
    .map((c) => c.split(',').map(Number))
    .filter((c) => c.length >= 2)
    .map(([lng, lat]) => ({ lat, lng }));

function kml(xml: string): Waypoint[] {
  const out: Waypoint[] = [];
  for (const m of xml.matchAll(/<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi)) {
    const body = m[1];
    const name = text(body.replace(/<(Point|LineString)\b[\s\S]*$/i, ''), 'name');
    const point = /<Point\b[^>]*>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i.exec(body);
    if (point) {
      const [p] = kmlCoords(point[1]);
      if (p) push(out, name, p, 'waypoint');
      continue;
    }
    const line = /<LineString\b[^>]*>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/i.exec(body);
    if (line) {
      const pts = kmlCoords(line[1]);
      if (pts.length) push(out, name, pts[0], 'trackStart');
      if (pts.length > 1) push(out, name, pts[pts.length - 1], 'trackEnd');
    }
  }
  return out;
}

/** Reads waypoints and track ends from GPX or KML text. Throws when it is neither. */
export function parseWaypoints(xml: string): Waypoint[] {
  if (/<gpx\b/i.test(xml)) return gpx(xml);
  if (/<kml\b/i.test(xml)) return kml(xml);
  throw new Error('Not a GPX or KML file');
}
