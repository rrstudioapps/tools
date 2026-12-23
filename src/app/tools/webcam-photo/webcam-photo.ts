// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Logica pura dello strumento «foto dalla webcam»: errori, vincoli, dimensioni, nomi di file. */

export type PhotoFormat = 'png' | 'jpg' | 'webp';
export const PHOTO_FORMATS: readonly PhotoFormat[] = ['png', 'jpg', 'webp'];
export const MIME: Record<PhotoFormat, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
export const TIMERS: readonly number[] = [0, 3, 5, 10];
/** Numero massimo di foto tenute nella galleria (sono in memoria). */
export const MAX_SHOTS = 24;
/** Lato massimo della foto salvata: oltre si riduce, per non consumare troppa memoria. */
export const MAX_SIDE = 4096;

export type CamError = 'denied' | 'notFound' | 'busy' | 'insecure' | 'unsupported' | 'ended' | 'other';

/** Riconosce il tipo di errore di `getUserMedia` dal nome (DOMException o simili). */
export function classifyError(err: unknown): CamError {
  const name = typeof err === 'object' && err !== null && 'name' in err ? String((err as { name: unknown }).name) : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'notFound';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'busy';
    default:
      return 'other';
  }
}

export interface MediaConstraints {
  video: { deviceId?: { exact: string }; width: { ideal: number }; height: { ideal: number } };
  audio: false;
}

/** Vincoli per `getUserMedia`: solo video, la risoluzione migliore possibile (fino a Full HD), fotocamera scelta se indicata. */
export function buildConstraints(deviceId: string): MediaConstraints {
  return {
    video: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false,
  };
}

interface StoppableStream {
  getTracks(): { stop(): void }[];
}

/**
 * Apre la fotocamera. Il permesso può arrivare tardi: se nel frattempo si è lasciata la pagina lo stream viene chiuso
 * (null); se si è scelta un'altra fotocamera si riapre con quella; se quella scelta non c'è più si passa alla predefinita.
 */
export async function openStream<S extends StoppableStream>(
  get: (c: MediaConstraints) => Promise<S>,
  wanted: () => string,
  forget: () => void,
  alive: () => boolean,
): Promise<S | null> {
  for (;;) {
    if (!alive()) return null;
    const id = wanted();
    try {
      const stream = await get(buildConstraints(id));
      if (alive() && wanted() === id) return stream;
      stream.getTracks().forEach((t) => t.stop());
    } catch (e) {
      if (!alive()) return null;
      if (wanted() !== id) continue;
      if (!id || classifyError(e) !== 'notFound') throw e;
      forget();
    }
  }
}

/** Avvisa quando il video si interrompe da solo (fotocamera scollegata, permesso revocato): `stop()` non genera l'evento. */
export function onStreamEnded(stream: { getVideoTracks(): EventTarget[] }, ended: () => void): void {
  for (const t of stream.getVideoTracks()) t.addEventListener('ended', ended, { once: true });
}

export interface Dim {
  w: number;
  h: number;
}

/** Dimensioni della foto: quelle del video, ridotte (stesse proporzioni) se un lato supera il massimo; null se il video non è pronto. */
export function fitSize(vw: number, vh: number, max = MAX_SIDE): Dim | null {
  if (!Number.isFinite(vw) || !Number.isFinite(vh) || vw < 1 || vh < 1) return null;
  const k = Math.min(1, max / Math.max(vw, vh));
  return { w: Math.max(1, Math.round(vw * k)), h: Math.max(1, Math.round(vh * k)) };
}

/** Nome mostrato per una fotocamera: l'etichetta del browser o «Fotocamera N» (senza permesso le etichette sono vuote). */
export function deviceName(label: string, index: number, fallback: string): string {
  const l = label.trim();
  return l || `${fallback} ${index + 1}`;
}

export function photoName(n: number, format: PhotoFormat): string {
  return `webcam-${String(n).padStart(3, '0')}.${format}`;
}

/** Qualità del canvas (0-1) dal valore in percentuale, limitato a 10-100. */
export function qualityValue(percent: number): number {
  if (!Number.isFinite(percent)) return 0.92;
  return Math.min(100, Math.max(10, Math.round(percent))) / 100;
}

/** Il conto alla rovescia scende di uno per volta; a 0 si scatta. */
export function nextCount(n: number): number {
  return Math.max(0, n - 1);
}

export interface NamedBytes {
  name: string;
  data: Uint8Array;
}

/** Albero per `zip` di fflate (livello 0: PNG, JPG e WebP sono già compressi); nomi uguali ricevono un numero. */
export function zipTree(files: readonly NamedBytes[]): Record<string, [Uint8Array, { level: 0 }]> {
  const tree: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const f of files) {
    let name = f.name;
    for (let i = 2; name in tree; i++) {
      const dot = f.name.lastIndexOf('.');
      name = dot > 0 ? `${f.name.slice(0, dot)}-${i}${f.name.slice(dot)}` : `${f.name}-${i}`;
    }
    tree[name] = [f.data, { level: 0 }];
  }
  return tree;
}
