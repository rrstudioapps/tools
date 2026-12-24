// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { encodeIco, validHexColor } from '../favicon-generator/favicon';

export const PLATFORMS = ['ios', 'android', 'pwa', 'windows'] as const;
export type Platform = (typeof PLATFORMS)[number];
export const FITS = ['contain', 'cover'] as const;
export type Fit = (typeof FITS)[number];

export interface IconSettings {
  name: string;
  background: string;
  transparent: boolean;
  /** Margine in % per lato. */
  margin: number;
  fit: Fit;
}

export const DEFAULT_SETTINGS: IconSettings = { name: 'My app', background: '#ffffff', transparent: false, margin: 8, fit: 'contain' };
export const MAX_MARGIN = 40;
export const MAX_NAME = 60;
/** Sotto questo lato l'icona da 1024 px risulta ingrandita. */
export const RECOMMENDED_SIDE = 1024;

/**
 * Come si compone un file: `plain` quadrato intero, `legacy` angoli arrotondati, `round` cerchio,
 * `foreground` livello superiore dell'icona adattiva Android, `maskable` PWA ritagliabile.
 */
export type IconKind = 'plain' | 'legacy' | 'round' | 'foreground' | 'maskable';

export interface IconSpec {
  path: string;
  width: number;
  height: number;
  kind: IconKind;
  /** Sfondo pieno obbligatorio; il file esce senza canale alfa. */
  opaque?: boolean;
}

/** Icone richieste da Xcode: [dispositivo, lato in punti, scala]. */
const IOS_SLOTS: readonly [string, number, number][] = [
  ['iphone', 20, 2], ['iphone', 20, 3], ['iphone', 29, 2], ['iphone', 29, 3], ['iphone', 40, 2], ['iphone', 40, 3], ['iphone', 60, 2], ['iphone', 60, 3],
  ['ipad', 20, 1], ['ipad', 20, 2], ['ipad', 29, 1], ['ipad', 29, 2], ['ipad', 40, 1], ['ipad', 40, 2], ['ipad', 76, 1], ['ipad', 76, 2], ['ipad', 83.5, 2],
  ['ios-marketing', 1024, 1],
];
const IOS_DIR = 'ios/AppIcon.appiconset';

/** Densità Android: nome e moltiplicatore rispetto a mdpi. */
const DENSITIES: readonly [string, number][] = [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]];
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256] as const;
const ICO_PREFIX = 'windows/ico/';

const square = (path: string, size: number, kind: IconKind, opaque = false): IconSpec => ({ path, width: size, height: size, kind, ...(opaque ? { opaque } : {}) });

export function iconSpecs(platform: Platform): IconSpec[] {
  switch (platform) {
    case 'ios': {
      const sizes = [...new Set(IOS_SLOTS.map(([, pt, scale]) => pt * scale))].sort((a, b) => a - b);
      return sizes.map((px) => square(`${IOS_DIR}/icon-${px}.png`, px, 'plain', true));
    }
    case 'android':
      return [
        ...DENSITIES.flatMap(([d, k]) => [
          square(`android/res/mipmap-${d}/ic_launcher.png`, 48 * k, 'legacy'),
          square(`android/res/mipmap-${d}/ic_launcher_round.png`, 48 * k, 'round'),
          square(`android/res/mipmap-${d}/ic_launcher_foreground.png`, 108 * k, 'foreground'),
        ]),
        square('android/play-store-512.png', 512, 'plain', true),
      ];
    case 'pwa':
      return [
        square('pwa/icon-192.png', 192, 'plain'),
        square('pwa/icon-512.png', 512, 'plain'),
        square('pwa/icon-maskable-192.png', 192, 'maskable', true),
        square('pwa/icon-maskable-512.png', 512, 'maskable', true),
        square('pwa/apple-touch-icon.png', 180, 'plain', true),
      ];
    case 'windows':
      return [
        square('windows/Square44x44Logo.png', 44, 'plain'),
        square('windows/StoreLogo.png', 50, 'plain'),
        square('windows/Square71x71Logo.png', 71, 'plain'),
        square('windows/Square150x150Logo.png', 150, 'plain'),
        { path: 'windows/Wide310x150Logo.png', width: 310, height: 150, kind: 'plain' },
        square('windows/Square310x310Logo.png', 310, 'plain'),
        // immagini intermedie: finiscono dentro app.ico
        ...ICO_SIZES.map((s) => square(`${ICO_PREFIX}${s}.png`, s, 'plain')),
      ];
  }
}

