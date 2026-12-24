// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Lettura e scrittura di GPX, KML, GeoJSON e CSV. Il modello comune è una lista di elementi geografici.
import { neutralizeFormula } from '../csv-json-converter/convert';
import { parseCsv, unparseCsv } from '../csv-json-converter/convert-io';

export type GeoFormat = 'gpx' | 'kml' | 'geojson' | 'csv';
export const GEO_FORMATS: readonly GeoFormat[] = ['gpx', 'kml', 'geojson', 'csv'];

export interface GeoPoint {
  lat: number;
  lon: number;
  ele?: number;
  /** Istante in formato ISO 8601, lasciato com'è nel file. */
  time?: string;
}

export type FeatureKind = 'point' | 'track' | 'route' | 'polygon';

/** Un punto ha una sola parte di un punto; una traccia ha un segmento per parte; un poligono un anello per parte. */
export interface Feature {
  kind: FeatureKind;
  name: string;
  desc: string;
  parts: GeoPoint[][];
}

export interface GeoData {
  features: Feature[];
  /** Punti scartati perché senza coordinate valide. */
  skipped: number;
}

export type GeoErrorCode = 'empty' | 'tooBig' | 'tooMany' | 'xml' | 'doctype' | 'root' | 'json' | 'geojson' | 'csvColumns' | 'noData';

export class GeoError extends Error {
  constructor(readonly code: GeoErrorCode) {
    super(code);
  }
}

export const MAX_GEO_CHARS = 30_000_000;
export const MAX_POINTS = 300_000;

export function detectFormat(text: string): GeoFormat {
  const head = text.slice(0, 2000).replace(/^\uFEFF/, '').trimStart();
  if (head.startsWith('<')) return /<(?:[\w-]+:)?kml[\s>/]/.test(head) ? 'kml' : 'gpx';
  return head.startsWith('{') || head.startsWith('[') ? 'geojson' : 'csv';
}

// ---- lettura --------------------------------------------------------------------------------------------------------

/** Raccoglie i punti validi, conta quelli scartati e limita la quantità. */
class Collector {
  readonly features: Feature[] = [];
  skipped = 0;
  private count = 0;

  point(lat: number, lon: number, ele?: number, time?: string): GeoPoint | null {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      this.skipped++;
      return null;
    }
    if (++this.count > MAX_POINTS) throw new GeoError('tooMany');
    const p: GeoPoint = { lat, lon };
    if (ele !== undefined && Number.isFinite(ele)) p.ele = ele;
    if (time) p.time = time;
    return p;
  }

  add(kind: FeatureKind, name: string, desc: string, parts: (GeoPoint | null)[][]): void {
    const clean = parts.map((part) => part.filter((p): p is GeoPoint => p !== null)).filter((part) => part.length > 0);
    if (clean.length > 0) this.features.push({ kind, name, desc, parts: clean });
  }
}

/** Numero da testo; NaN se vuoto (Number('') sarebbe 0). Accetta la virgola decimale. */
function num(s: string | null | undefined): number {
  const v = (s ?? '').trim().replace(/^([+-]?\d+),(\d+)$/, '$1.$2');
  return v === '' ? NaN : Number(v);
}

const kids = (el: Element, name: string): Element[] => Array.from(el.children).filter((c) => c.localName === name);
const kidText = (el: Element, name: string): string => kids(el, name)[0]?.textContent?.trim() ?? '';

function xmlRoot(text: string): Element {
  // le entità definite in un DOCTYPE non servono a GPX e KML e possono espandersi senza limiti
  if (/<!DOCTYPE/i.test(text)) throw new GeoError('doctype');
  const doc = new DOMParser().parseFromString(text.replace(/^\uFEFF/, '').trimStart(), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0 || !doc.documentElement) throw new GeoError('xml');
  return doc.documentElement;
}

function readGpx(text: string, out: Collector): void {
  const root = xmlRoot(text);
  if (root.localName !== 'gpx') throw new GeoError('root');
  const point = (el: Element): GeoPoint | null => out.point(num(el.getAttribute('lat')), num(el.getAttribute('lon')), num(kidText(el, 'ele')), kidText(el, 'time'));
  for (const el of kids(root, 'wpt')) out.add('point', kidText(el, 'name'), kidText(el, 'desc'), [[point(el)]]);
  for (const el of kids(root, 'rte')) out.add('route', kidText(el, 'name'), kidText(el, 'desc'), [kids(el, 'rtept').map(point)]);
  for (const el of kids(root, 'trk')) out.add('track', kidText(el, 'name'), kidText(el, 'desc'), kids(el, 'trkseg').map((s) => kids(s, 'trkpt').map(point)));
}

