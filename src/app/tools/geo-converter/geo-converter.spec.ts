// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import { formatDdm, formatDecimal, formatDms, formatUtm, fromUtm, parseCoordinate, toUtm, utmZone } from './coords';
import { detectFormat, lossNotes, parseGeo, summarize, toCsv, toGeoJson, toGpx, toKml, type Feature, type GeoErrorCode, type GeoFormat } from './geo-converter';

const GPX = `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
<wpt lat="45.1" lon="7.2"><ele>300</ele><name>A &amp; B</name></wpt>
<rte><name>R</name><rtept lat="45" lon="7"/></rte>
<trk><name>T</name><trkseg><trkpt lat="45.0" lon="7.0"><ele>100</ele><time>2026-01-01T10:00:00Z</time></trkpt><trkpt lat="45.001" lon="7.001"/></trkseg><trkseg><trkpt lat="46" lon="8"/></trkseg></trk></gpx>`;

async function code(text: string, format: GeoFormat): Promise<GeoErrorCode | 'ok'> {
  return parseGeo(text, format).then(
    () => 'ok' as const,
    (e: { code: GeoErrorCode }) => e.code,
  );
}

describe('formati', () => {
  it('riconosce il formato', () => {
    expect(detectFormat(GPX)).toBe('gpx');
    expect(detectFormat('<?xml version="1.0"?><kml>')).toBe('kml');
    expect(detectFormat(' {"type":"Point"}')).toBe('geojson');
    expect(detectFormat('lat,lon\n1,2')).toBe('csv');
  });

  it('legge un GPX con waypoint, rotta e traccia', async () => {
    const d = await parseGeo(GPX, 'gpx');
    expect(summarize(d.features)).toEqual({ points: 1, tracks: 1, routes: 1, polygons: 0, vertices: 5 });
    expect(d.features[0]).toMatchObject({ name: 'A & B', parts: [[{ lat: 45.1, lon: 7.2, ele: 300 }]] });
    expect(d.features[2].parts).toHaveLength(2);
    expect(d.features[2].parts[0][0].time).toBe('2026-01-01T10:00:00Z');
  });

  it('il giro GPX, GeoJSON, CSV e GPX conserva i dati', async () => {
    const a = (await parseGeo(GPX, 'gpx')).features;
    const b = (await parseGeo(toGeoJson(a), 'geojson')).features;
    const c = (await parseGeo(await toCsv(b), 'csv')).features;
    expect(toGpx(c)).toBe(toGpx(a));
  });

  it('GeoJSON usa longitudine e latitudine e chiude gli anelli nel verso di RFC 7946', () => {
    const ring = [{ lat: 0, lon: 0 }, { lat: 1, lon: 0 }, { lat: 1, lon: 1 }];
    const json = JSON.parse(toGeoJson([{ kind: 'polygon', name: '', desc: '', parts: [ring] }]));
    expect(json.features[0].geometry.coordinates[0]).toEqual([[0, 0], [1, 1], [0, 1], [0, 0]]);
  });

  it('legge KML: punto, linea, poligono con buco, gx:Track e MultiGeometry', async () => {
    const kml = `<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><Folder>
<Placemark><name>P</name><Point><coordinates>7,45,0</coordinates></Point></Placemark>
<Placemark><MultiGeometry><LineString><coordinates>7,45,10 8,46,20</coordinates></LineString><LineString><coordinates>9,47 10,48</coordinates></LineString></MultiGeometry></Placemark>
<Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>0,0 4,0 4,4 0,0</coordinates></LinearRing></outerBoundaryIs><innerBoundaryIs><LinearRing><coordinates>1,1 2,1 2,2 1,1</coordinates></LinearRing></innerBoundaryIs></Polygon></Placemark>
<Placemark><gx:Track><when>2026-01-01T00:00:00Z</when><gx:coord>7 45 5</gx:coord></gx:Track></Placemark>
</Folder></Document></kml>`;
    const d = await parseGeo(kml, 'kml');
    expect(d.features.map((f) => [f.kind, f.parts.length])).toEqual([['point', 1], ['track', 2], ['polygon', 2], ['track', 1]]);
    expect(d.features[0].parts[0][0]).toEqual({ lat: 45, lon: 7 });
    expect(d.features[1].parts[0][1]).toEqual({ lat: 46, lon: 8, ele: 20 });
    expect(d.features[3].parts[0][0]).toEqual({ lat: 45, lon: 7, ele: 5, time: '2026-01-01T00:00:00Z' });
    const again = await parseGeo(toKml(d.features), 'kml');
    expect(again.features.map((f) => f.kind)).toEqual(['point', 'track', 'polygon', 'track']);
  });

  it('legge un CSV italiano, come punti o come traccia', async () => {
    const csv = 'Latitudine;Longitudine;Quota;Nome\n45,5;9,2;120;Uno\n45,6;9,3;;Due\n;9;;vuota';
    const points = await parseGeo(csv, 'csv');
    expect(points.skipped).toBe(1);
    expect(points.features.map((f) => f.name)).toEqual(['Uno', 'Due']);
    const track = await parseGeo(csv, 'csv', true);
    expect(track.features).toHaveLength(1);
    expect(track.features[0].parts[0]).toEqual([{ lat: 45.5, lon: 9.2, ele: 120 }, { lat: 45.6, lon: 9.3 }]);
  });

  it('neutralizza le formule nel CSV e protegge il testo XML', async () => {
    const f: Feature[] = [{ kind: 'point', name: '=1+1<x>\u0001', desc: '', parts: [[{ lat: -1, lon: -2 }]] }];
    expect(await toCsv(f)).toContain("'=1+1<x>");
    expect(await toCsv(f)).toContain(',-1,-2,');
    expect(toGpx(f)).toContain('<name>=1+1&lt;x&gt;</name>');
  });

  it('scrive una traccia molto lunga', () => {
    const part = Array.from({ length: 200_000 }, () => ({ lat: 1, lon: 1 }));
    expect(toGpx([{ kind: 'track', name: '', desc: '', parts: [part] }]).split('\n').length).toBeGreaterThan(200_000);
  });

  it('segnala le perdite', async () => {
    const d = await parseGeo(GPX, 'gpx');
    expect(lossNotes(d.features, 'kml')).toEqual(['timesKml']);
    expect(lossNotes(d.features, 'geojson')).toEqual([]);
    expect(lossNotes([{ kind: 'polygon', name: '', desc: '', parts: [[]] }], 'gpx')).toEqual(['polygonGpx']);
  });

  it('errori', async () => {
    expect(await code('  ', 'gpx')).toBe('empty');
    expect(await code('<gpx><wpt', 'gpx')).toBe('xml');
    expect(await code('<!DOCTYPE x><gpx/>', 'gpx')).toBe('doctype');
    expect(await code('<altro/>', 'gpx')).toBe('root');
    expect(await code('{', 'geojson')).toBe('json');
    expect(await code('{"a":1}', 'geojson')).toBe('geojson');
    expect(await code('a,b\n1,2', 'csv')).toBe('csvColumns');
    expect(await code('<gpx><wpt lat="100" lon="0"/></gpx>', 'gpx')).toBe('noData');
  });
});

