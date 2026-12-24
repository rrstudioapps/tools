// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Coordinate singole: gradi decimali, gradi-minuti-secondi, gradi-minuti e UTM (ellissoide WGS 84).

export interface LatLon {
  lat: number;
  lon: number;
}

export interface Utm {
  zone: number;
  /** Fascia di latitudine (C…X). */
  band: string;
  north: boolean;
  easting: number;
  northing: number;
}

const BANDS = 'CDEFGHJKLMNPQRSTUVWX';
const RAD = Math.PI / 180;
const K0 = 0.9996;

// Serie di Krüger al quarto ordine nel terzo schiacciamento n (precisione ben sotto il millimetro nel fuso).
const F = 1 / 298.257223563;
const N = F / (2 - F);
const A = (6378137 / (1 + N)) * (1 + N ** 2 / 4 + N ** 4 / 64);
const ALPHA = [
  N / 2 - (2 * N ** 2) / 3 + (5 * N ** 3) / 16 + (41 * N ** 4) / 180,
  (13 * N ** 2) / 48 - (3 * N ** 3) / 5 + (557 * N ** 4) / 1440,
  (61 * N ** 3) / 240 - (103 * N ** 4) / 140,
  (49561 * N ** 4) / 161280,
];
const BETA = [
  N / 2 - (2 * N ** 2) / 3 + (37 * N ** 3) / 96 - N ** 4 / 360,
  N ** 2 / 48 + N ** 3 / 15 - (437 * N ** 4) / 1440,
  (17 * N ** 3) / 480 - (37 * N ** 4) / 840,
  (4397 * N ** 4) / 161280,
];
const DELTA = [
  2 * N - (2 * N ** 2) / 3 - 2 * N ** 3 + (116 * N ** 4) / 45,
  (7 * N ** 2) / 3 - (8 * N ** 3) / 5 - (227 * N ** 4) / 45,
  (56 * N ** 3) / 15 - (136 * N ** 4) / 35,
  (4279 * N ** 4) / 630,
];

/** Fuso UTM, con le eccezioni di Norvegia e Svalbard. */
export function utmZone(lat: number, lon: number): number {
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) return 32;
  if (lat >= 72 && lat <= 84 && lon >= 0 && lon < 42) return lon < 9 ? 31 : lon < 21 ? 33 : lon < 33 ? 35 : 37;
  return Math.min(60, Math.floor((lon + 180) / 6) + 1);
}

/** null fuori dalle latitudini coperte da UTM (80° S – 84° N). */
export function toUtm({ lat, lon }: LatLon): Utm | null {
  if (lat < -80 || lat > 84) return null;
  const zone = utmZone(lat, lon);
  const dLon = (lon - (zone * 6 - 183)) * RAD;
  const c = (2 * Math.sqrt(N)) / (1 + N);
  const sin = Math.sin(lat * RAD);
  const t = Math.sinh(Math.atanh(sin) - c * Math.atanh(c * sin));
  const xi = Math.atan2(t, Math.cos(dLon));
  const eta = Math.atanh(Math.sin(dLon) / Math.sqrt(1 + t * t));
  let x = eta;
  let y = xi;
  ALPHA.forEach((a, i) => {
    const k = 2 * (i + 1);
    y += a * Math.sin(k * xi) * Math.cosh(k * eta);
    x += a * Math.cos(k * xi) * Math.sinh(k * eta);
  });
  const north = lat >= 0;
  const band = BANDS[Math.min(BANDS.length - 1, Math.floor((lat + 80) / 8))];
  return { zone, band, north, easting: 500000 + K0 * A * x, northing: K0 * A * y + (north ? 0 : 10000000) };
}