/** Coordinate KML: terne «lon,lat,quota» separate da spazi. Le quote tutte a zero sono il valore di riempimento. */
function kmlCoords(el: Element, out: Collector): (GeoPoint | null)[] {
  const tuples = kidText(el, 'coordinates').replace(/\s*,\s*/g, ',').split(/\s+/).filter(Boolean).map((t) => t.split(','));
  const hasEle = tuples.some((t) => Number(t[2] ?? 0) !== 0);
  return tuples.map(([lon, lat, ele]) => out.point(num(lat), num(lon), hasEle ? num(ele) : undefined));
}

interface KmlGeometry {
  points: GeoPoint[];
  lines: (GeoPoint | null)[][];
  polygons: (GeoPoint | null)[][][];
}

function kmlGeometry(el: Element, g: KmlGeometry, out: Collector, time: string): void {
  switch (el.localName) {
    case 'Point': {
      const p = kmlCoords(el, out)[0];
      if (p) g.points.push(time ? { ...p, time } : p);
      break;
    }
    case 'LineString':
    case 'LinearRing':
      g.lines.push(kmlCoords(el, out));
      break;
    case 'Polygon': {
      const rings = [...kids(el, 'outerBoundaryIs'), ...kids(el, 'innerBoundaryIs')].flatMap((b) => kids(b, 'LinearRing'));
      g.polygons.push(rings.map((r) => kmlCoords(r, out)));
      break;
    }
    case 'Track': {
      // estensione gx:Track: <when> e <gx:coord> in parallelo
      const when = kids(el, 'when').map((w) => w.textContent?.trim() ?? '');
      g.lines.push(
        kids(el, 'coord').map((c, i) => {
          const [lon, lat, ele] = (c.textContent ?? '').trim().split(/\s+/);
          return out.point(num(lat), num(lon), num(ele), when[i]);
        }),
      );
      break;
    }
    case 'MultiGeometry':
    case 'MultiTrack':
      for (const c of Array.from(el.children)) kmlGeometry(c, g, out, time);
      break;
  }
}

function readKml(text: string, out: Collector): void {
  const root = xmlRoot(text);
  if (root.localName !== 'kml') throw new GeoError('root');
  for (const pm of Array.from(root.getElementsByTagNameNS('*', 'Placemark'))) {
    const name = kidText(pm, 'name');
    const desc = kidText(pm, 'description');
    const stamp = kids(pm, 'TimeStamp')[0];
    const g: KmlGeometry = { points: [], lines: [], polygons: [] };
    for (const c of Array.from(pm.children)) kmlGeometry(c, g, out, stamp ? kidText(stamp, 'when') : '');
    for (const p of g.points) out.add('point', name, desc, [[p]]);
    if (g.lines.length > 0) out.add('track', name, desc, g.lines);
    for (const rings of g.polygons) out.add('polygon', name, desc, rings);
  }
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');

function geoJsonPosition(c: unknown, time: unknown, out: Collector): GeoPoint | null {
  const [lon, lat, ele] = arr(c);
  return out.point(
    typeof lat === 'number' ? lat : NaN,
    typeof lon === 'number' ? lon : NaN,
    typeof ele === 'number' ? ele : undefined,
    typeof time === 'string' ? time : undefined,
  );
}

function geoJsonGeometry(g: unknown, props: Json, out: Collector, depth: number): void {
  if (!isObj(g) || depth > 8) return;
  const name = str(props['name'] ?? props['title']);
  const desc = str(props['desc'] ?? props['description']);
  const times = props['coordTimes'];
  const line = (c: unknown, t: unknown) => arr(c).map((pos, i) => geoJsonPosition(pos, arr(t)[i], out));
  const kind: FeatureKind = props['gpxType'] === 'rte' ? 'route' : 'track';
  const coords = g['coordinates'];
  switch (g['type']) {
    case 'Point':
      out.add('point', name, desc, [[geoJsonPosition(coords, props['time'], out)]]);
      break;
    case 'MultiPoint':
      for (const c of arr(coords)) out.add('point', name, desc, [[geoJsonPosition(c, undefined, out)]]);
      break;
    case 'LineString':
      out.add(kind, name, desc, [line(coords, times)]);
      break;
    case 'MultiLineString':
      out.add(kind, name, desc, arr(coords).map((c, i) => line(c, arr(times)[i])));
      break;
    case 'Polygon':
      out.add('polygon', name, desc, arr(coords).map((c) => line(c, undefined)));
      break;
    case 'MultiPolygon':
      for (const poly of arr(coords)) out.add('polygon', name, desc, arr(poly).map((c) => line(c, undefined)));
      break;
    case 'GeometryCollection':
      for (const sub of arr(g['geometries'])) geoJsonGeometry(sub, props, out, depth + 1);
      break;
  }
}

const GEOJSON_TYPES = ['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection'];

function readGeoJson(text: string, out: Collector): void {
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new GeoError('json');
  }
  if (!isObj(json)) throw new GeoError('geojson');
  const feature = (f: unknown) => {
    if (isObj(f)) geoJsonGeometry(f['geometry'], isObj(f['properties']) ? f['properties'] : {}, out, 0);
  };
  if (json['type'] === 'FeatureCollection') arr(json['features']).forEach(feature);
  else if (json['type'] === 'Feature') feature(json);
  else if (GEOJSON_TYPES.includes(str(json['type']))) geoJsonGeometry(json, {}, out, 0);
  else throw new GeoError('geojson');
}

