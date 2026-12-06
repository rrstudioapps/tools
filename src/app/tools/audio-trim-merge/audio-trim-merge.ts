// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Limiti per non bloccare il browser (l'audio decodificato sta in memoria come numeri a 32 bit). */
export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 30 * 1024 * 1024;
/** Durata totale di tutti i file caricati. */
export const MAX_LOADED_SECONDS = 15 * 60;
/** Durata massima dell'audio prodotto. */
export const MAX_OUTPUT_SECONDS = 10 * 60;
/** Frequenza usata per decodificare i file non WAV (il browser ricampiona alla frequenza del suo contesto). */
export const DEFAULT_RATE = 44100;

/** Audio non compresso: un array di campioni (da -1 a 1) per canale. */
export interface Pcm {
  sampleRate: number;
  channels: Float32Array[];
}

/** Durata in secondi. */
export function durationOf(pcm: Pcm): number {
  return pcm.channels.length === 0 ? 0 : pcm.channels[0].length / pcm.sampleRate;
}

// --- tempi ------------------------------------------------------------------------------------------------------

/** Legge un tempo come "83.5", "83,5", "1:23", "1:23.5" o "1:02:03" in secondi; null se non valido o negativo. */
export function parseTime(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?(:\d{1,2}(\.\d+)?){0,2}$/.test(t)) return null;
  const parts = t.split(':').map(Number);
  if (parts.length > 1 && parts.slice(1).some((p) => p >= 60)) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

