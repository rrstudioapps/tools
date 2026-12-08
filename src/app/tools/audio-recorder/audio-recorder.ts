// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools

/** Durate massime scelte dall'utente (minuti). */
export const LIMITS = [1, 5, 15, 30, 60] as const;
/** Oltre questa durata (secondi) la conversione in WAV è disattivata: servirebbe troppa memoria. */
export const MAX_WAV_SECONDS = 15 * 60;

/** Orologio con pausa: tiene il tempo accumulato e l'istante dell'ultimo avvio (null = fermo). */
export interface Clock {
  accum: number;
  startedAt: number | null;
}

export const newClock = (): Clock => ({ accum: 0, startedAt: null });
export const startClock = (c: Clock, now: number): Clock => (c.startedAt === null ? { ...c, startedAt: now } : c);
export const pauseClock = (c: Clock, now: number): Clock =>
  c.startedAt === null ? c : { accum: c.accum + Math.max(0, now - c.startedAt), startedAt: null };
export const elapsedMs = (c: Clock, now: number): number => c.accum + (c.startedAt === null ? 0 : Math.max(0, now - c.startedAt));

/** Durata come m:ss (o h:mm:ss da un'ora in su); valori negativi o non numerici valgono 0. */
export function formatDuration(ms: number): string {
  const total = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export interface MimeChoice {
  mime: string;
  ext: string;
}

/** Formati audio in ordine di preferenza. */
export const AUDIO_MIMES: readonly string[] = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg'];

/** Estensione del file per un tipo MIME (anche con parametri `codecs`). */
export function extForMime(mime: string): string {
  const base = mime.split(';')[0].trim().toLowerCase();
  if (base.endsWith('/webm')) return 'webm';
  if (base.endsWith('/ogg')) return 'ogg';
  if (base.endsWith('/mp4') || base.endsWith('/m4a')) return 'm4a';
  if (base.endsWith('/mpeg')) return 'mp3';
  if (base.endsWith('/wav') || base.endsWith('/x-wav')) return 'wav';
  return 'bin';
}

/** Primo formato che il browser dichiara di saper registrare; null se nessuno (si lascia scegliere al browser). */
export function pickMime(isSupported: (mime: string) => boolean, candidates: readonly string[] = AUDIO_MIMES): MimeChoice | null {
  for (const mime of candidates) {
    let ok = false;
    try {
      ok = isSupported(mime);
    } catch {
      ok = false;
    }
    if (ok) return { mime, ext: extForMime(mime) };
  }
  return null;
}

export type MediaErrorKind = 'denied' | 'nodevice' | 'busy' | 'other';

/** Traduce il nome dell'errore di `getUserMedia` in una categoria con messaggio dedicato. */
export function mediaErrorKind(name: string): MediaErrorKind {
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'nodevice';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'busy';
    default:
      return 'other';
  }
}

/** Livello 0..1 (valore di picco) da un buffer di forma d'onda a 8 bit (centro 128), come quello di `getByteTimeDomainData`. */
export function levelFromTimeDomain(data: ArrayLike<number>): number {
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const v = Math.abs(data[i] - 128) / 128;
    if (v > peak) peak = v;
  }
  return Math.min(1, peak);
}

/** Campione float → intero a 16 bit: oltre ±1 si taglia, NaN diventa silenzio. */
export function toInt16(x: number): number {
  if (!(x === x)) return 0;
  const c = x > 1 ? 1 : x < -1 ? -1 : x;
  return c < 0 ? Math.round(c * 32768) : Math.round(c * 32767);
}

/** Peso del WAV PCM 16 bit (intestazione di 44 byte + dati). */
export const wavSize = (samplesPerChannel: number, channels: number): number => 44 + samplesPerChannel * channels * 2;

/** Scrive un WAV PCM 16 bit little-endian da 1 o 2 canali di float (L R L R …). */
export function encodeWav(channels: Float32Array[], sampleRate: number): Uint8Array {
  const n = channels.length;
  if (n < 1 || n > 2) throw new Error('canali non supportati');
  if (!(sampleRate > 0)) throw new Error('frequenza non valida');
  const len = channels[0].length;
  const bytes = len * n * 2;
  const out = new Uint8Array(44 + bytes);
  const dv = new DataView(out.buffer);
  const tag = (off: number, s: string): void => {
    for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i));
  };
  tag(0, 'RIFF');
  dv.setUint32(4, 36 + bytes, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, n, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * n * 2, true);
  dv.setUint16(32, n * 2, true);
  dv.setUint16(34, 16, true);
  tag(36, 'data');
  dv.setUint32(40, bytes, true);
  let off = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < n; c++) {
      dv.setInt16(off, toInt16(channels[c][i] ?? 0), true);
      off += 2;
    }
  }
  return out;
}