const CSV_COLUMNS = {
  lat: ['lat', 'latitude', 'latitudine', 'y'],
  lon: ['lon', 'lng', 'long', 'longitude', 'longitudine', 'x'],
  ele: ['ele', 'elevation', 'alt', 'altitude', 'quota', 'altitudine'],
  time: ['time', 'timestamp', 'datetime', 'data_ora'],
  name: ['name', 'nome', 'title', 'titolo'],
  desc: ['description', 'desc', 'descrizione'],
  type: ['type', 'tipo'],
  feature: ['feature', 'elemento', 'track', 'traccia'],
  segment: ['segment', 'segmento'],
};

async function readCsv(text: string, out: Collector, asTrack: boolean): Promise<void> {
  const { rows } = await parseCsv(text, 'auto');
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (key: keyof typeof CSV_COLUMNS) => header.findIndex((h) => CSV_COLUMNS[key].includes(h));
  const at = {
    lat: col('lat'), lon: col('lon'), ele: col('ele'), time: col('time'), name: col('name'),
    desc: col('desc'), type: col('type'), feature: col('feature'), segment: col('segment'),
  };
  if (at.lat < 0 || at.lon < 0) throw new GeoError('csvColumns');
  const groups = new Map<string, { kind: FeatureKind; name: string; desc: string; parts: Map<string, (GeoPoint | null)[]> }>();
  for (const row of rows.slice(1)) {
    const cell = (i: number) => (i < 0 ? '' : (row[i] ?? '').trim());
    const p = out.point(num(cell(at.lat)), num(cell(at.lon)), num(cell(at.ele)), cell(at.time));
    const type = cell(at.type).toLowerCase();
    let kind: FeatureKind = asTrack ? 'track' : 'point';
    if (type === 'track' || type === 'route' || type === 'polygon' || type === 'point') kind = type;
    if (kind === 'point') {
      out.add('point', cell(at.name), cell(at.desc), [[p]]);
      continue;
    }
    // con la colonna del numero d'elemento due tracce omonime restano separate
    const key = JSON.stringify([kind, cell(at.feature), cell(at.feature) ? '' : cell(at.type) ? cell(at.name) : '']);
    let g = groups.get(key);
    // nel CSV di punti senza tipo il nome è del singolo punto, non della traccia
    if (!g) groups.set(key, (g = { kind, name: type ? cell(at.name) : '', desc: type ? cell(at.desc) : '', parts: new Map() }));
    const seg = cell(at.segment);
    let part = g.parts.get(seg);
    if (!part) g.parts.set(seg, (part = []));
    part.push(p);
  }
  for (const g of groups.values()) out.add(g.kind, g.name, g.desc, [...g.parts.values()]);
}