/** Tempo leggibile m:ss.cc (con le ore se servono). */
export function formatTime(sec: number): string {
  const total = Math.max(0, Math.round(sec * 100));
  const cs = total % 100;
  const s = Math.floor(total / 100) % 60;
  const m = Math.floor(total / 6000) % 60;
  const h = Math.floor(total / 360000);
  const ss = String(s).padStart(2, '0');
  const cc = String(cs).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}.${cc}` : `${m}:${ss}.${cc}`;
}

/**
 * Campioni di taglio [from, to) per l'intervallo in secondi. La fine oltre la durata viene portata alla durata;
 * null se l'intervallo è vuoto o parte dopo la fine.
 */
export function trimRange(sampleRate: number, length: number, startSec: number, endSec: number): { from: number; to: number } | null {
  if (!(startSec >= 0) || !(endSec > startSec)) return null;
  const from = Math.round(startSec * sampleRate);
  const to = Math.min(length, Math.round(endSec * sampleRate));
  return from < to ? { from, to } : null;
}

// --- elaborazione -----------------------------------------------------------------------------------------------

/** Copia dei campioni [from, to) di ogni canale. */
export function sliceChannels(channels: Float32Array[], from: number, to: number): Float32Array[] {
  return channels.map((c) => c.slice(from, to));
}

/** Ricampionamento con interpolazione lineare. */
export function resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || input.length === 0) return input.slice();
  const outLen = Math.max(1, Math.round((input.length * toRate) / fromRate));
  const out = new Float32Array(outLen);
  const step = fromRate / toRate;
  const last = input.length - 1;
  for (let i = 0; i < outLen; i++) {
    const pos = i * step;
    const i0 = Math.min(last, Math.floor(pos));
    const i1 = Math.min(last, i0 + 1);
    const frac = pos - i0;
    out[i] = input[i0] + (input[i1] - input[i0]) * frac;
  }
  return out;
}

/** Porta l'audio a 1 o 2 canali: da stereo a mono si fa la media, da mono a stereo si duplica; oltre due canali contano solo i primi due. */
export function convertChannels(channels: Float32Array[], target: 1 | 2): Float32Array[] {
  if (channels.length === 0) return [];
  const [l, r = l] = channels;
  if (target === 1) {
    if (channels.length === 1) return [l.slice()];
    const m = new Float32Array(l.length);
    for (let i = 0; i < m.length; i++) m[i] = (l[i] + r[i]) / 2;
    return [m];
  }
  return [l.slice(), r.slice()];
}

/**
 * Unisce i pezzi in ordine. La frequenza è quella del primo (gli altri vengono ricampionati con interpolazione lineare);
 * i canali sono quelli richiesti. Con zero pezzi restituisce audio vuoto.
 */
export function mergeClips(clips: Pcm[], targetChannels: 1 | 2): Pcm {
  if (clips.length === 0) return { sampleRate: DEFAULT_RATE, channels: Array.from({ length: targetChannels }, () => new Float32Array(0)) };
  const rate = clips[0].sampleRate;
  const parts = clips.map((c) => convertChannels(c.channels, targetChannels).map((ch) => resampleLinear(ch, c.sampleRate, rate)));
  const total = parts.reduce((n, p) => n + (p[0]?.length ?? 0), 0);
  const channels = Array.from({ length: targetChannels }, () => new Float32Array(total));
  let offset = 0;
  for (const p of parts) {
    for (let c = 0; c < targetChannels; c++) channels[c].set(p[c], offset);
    offset += p[0]?.length ?? 0;
  }
  return { sampleRate: rate, channels };
}

/** Dissolvenza lineare in entrata e in uscita (in secondi), applicata sul posto. Se le due si sovrappongono, la durata si divide. */
export function applyFade(pcm: Pcm, fadeInSec: number, fadeOutSec: number): void {
  const len = pcm.channels[0]?.length ?? 0;
  let nIn = Math.max(0, Math.round(fadeInSec * pcm.sampleRate));
  let nOut = Math.max(0, Math.round(fadeOutSec * pcm.sampleRate));
  if (nIn + nOut > len) {
    const k = len / (nIn + nOut);
    nIn = Math.floor(nIn * k);
    nOut = Math.floor(nOut * k);
  }
  for (const ch of pcm.channels) {
    for (let i = 0; i < nIn; i++) ch[i] *= i / nIn;
    for (let i = 0; i < nOut; i++) ch[len - 1 - i] *= i / nOut;
  }
}

/** Valore assoluto massimo dei campioni. */
export function peakLevel(channels: Float32Array[]): number {
  let p = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]));
  return p;
}

/** Normalizza il picco a `target` (0..1) sul posto; restituisce il guadagno applicato (1 se l'audio è muto). */
export function normalizePeak(channels: Float32Array[], target = 0.98): number {
  const p = peakLevel(channels);
  if (p === 0) return 1;
  const gain = target / p;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= gain;
  return gain;
}

/** Per la forma d'onda: ampiezza massima (0..1) in ciascuno di `buckets` blocchi, sul massimo fra i canali. */
export function computePeaks(channels: Float32Array[], buckets: number): Float32Array {
  const out = new Float32Array(buckets);
  const len = channels[0]?.length ?? 0;
  if (len === 0 || buckets <= 0) return out;
  for (let b = 0; b < buckets; b++) {
    const from = Math.floor((b * len) / buckets);
    const to = Math.max(from + 1, Math.floor(((b + 1) * len) / buckets));
    let m = 0;
    for (const ch of channels) for (let i = from; i < to && i < len; i++) m = Math.max(m, Math.abs(ch[i]));
    out[b] = Math.min(1, m);
  }
  return out;
}

// --- WAV --------------------------------------------------------------------------------------------------------

/** Peso del file WAV PCM 16 bit. */
export function wavSize(samplesPerChannel: number, channelCount: number): number {
  return 44 + samplesPerChannel * channelCount * 2;
}

/** Campioni dei canali intrecciati (L R L R …). */
export function interleave(channels: Float32Array[]): Float32Array {
  const n = channels.length;
  if (n === 1) return channels[0];
  const len = channels[0]?.length ?? 0;
  const out = new Float32Array(len * n);
  for (let c = 0; c < n; c++) for (let i = 0; i < len; i++) out[i * n + c] = channels[c][i];
  return out;
}

/** Campione float → intero a 16 bit: oltre ±1 si taglia (clipping), NaN diventa silenzio. */
export function toInt16(x: number): number {
  if (!(x === x)) return 0;
  const c = x > 1 ? 1 : x < -1 ? -1 : x;
  return c < 0 ? Math.round(c * 32768) : Math.round(c * 32767);
}

/** Scrive un WAV PCM 16 bit little-endian (intestazione RIFF di 44 byte + dati). */
export function encodeWav(channels: Float32Array[], sampleRate: number): Uint8Array {
  const n = channels.length;
  if (n < 1 || n > 2) throw new Error('canali non supportati');
  const data = interleave(channels);
  const bytes = data.length * 2;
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
  dv.setUint32(28, sampleRate * n * 2, true); // byte al secondo
  dv.setUint16(32, n * 2, true); // byte per campione completo
  dv.setUint16(34, 16, true);
  tag(36, 'data');
  dv.setUint32(40, bytes, true);
  for (let i = 0; i < data.length; i++) dv.setInt16(44 + i * 2, toInt16(data[i]), true);
  return out;
}

/** Frequenza di campionamento letta dall'intestazione di un file WAV; null se non è un WAV leggibile. */
export function readWavSampleRate(b: Uint8Array): number | null {
  if (b.length < 28) return null;
  const tag = (o: number): string => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let pos = 12;
  while (pos + 8 <= b.length) {
    const size = dv.getUint32(pos + 4, true);
    if (tag(pos) === 'fmt ' && pos + 16 <= b.length) {
      const rate = dv.getUint32(pos + 12, true);
      return rate >= 3000 && rate <= 768000 ? rate : null;
    }
    pos += 8 + size + (size % 2);
  }
  return null;
}