describe('coordinate', () => {
  // esempio della voce «Universal Transverse Mercator coordinate system»: CN Tower
  const cn = { lat: 43.642567, lon: -79.387139 };

  it('UTM della CN Tower', () => {
    // l'esempio tronca ai metri interi (4833438), qui si arrotonda
    expect(Math.floor(toUtm(cn)!.northing)).toBe(4833438);
    expect(formatUtm(cn)).toBe('17T 630084 4833439');
  });

  it('UTM sul meridiano centrale e all’origine', () => {
    const u = toUtm({ lat: 45, lon: 3 })!;
    expect(u.easting).toBeCloseTo(500000, 3);
    expect(u.northing).toBeCloseTo(4982950.4, 1);
    expect(toUtm({ lat: 0, lon: 0 })!.easting).toBeCloseTo(166021.443, 2);
    expect(toUtm({ lat: -45, lon: 3 })!.northing).toBeCloseTo(10000000 - 4982950.4, 1);
  });

  it('UTM andata e ritorno', () => {
    for (const p of [cn, { lat: -33.9, lon: 18.4 }, { lat: 78, lon: 15 }, { lat: 60, lon: 5 }]) {
      const back = fromUtm(toUtm(p)!);
      expect(back.lat).toBeCloseTo(p.lat, 7);
      expect(back.lon).toBeCloseTo(p.lon, 7);
    }
  });

  it('fusi speciali e limiti di latitudine', () => {
    expect(utmZone(60, 5)).toBe(32);
    expect(utmZone(78, 15)).toBe(33);
    expect(utmZone(0, 180)).toBe(60);
    expect(toUtm({ lat: 85, lon: 0 })).toBeNull();
  });

  it('formatta senza 60 secondi', () => {
    expect(formatDms(cn)).toBe(`43° 38' 33.24" N, 79° 23' 13.70" W`);
    expect(formatDdm(cn)).toBe(`43° 38.5540' N, 79° 23.2283' W`);
    expect(formatDecimal(cn)).toBe('43.642567, -79.387139');
    expect(formatDms({ lat: 0.99999999, lon: 0 })).toBe(`1° 0' 0.00" N, 0° 0' 0.00" E`);
  });

  it('legge le forme comuni', () => {
    for (const s of [
      '43.642567, -79.387139',
      '43,642567 -79,387139',
      '43,642567; -79,387139',
      '43.642567,-79.387139',
      'geo:43.642567,-79.387139;u=10',
      `43°38'33.24"N 79°23'13.7"W`,
      'N 43° 38.554′, O 79° 23.2283′',
      '79°23\'13.7"W 43°38\'33.24"N',
      '43 38 33.24 -79 23 13.7',
      '17T 630084 4833439',
    ]) {
      const p = parseCoordinate(s);
      expect(p?.lat, s).toBeCloseTo(43.64257, 4);
      expect(p?.lon, s).toBeCloseTo(-79.38714, 4);
    }
  });

  it('33S con metri da emisfero sud', () => {
    expect(parseCoordinate('34S 261877 6243185')).toMatchObject({ assumedSouth: true });
    expect(parseCoordinate('33S 500000 4100000')?.lat).toBeGreaterThan(36);
  });

  it('rifiuta il resto', () => {
    for (const s of ['', 'ciao', '91, 0', '0, 181', '45°70\' N 9° E', '45.5° 30\' N 9 E', '45 N 9 N', '45 N 9', '-45 S 9 E', '45', '61T 500000 0']) {
      expect(parseCoordinate(s), s).toBeNull();
    }
  });
});