export function fromUtm(u: { zone: number; north: boolean; easting: number; northing: number }): LatLon {
  const xi = (u.northing - (u.north ? 0 : 10000000)) / (K0 * A);
  const eta = (u.easting - 500000) / (K0 * A);
  let xi1 = xi;
  let eta1 = eta;
  BETA.forEach((b, i) => {
    const k = 2 * (i + 1);
    xi1 -= b * Math.sin(k * xi) * Math.cosh(k * eta);
    eta1 -= b * Math.cos(k * xi) * Math.sinh(k * eta);
  });
  const chi = Math.asin(Math.sin(xi1) / Math.cosh(eta1));
  let phi = chi;
  DELTA.forEach((d, i) => (phi += d * Math.sin(2 * (i + 1) * chi)));
  const lon = u.zone * 6 - 183 + Math.atan2(Math.sinh(eta1), Math.cos(xi1)) / RAD;
  return { lat: phi / RAD, lon: ((lon + 540) % 360) - 180 };
}

export interface ParsedCoord extends LatLon {
  /** «33S» letta come emisfero sud perché il nord non cade nella fascia S. */
  assumedSouth?: boolean;
}

const inRange = (p: LatLon) => Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;

/** UTM «32T 514000 5034000»; anche con «E»/«N» dopo i metri. */
function parseUtmText(s: string): ParsedCoord | null {
  const m = s.match(/^(\d{1,2})\s*([C-HJ-NP-X])\s+(\d+(?:[.,]\d+)?)\s*(?:m\s*)?E?[\s,;]+(\d+(?:[.,]\d+)?)\s*(?:m\s*)?N?$/i);
  if (!m) return null;
  const zone = Number(m[1]);
  const band = m[2].toUpperCase();
  const easting = Number(m[3].replace(',', '.'));
  const northing = Number(m[4].replace(',', '.'));
  if (zone < 1 || zone > 60 || easting < 100000 || easting > 900000 || northing > 10000000) return null;
  let north = band >= 'N';
  // «S» è la fascia 32°–40° N, ma molti la usano per «sud»: fuori da quei metri è il sud
  const assumedSouth = band === 'S' && (northing < 3500000 || northing > 4500000);
  if (assumedSouth) north = false;
  const p = fromUtm({ zone, north, easting, northing });
  return inRange(p) ? { ...p, ...(assumedSouth ? { assumedSouth } : {}) } : null;
}

interface Half {
  value: number;
  hemi: string;
}

