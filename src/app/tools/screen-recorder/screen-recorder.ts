// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools

/** Durate massime scelte dall'utente (minuti). */
export const LIMITS = [1, 5, 15, 30, 60] as const;

/** Orologio con pausa: tempo accumulato e istante dell'ultimo avvio (null = fermo). */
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
  const ss = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export interface MimeChoice {
  mime: string;
  ext: string;
}

/** Formati video in ordine di preferenza (WebM dove c'è, MP4 per Safari). */
export const VIDEO_MIMES: readonly string[] = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
];

/** Estensione del file per un tipo MIME (anche con parametri `codecs`). */
export function extForMime(mime: string): string {
  const base = mime.split(';')[0].trim().toLowerCase();
  if (base.endsWith('/webm')) return 'webm';
  if (base.endsWith('/mp4')) return 'mp4';
  if (base.endsWith('/ogg')) return 'ogv';
  return 'bin';
}

/** Primo formato che il browser dichiara di saper registrare; null se nessuno. */
export function pickMime(isSupported: (mime: string) => boolean, candidates: readonly string[] = VIDEO_MIMES): MimeChoice | null {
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

export type SupportState = 'ok' | 'nodisplay' | 'norecorder';

/** Cosa manca al browser per registrare lo schermo (sui telefoni di solito `getDisplayMedia` non c'è). */
export function supportState(hasGetDisplayMedia: boolean, hasMediaRecorder: boolean): SupportState {
  if (!hasGetDisplayMedia) return 'nodisplay';
  return hasMediaRecorder ? 'ok' : 'norecorder';
}

export type CaptureErrorKind = 'denied' | 'busy' | 'nodevice' | 'other';

/** Traduce il nome dell'errore di `getDisplayMedia`/`getUserMedia` in una categoria con messaggio dedicato. */
export function captureErrorKind(name: string): CaptureErrorKind {
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'denied';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'busy';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'nodevice';
    default:
      return 'other';
  }
}

/** Cosa dire all'utente sull'audio dopo la scelta della sorgente: avvisi per ciò che è stato chiesto e non è arrivato. */
export function audioWarnings(wantSystem: boolean, systemTracks: number, wantMic: boolean, micOk: boolean): ('noSystemAudio' | 'noMic')[] {
  const out: ('noSystemAudio' | 'noMic')[] = [];
  if (wantSystem && systemTracks === 0) out.push('noSystemAudio');
  if (wantMic && !micOk) out.push('noMic');
  return out;
}