/** Legge un testo nel formato dato. `asTrack`: un CSV senza colonna «type» diventa una traccia invece di punti sparsi. */
export async function parseGeo(text: string, format: GeoFormat, asTrack = false): Promise<GeoData> {
  if (text.trim() === '') throw new GeoError('empty');
  if (text.length > MAX_GEO_CHARS) throw new GeoError('tooBig');
  const out = new Collector();
  if (format === 'gpx') readGpx(text, out);
  else if (format === 'kml') readKml(text, out);
  else if (format === 'geojson') readGeoJson(text, out);
  else await readCsv(text, out, asTrack);
  if (out.features.length === 0) throw new GeoError('noData');
  return { features: out.features, skipped: out.skipped };
}

// ---- scrittura ------------------------------------------------------------------------------------------------------

const round = (n: number, decimals: number) => Number(n.toFixed(decimals));
const coord = (n: number) => String(round(n, 8));
const height = (n: number) => String(round(n, 3));

/** Testo XML: scarta i caratteri vietati in XML 1.0 e protegge quelli riservati. */
function xml(s: string): string {
  return s
    .replace(/[^\t\n\r -\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const tag = (name: string, value: string | undefined) => (value ? `<${name}>${xml(value)}</${name}>` : '');

function gpxPoint(el: string, p: GeoPoint, extra = ''): string {
  const inner = (p.ele === undefined ? '' : `<ele>${height(p.ele)}</ele>`) + tag('time', p.time) + extra;
  return `<${el} lat="${coord(p.lat)}" lon="${coord(p.lon)}"${inner ? `>${inner}</${el}>` : '/>'}`;
}

export function toGpx(features: readonly Feature[]): string {
  const meta = (f: Feature) => tag('name', f.name) + tag('desc', f.desc);
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<gpx version="1.1" creator="rrstudio Tools" xmlns="http://www.topografix.com/GPX/1/1">'];
  // lo schema GPX vuole prima i waypoint, poi le rotte, poi le tracce
  for (const f of features) if (f.kind === 'point') lines.push('  ' + gpxPoint('wpt', f.parts[0][0], meta(f)));
  for (const f of features) {
    if (f.kind !== 'route') continue;
    // uno alla volta: con centinaia di migliaia di argomenti «push(...)» esaurisce lo stack
    lines.push('  <rte>' + meta(f));
    for (const p of f.parts.flat()) lines.push('    ' + gpxPoint('rtept', p));
    lines.push('  </rte>');
  }
  for (const f of features) {
    if (f.kind !== 'track' && f.kind !== 'polygon') continue;
    lines.push('  <trk>' + meta(f));
    for (const part of f.parts) {
      lines.push('    <trkseg>');
      for (const p of part) lines.push('      ' + gpxPoint('trkpt', p));
      lines.push('    </trkseg>');
    }
    lines.push('  </trk>');
  }
  lines.push('</gpx>', '');
  return lines.join('\n');
}

const kmlTuple = (p: GeoPoint) => `${coord(p.lon)},${coord(p.lat)}${p.ele === undefined ? '' : ',' + height(p.ele)}`;
const kmlList = (part: readonly GeoPoint[]) => `<coordinates>${part.map(kmlTuple).join(' ')}</coordinates>`;

/** Anello chiuso (primo punto = ultimo), come richiesto da KML e GeoJSON. */
function closed(ring: GeoPoint[]): GeoPoint[] {
  const a = ring[0];
  const b = ring[ring.length - 1];
  return a.lat === b.lat && a.lon === b.lon ? ring : [...ring, a];
}

function kmlShape(f: Feature): string {
  if (f.kind === 'point') return `<Point>${kmlList(f.parts[0])}</Point>`;
  if (f.kind === 'polygon') {
    const ring = (r: GeoPoint[], side: string) => `<${side}><LinearRing>${kmlList(closed(r))}</LinearRing></${side}>`;
    return `<Polygon>${f.parts.map((r, i) => ring(r, i === 0 ? 'outerBoundaryIs' : 'innerBoundaryIs')).join('')}</Polygon>`;
  }
  const lines = f.parts.map((part) => `<LineString><tessellate>1</tessellate>${kmlList(part)}</LineString>`);
  return lines.length === 1 ? lines[0] : `<MultiGeometry>${lines.join('')}</MultiGeometry>`;
}

export function toKml(features: readonly Feature[]): string {
  const marks = features.map((f) => {
    const time = f.kind === 'point' ? f.parts[0][0].time : undefined;
    const stamp = time ? `<TimeStamp><when>${xml(time)}</when></TimeStamp>` : '';
    return `    <Placemark>${tag('name', f.name)}${tag('description', f.desc)}${stamp}${kmlShape(f)}</Placemark>`;
  });
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<kml xmlns="http://www.opengis.net/kml/2.2">', '  <Document>', ...marks, '  </Document>', '</kml>', ''].join('\n');
}

const position = (p: GeoPoint) => (p.ele === undefined ? [round(p.lon, 8), round(p.lat, 8)] : [round(p.lon, 8), round(p.lat, 8), round(p.ele, 3)]);

/** Area con segno (formula di Gauss): positiva se l'anello è in senso antiorario. */
function signedArea(ring: readonly GeoPoint[]): number {
  let sum = 0;
  for (let i = 1; i < ring.length; i++) sum += ring[i - 1].lon * ring[i].lat - ring[i].lon * ring[i - 1].lat;
  return sum / 2;
}

/** RFC 7946: anello esterno antiorario, buchi orari. */
function geoJsonRing(ring: GeoPoint[], outer: boolean): number[][] {
  const r = closed(ring);
  return (signedArea(r) >= 0 === outer ? r : [...r].reverse()).map(position);
}

export function toGeoJson(features: readonly Feature[]): string {
  const out = features.map((f) => {
    const properties: Json = {};
    if (f.name) properties['name'] = f.name;
    if (f.desc) properties['desc'] = f.desc;
    let geometry: Json;
    if (f.kind === 'point') {
      const p = f.parts[0][0];
      if (p.time) properties['time'] = p.time;
      geometry = { type: 'Point', coordinates: position(p) };
    } else if (f.kind === 'polygon') {
      geometry = { type: 'Polygon', coordinates: f.parts.map((r, i) => geoJsonRing(r, i === 0)) };
    } else {
      const single = f.parts.length === 1;
      const coords = f.parts.map((part) => part.map(position));
      geometry = { type: single ? 'LineString' : 'MultiLineString', coordinates: single ? coords[0] : coords };
      if (f.kind === 'route') properties['gpxType'] = 'rte';
      if (f.parts.some((part) => part.some((p) => p.time))) {
        const times = f.parts.map((part) => part.map((p) => p.time ?? null));
        properties['coordTimes'] = single ? times[0] : times;
      }
    }
    return { type: 'Feature', properties, geometry };
  });
  return JSON.stringify({ type: 'FeatureCollection', features: out }, null, 2) + '\n';
}

export async function toCsv(features: readonly Feature[]): Promise<string> {
  const rows: string[][] = [['type', 'feature', 'segment', 'name', 'lat', 'lon', 'ele', 'time', 'description']];
  features.forEach((f, i) => {
    f.parts.forEach((part, s) => {
      for (const p of part) {
        rows.push([
          f.kind, String(i + 1), String(s + 1), neutralizeFormula(f.name), coord(p.lat), coord(p.lon),
          p.ele === undefined ? '' : height(p.ele), neutralizeFormula(p.time ?? ''), neutralizeFormula(f.desc),
        ]);
      }
    });
  });
  return (await unparseCsv(rows, ',', false)) + '\r\n';
}

export async function writeGeo(features: readonly Feature[], format: GeoFormat): Promise<string> {
  if (format === 'gpx') return toGpx(features);
  if (format === 'kml') return toKml(features);
  if (format === 'geojson') return toGeoJson(features);
  return toCsv(features);
}

export type LossNote = 'timesKml' | 'polygonGpx';

/** Che cosa si perde nel passaggio al formato di arrivo. */
export function lossNotes(features: readonly Feature[], to: GeoFormat): LossNote[] {
  const notes: LossNote[] = [];
  if (to === 'kml' && features.some((f) => f.kind !== 'point' && f.parts.some((part) => part.some((p) => p.time)))) notes.push('timesKml');
  if (to === 'gpx' && features.some((f) => f.kind === 'polygon')) notes.push('polygonGpx');
  return notes;
}

export interface GeoSummary {
  points: number;
  tracks: number;
  routes: number;
  polygons: number;
  /** Totale delle coordinate, di tutti gli elementi. */
  vertices: number;
}

export function summarize(features: readonly Feature[]): GeoSummary {
  const s: GeoSummary = { points: 0, tracks: 0, routes: 0, polygons: 0, vertices: 0 };
  for (const f of features) {
    s[`${f.kind}s`]++;
    for (const part of f.parts) s.vertices += part.length;
  }
  return s;
}