export interface Placement {
  /** Colore di sfondo, o null per lasciarlo trasparente. */
  background: string | null;
  clip: 'none' | 'rounded' | 'circle';
  /** Porzione dell'immagine usata. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Dove va disegnata. */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/** Parte della tela occupata dal contenuto: l'adattiva garantisce 66 dp su 108, la maskable un cerchio dell'80%. */
const SAFE: Record<IconKind, number> = { plain: 1, legacy: 1, round: 1, foreground: 66 / 108, maskable: 0.8 };

export function place(spec: Pick<IconSpec, 'width' | 'height' | 'kind' | 'opaque'>, srcW: number, srcH: number, s: IconSettings): Placement {
  const margin = Math.min(MAX_MARGIN, Math.max(0, Number.isFinite(s.margin) ? s.margin : 0)) / 100;
  const color = validHexColor(s.background) ? s.background : DEFAULT_SETTINGS.background;
  const background = spec.kind === 'foreground' ? null : spec.opaque || !s.transparent ? color : null;
  const clip = spec.kind === 'legacy' ? 'rounded' : spec.kind === 'round' ? 'circle' : 'none';
  // una foto che riempie l'adattiva o la maskable arriva fino al bordo: a ritagliarla ci pensa il sistema
  const bleed = s.fit === 'cover' && (spec.kind === 'foreground' || spec.kind === 'maskable');
  const k = bleed ? 1 : SAFE[spec.kind] * (1 - 2 * margin);
  const boxW = spec.width * k;
  const boxH = spec.height * k;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  let dw = boxW;
  let dh = boxH;
  if (s.fit === 'cover') {
    const scale = Math.max(boxW / srcW, boxH / srcH);
    sw = boxW / scale;
    sh = boxH / scale;
    sx = (srcW - sw) / 2;
    sy = (srcH - sh) / 2;
  } else {
    const scale = Math.min(boxW / srcW, boxH / srcH);
    dw = srcW * scale;
    dh = srcH * scale;
  }
  return { background, clip, sx, sy, sw, sh, dx: (spec.width - dw) / 2, dy: (spec.height - dh) / 2, dw, dh };
}

export function contentsJson(): string {
  const images = IOS_SLOTS.map(([idiom, pt, scale]) => ({ size: `${pt}x${pt}`, idiom, filename: `icon-${pt * scale}.png`, scale: `${scale}x` }));
  return JSON.stringify({ images, info: { version: 1, author: 'xcode' } }, null, 2) + '\n';
}

export function manifestJson(s: IconSettings): string {
  const name = s.name.trim() || DEFAULT_SETTINGS.name;
  const color = validHexColor(s.background) ? s.background : DEFAULT_SETTINGS.background;
  const icon = (size: number, maskable: boolean) => ({
    src: `icon-${maskable ? 'maskable-' : ''}${size}.png`,
    sizes: `${size}x${size}`,
    type: 'image/png',
    purpose: maskable ? 'maskable' : 'any',
  });
  const manifest = {
    name,
    short_name: name.slice(0, 12).trim(),
    icons: [icon(192, false), icon(512, false), icon(192, true), icon(512, true)],
    theme_color: color,
    background_color: color,
    display: 'standalone',
  };
  return JSON.stringify(manifest, null, 2) + '\n';
}

/** File di testo che accompagnano le immagini. */
export function textFiles(platform: Platform, s: IconSettings): Record<string, string> {
  if (platform === 'ios') return { [`${IOS_DIR}/Contents.json`]: contentsJson() };
  if (platform === 'pwa') return { 'pwa/manifest.webmanifest': manifestJson(s) };
  if (platform !== 'android') return {};
  const color = validHexColor(s.background) ? s.background : DEFAULT_SETTINGS.background;
  const header = '<?xml version="1.0" encoding="utf-8"?>\n';
  const adaptive =
    header +
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n' +
    '    <background android:drawable="@color/ic_launcher_background" />\n' +
    '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n' +
    '</adaptive-icon>\n';
  return {
    'android/res/mipmap-anydpi-v26/ic_launcher.xml': adaptive,
    'android/res/mipmap-anydpi-v26/ic_launcher_round.xml': adaptive,
    'android/res/values/ic_launcher_background.xml': `${header}<resources>\n    <color name="ic_launcher_background">${color.toUpperCase()}</color>\n</resources>\n`,
  };
}

/** Contenuto dello ZIP: le immagini intermedie di Windows diventano `windows/app.ico`. */
export function packageFiles(platforms: readonly Platform[], pngs: ReadonlyMap<string, Uint8Array>, s: IconSettings): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  const enc = new TextEncoder();
  const png = (path: string) => {
    const bytes = pngs.get(path);
    if (!bytes) throw new Error(`png mancante: ${path}`);
    return bytes;
  };
  for (const platform of platforms) {
    for (const spec of iconSpecs(platform)) if (!spec.path.startsWith(ICO_PREFIX)) files[spec.path] = png(spec.path);
    for (const [path, text] of Object.entries(textFiles(platform, s))) files[path] = enc.encode(text);
    if (platform === 'windows') files['windows/app.ico'] = encodeIco(ICO_SIZES.map((size) => ({ size, png: png(`${ICO_PREFIX}${size}.png`) })));
  }
  return files;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * PNG RGB, o RGBA con `alpha`: Apple rifiuta le icone con il canale alfa, e il canvas lo scrive sempre.
 * Evita anche `canvas.toBlob`, che lavora solo nei momenti liberi della pagina e con decine di icone può metterci molti secondi.
 * Ogni riga usa il filtro «Sub»; `zlib` comprime in formato zlib (RFC 1950).
 */
export function encodePng(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, zlib: (data: Uint8Array) => Uint8Array, alpha = false): Uint8Array {
  const channels = alpha ? 4 : 3;
  const stride = width * channels + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 1;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      for (let c = 0; c < channels; c++) raw[y * stride + 1 + x * channels + c] = rgba[i + c] - (x ? rgba[i - 4 + c] : 0);
    }
  }
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8; // bit per canale
  header[9] = alpha ? 6 : 2; // colore vero, con o senza alfa
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib(raw)), chunk('IEND', new Uint8Array(0))];
  const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    png.set(p, offset);
    offset += p.length;
  }
  return png;
}
