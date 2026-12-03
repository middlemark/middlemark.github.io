import { describe, expect, it } from 'vitest';
import { decodePlusCode, distanceM, formatDms, parseLocation } from './parse';
import { parseWaypoints } from './waypoints';

const point = (text: string) => {
  const r = parseLocation(text);
  return r?.kind === 'point' ? r.point : r;
};

describe('parseLocation', () => {
  it('reads decimal coordinates in common layouts', () => {
    expect(point('32.7154, 35.1289')).toEqual({ lat: 32.7154, lng: 35.1289 });
    expect(point('32.7154 35.1289')).toEqual({ lat: 32.7154, lng: 35.1289 });
    expect(point('-33.9, 18.4')).toEqual({ lat: -33.9, lng: 18.4 });
    expect(point('N32.7154 E35.1289')).toEqual({ lat: 32.7154, lng: 35.1289 });
    expect(point('33.9S, 18.4E')).toEqual({ lat: -33.9, lng: 18.4 });
  });

  it('reads degrees-minutes-seconds and degrees-decimal-minutes', () => {
    const dms = point(`31°50'05.9"N 35°17'52.1"E`) as { lat: number; lng: number };
    expect(dms.lat).toBeCloseTo(31.83497, 4);
    expect(dms.lng).toBeCloseTo(35.29781, 4);
    const ddm = point(`N 39° 55.512' W 105° 17.172'`) as { lat: number; lng: number };
    expect(ddm.lat).toBeCloseTo(39.9252, 4);
    expect(ddm.lng).toBeCloseTo(-105.2862, 4);
  });

  it('reads map links', () => {
    expect(point('https://www.google.com/maps/place/Ein+Prat/@31.83,35.29,15z/data=!3m1!4b1!4m6!3m5!3d31.8349906!4d35.2978076')).toEqual({
      lat: 31.8349906,
      lng: 35.2978076,
    });
    expect(point('https://www.google.com/maps/@39.9142,-105.2862,14z')).toEqual({ lat: 39.9142, lng: -105.2862 });
    expect(point('https://www.google.com/maps/search/?api=1&query=47.5951,-122.3316')).toEqual({ lat: 47.5951, lng: -122.3316 });
    expect(point('https://maps.apple.com/?ll=37.7749,-122.4194&q=Pin')).toEqual({ lat: 37.7749, lng: -122.4194 });
    expect(point('https://waze.com/ul?ll=32.0853%2C34.7818&navigate=yes')).toEqual({ lat: 32.0853, lng: 34.7818 });
    expect(point('https://www.waze.com/live-map/directions?to=ll.32.0853%2C34.7818')).toEqual({ lat: 32.0853, lng: 34.7818 });
    expect(point('https://www.openstreetmap.org/?mlat=46.5&mlon=7.9#map=15/46.5/7.9')).toEqual({ lat: 46.5, lng: 7.9 });
    expect(point('https://www.openstreetmap.org/#map=17/45.83/6.86')).toEqual({ lat: 45.83, lng: 6.86 });
    expect(point('geo:32.1,35.2?z=15')).toEqual({ lat: 32.1, lng: 35.2 });
  });

  it('recognizes links and codes it cannot resolve offline', () => {
    expect(parseLocation('https://maps.app.goo.gl/AbCdEf123')).toEqual({ kind: 'shortLink' });
    expect(parseLocation('QQ8F+X2 Jerusalem')).toEqual({ kind: 'shortPlusCode' });
  });

  it('decodes full Plus Codes', () => {
    const p = decodePlusCode('8FVC9G8F+6X')!;
    expect(p.lat).toBeCloseTo(47.365562, 4);
    expect(p.lng).toBeCloseTo(8.5249375, 6);
    expect(point('8FVC9G8F+6X')).toEqual(p);
  });

  it('leaves place names for search', () => {
    expect(parseLocation('Ein Prat')).toBeNull();
    expect(parseLocation('Wadi Rum 2')).toBeNull();
    expect(parseLocation('100, 200')).toBeNull();
  });
});

describe('formatting', () => {
  it('writes rescue-friendly DMS', () => {
    expect(formatDms({ lat: 31.8349906, lng: 35.2978076 })).toBe(`31°50'06.0"N 35°17'52.1"E`);
    expect(formatDms({ lat: 10.99999999, lng: 0.5 })).toBe(`11°00'00.0"N 0°30'00.0"E`);
    expect(formatDms({ lat: -33.9, lng: -18.4 })).toBe(`33°54'00.0"S 18°24'00.0"W`);
  });

  it('measures distance', () => {
    expect(Math.round(distanceM({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) / 1000)).toBe(111);
  });
});

describe('parseWaypoints', () => {
  it('reads GPX waypoints and track ends', () => {
    const gpx = `<?xml version="1.0"?><gpx version="1.1">
      <wpt lat="31.83" lon="35.29"><name>Parking &amp; trailhead</name></wpt>
      <wpt lat="31.84" lon="35.30"/>
      <trk><name>Approach</name><trkseg>
        <trkpt lat="31.80" lon="35.20"><ele>300</ele></trkpt>
        <trkpt lat="31.81" lon="35.21"></trkpt>
        <trkpt lat="31.82" lon="35.22"/>
      </trkseg></trk></gpx>`;
    expect(parseWaypoints(gpx)).toEqual([
      { name: 'Parking & trailhead', point: { lat: 31.83, lng: 35.29 }, kind: 'waypoint' },
      { name: '', point: { lat: 31.84, lng: 35.3 }, kind: 'waypoint' },
      { name: 'Approach', point: { lat: 31.8, lng: 35.2 }, kind: 'trackStart' },
      { name: 'Approach', point: { lat: 31.82, lng: 35.22 }, kind: 'trackEnd' },
    ]);
  });

  it('reads KML placemarks (lng,lat order) and lines', () => {
    const kml = `<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
      <Placemark><name><![CDATA[Crag base]]></name><Point><coordinates>35.30,31.84,0</coordinates></Point></Placemark>
      <Placemark><name>Trail</name><LineString><coordinates>35.20,31.80,0 35.25,31.81,0</coordinates></LineString></Placemark>
      </Document></kml>`;
    expect(parseWaypoints(kml)).toEqual([
      { name: 'Crag base', point: { lat: 31.84, lng: 35.3 }, kind: 'waypoint' },
      { name: 'Trail', point: { lat: 31.8, lng: 35.2 }, kind: 'trackStart' },
      { name: 'Trail', point: { lat: 31.81, lng: 35.25 }, kind: 'trackEnd' },
    ]);
  });

  it('rejects other files', () => {
    expect(() => parseWaypoints('{"not":"xml"}')).toThrow();
  });
});