/** Un angolo: 1-3 numeri (gradi, primi, secondi), segno e lettera dell'emisfero facoltativi. */
function parseAngle(s: string): Half | null {
  const letters = s.match(/[NSEWO]/g) ?? [];
  if (letters.length > 1) return null;
  const rest = s.replace(/[NSEWO]/g, ' ').trim();
  if (!/^[+-]?[\d\s.,°'":]+$/.test(rest)) return null;
  const parts = rest.replace(/^[+-]/, '').split(/[\s°'":]+/).filter(Boolean);
  if (parts.length < 1 || parts.length > 3) return null;
  const nums = parts.map((p) => (/^\d+([.,]\d+)?$/.test(p) ? Number(p.replace(',', '.')) : NaN));
  if (nums.some(Number.isNaN)) return null;
  // solo l'ultima componente può avere decimali; primi e secondi stanno sotto 60
  if (nums.slice(0, -1).some((n) => !Number.isInteger(n)) || nums.slice(1).some((n) => n >= 60)) return null;
  const hemi = letters[0] ?? '';
  const sign = rest.startsWith('-') ? -1 : 1;
  if (hemi && rest.startsWith('-')) return null;
  const abs = nums[0] + (nums[1] ?? 0) / 60 + (nums[2] ?? 0) / 3600;
  return { value: abs * (hemi === 'S' || hemi === 'W' || hemi === 'O' ? -1 : sign), hemi };
}

/** Divide il testo nelle due metà (latitudine e longitudine). */
function splitPair(s: string): [string, string] | null {
  const two = (a: string[]): [string, string] | null => (a.length === 2 && a[0].trim() && a[1].trim() ? [a[0], a[1]] : null);
  if (s.includes(';')) return two(s.split(';'));
  const letters = [...s.matchAll(/[NSEWO]/g)].map((m) => m.index);
  if (letters.length === 2) {
    // lettere davanti (N 45 … E 9 …) o dietro (45 … N 9 … E)
    const cut = letters[0] === 0 ? letters[1] : letters[0] + 1;
    return two([s.slice(0, cut).replace(/[,\s]+$/, ''), s.slice(cut).replace(/^[,\s]+/, '')]);
  }
  if (/,\s/.test(s)) return two(s.split(/,\s+/));
  const tokens = s.split(/\s+/);
  if (tokens.length === 2) return two(tokens);
  if (s.split(',').length === 2) return two(s.split(','));
  // gradi, primi (e secondi) senza separatori: metà per parte
  return tokens.length % 2 === 0 ? two([tokens.slice(0, tokens.length / 2).join(' '), tokens.slice(tokens.length / 2).join(' ')]) : null;
}

/** Riconosce decimali, GMS, gradi-minuti, UTM e URI «geo:». null se il testo non è una coordinata valida. */
export function parseCoordinate(input: string): ParsedCoord | null {
  if (input.length > 200) return null;
  let s = input
    .trim()
    .replace(/^geo:([^;?]*).*$/i, (_, c: string) => c.split(',').slice(0, 2).join(', '))
    .replace(/[′’‘´]/g, "'")
    .replace(/[″“”]/g, '"')
    .replace(/''/g, '"')
    .replace(/º/g, '°')
    .replace(/−/g, '-');
  if (s === '') return null;
  const utm = parseUtmText(s);
  if (utm) return utm;
  s = s.toUpperCase();
  const pair = splitPair(s);
  if (!pair) return null;
  let a = parseAngle(pair[0]);
  let b = parseAngle(pair[1]);
  if (!a || !b) return null;
  if (!a.hemi !== !b.hemi) return null;
  if (a.hemi) {
    if ('EWO'.includes(a.hemi)) [a, b] = [b, a];
    if (!'NS'.includes(a.hemi) || !'EWO'.includes(b.hemi)) return null;
  }
  const p = { lat: a.value, lon: b.value };
  return inRange(p) ? p : null;
}

/** Scompone in gradi, primi (e secondi) arrotondando una volta sola, così non compaiono «60″». */
function sexagesimal(value: number, withSeconds: boolean, decimals: number): string {
  const unit = 10 ** decimals;
  const per = withSeconds ? 3600 : 60;
  const total = Math.round(Math.abs(value) * per * unit);
  const deg = Math.floor(total / (per * unit));
  const rest = total - deg * per * unit;
  if (!withSeconds) return `${deg}° ${(rest / unit).toFixed(decimals)}'`;
  const min = Math.floor(rest / (60 * unit));
  return `${deg}° ${min}' ${((rest - min * 60 * unit) / unit).toFixed(decimals)}"`;
}

const hemis = (p: LatLon): [string, string] => [p.lat < 0 ? 'S' : 'N', p.lon < 0 ? 'W' : 'E'];

/** Punto come separatore decimale in ogni lingua: è la forma che mappe e programmi accettano. */
export function formatDecimal(p: LatLon): string {
  return `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`;
}

export function formatDms(p: LatLon): string {
  const [h1, h2] = hemis(p);
  return `${sexagesimal(p.lat, true, 2)} ${h1}, ${sexagesimal(p.lon, true, 2)} ${h2}`;
}

export function formatDdm(p: LatLon): string {
  const [h1, h2] = hemis(p);
  return `${sexagesimal(p.lat, false, 4)} ${h1}, ${sexagesimal(p.lon, false, 4)} ${h2}`;
}

export function formatUtm(p: LatLon): string | null {
  const u = toUtm(p);
  return u ? `${u.zone}${u.band} ${Math.round(u.easting)} ${Math.round(u.northing)}` : null;
}
