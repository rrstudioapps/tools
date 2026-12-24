// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Comandi ffmpeg da ricette: logica pura. Gli argomenti si costruiscono come elenco e si proteggono solo alla fine.

export const RECIPES = ['convert', 'compress', 'cut', 'scale', 'audio', 'gif', 'concat', 'subs', 'speed', 'mute', 'frames'] as const;
export type Recipe = (typeof RECIPES)[number];

export const FORMATS = ['mp4', 'mkv', 'mov', 'webm'] as const;
export const CODECS = ['h264', 'h265', 'vp9', 'av1'] as const;
export const PRESETS = ['ultrafast', 'veryfast', 'fast', 'medium', 'slow', 'veryslow'] as const;
export const AUDIO_FORMATS = ['mp3', 'm4a', 'opus', 'flac', 'wav', 'copy'] as const;
export const END_MODES = ['end', 'duration'] as const;
export const SEEKS = ['input', 'output'] as const;
export const SCALE_FITS = ['fit', 'stretch'] as const;
export const CONCAT_MODES = ['copy', 'encode'] as const;
export const SUB_MODES = ['soft', 'burn'] as const;
export const FRAME_MODES = ['every', 'all', 'single'] as const;
export const IMAGE_FORMATS = ['png', 'jpg'] as const;

export interface FfmpegConfig {
  recipe: Recipe;
  input: string;
  /** Vuoto: il nome si ricava da quello di partenza. */
  output: string;
  overwrite: boolean;
  format: (typeof FORMATS)[number];
  remux: boolean;
  codec: (typeof CODECS)[number];
  /** Vuoto: valore predefinito del codificatore. */
  crf: string;
  preset: (typeof PRESETS)[number];
  copyAudio: boolean;
  start: string;
  end: string;
  endMode: (typeof END_MODES)[number];
  seek: (typeof SEEKS)[number];
  copy: boolean;
  width: string;
  height: string;
  fit: (typeof SCALE_FITS)[number];
  audioFormat: (typeof AUDIO_FORMATS)[number];
  fps: string;
  gifWidth: string;
  files: string;
  concatMode: (typeof CONCAT_MODES)[number];
  hasAudio: boolean;
  subFile: string;
  subMode: (typeof SUB_MODES)[number];
  language: string;
  factor: string;
  frameMode: (typeof FRAME_MODES)[number];
  interval: string;
  imageFormat: (typeof IMAGE_FORMATS)[number];
}

export const DEFAULT_CONFIG: FfmpegConfig = {
  recipe: 'convert', input: 'input.mov', output: '', overwrite: false, format: 'mp4', remux: false, codec: 'h264', crf: '', preset: 'medium',
  copyAudio: true, start: '00:00:10', end: '00:00:20', endMode: 'end', seek: 'input', copy: false, width: '1280', height: '', fit: 'fit',
  audioFormat: 'mp3', fps: '12', gifWidth: '480', files: 'part1.mp4\npart2.mp4', concatMode: 'copy', hasAudio: true,
  subFile: 'subtitles.srt', subMode: 'soft', language: 'ita', factor: '2', frameMode: 'every', interval: '10', imageFormat: 'png',
};

export const CRF_RULES: Record<(typeof CODECS)[number], { max: number; def: number }> = {
  h264: { max: 51, def: 23 },
  h265: { max: 51, def: 28 },
  vp9: { max: 63, def: 32 },
  av1: { max: 63, def: 35 },
};
const ENCODERS: Record<(typeof CODECS)[number], string> = { h264: 'libx264', h265: 'libx265', vp9: 'libvpx-vp9', av1: 'libsvtav1' };

/** H.264 e H.265 in yuv420p rifiutano le dimensioni dispari: si toglie il pixel in più. */
export const EVEN_FILTER = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
/** Contenitori per i quali ffmpeg sceglie da solo H.264. */
const H264_CONTAINERS = ['mp4', 'mov', 'mkv', 'm4v'];

export const MAX_FILES = 100;
const MAX_NAME = 500;

export interface Issue {
  level: 'error' | 'warn';
  code: string;
  field?: keyof FfmpegConfig;
  params?: Record<string, string | number>;
}
export interface Note {
  token: string;
  key: string;
}
export interface FfmpegResult {
  posix: string;
  windows: string;
  /** Contenuto del file di elenco per il demuxer concat (vuoto se non serve). */
  list: string;
  output: string;
  notes: Note[];
  issues: Issue[];
}

/** Quoting POSIX: tra apici singoli tutto è letterale, l'apice stesso si chiude, si protegge e si riapre. */
export function quotePosix(arg: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`;
}

/** Quoting per cmd.exe e per le regole argv di Windows: doppi apici, barre rovesciate raddoppiate solo davanti a un apice. */
export function quoteWindows(arg: string): string {
  if (/^[A-Za-z0-9_@+:./\\%-]+$/.test(arg)) return arg;
  return `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
}

/** Secondi da «90», «1:30», «00:01:30.5»; null se non è un tempo. */
export function parseTime(text: string): number | null {
  const m = /^(?:(?:(\d{1,3}):)?([0-5]?\d):([0-5]?\d(?:\.\d{1,3})?)|(\d{1,7}(?:\.\d{1,3})?))$/.exec(text.trim());
  if (!m) return null;
  if (m[4] !== undefined) return Number(m[4]);
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** Numero decimale con punto o virgola; null se non valido. */
function decimal(text: string): number | null {
  const t = text.trim().replace(',', '.');
  return /^\d{1,6}(\.\d{1,4})?$/.test(t) ? Number(t) : null;
}

/** `atempo` lavora bene tra 0,5 e 2: fuori da questo intervallo si mettono più filtri in catena. */
export function atempoChain(factor: number): number[] {
  const out: number[] = [];
  let f = factor;
  while (f > 2) {
    out.push(2);
    f /= 2;
  }
  while (f < 0.5) {
    out.push(0.5);
    f /= 0.5;
  }
  out.push(Math.round(f * 10000) / 10000);
  return out;
}

/** Nome di file dentro un'opzione di filtro: due livelli di protezione (opzione del filtro, poi grafo dei filtri). */
export function escapeFilterValue(value: string): string {
  return value.replace(/[\\':]/g, '\\$&').replace(/[\\'[\],;]/g, '\\$&');
}

/** Riga del file di elenco del demuxer concat. */
export function concatLine(name: string): string {
  return `file '${name.replace(/'/g, `'\\''`)}'`;
}

/** Un nome che inizia con «-» sembrerebbe un'opzione, uno con «:» un protocollo: «./» davanti lo rende un file. */
export function asFile(name: string): string {
  if (name.startsWith('-')) return `./${name}`;
  if (/^[^/\\]{2,}:/.test(name) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(name)) return `./${name}`;
  return name;
}

function splitName(path: string): { base: string; ext: string } {
  const m = /^(.*[^/\\])\.([A-Za-z0-9]{1,5})$/.exec(path);
  return m ? { base: m[1], ext: m[2] } : { base: path, ext: '' };
}

export function defaultOutput(cfg: FfmpegConfig): string {
  const files = fileList(cfg.files);
  const source = (cfg.recipe === 'concat' ? (files[0] ?? '') : cfg.input.trim()) || 'input';
  const { base, ext } = splitName(source);
  const same = ext || 'mp4';
  const withSuffix = (suffix: string, e = same) => `${base}-${suffix}.${e}`;
  const noClash = (e: string, suffix: string) => (e.toLowerCase() === ext.toLowerCase() ? withSuffix(suffix, e) : `${base}.${e}`);
  switch (cfg.recipe) {
    case 'convert': return noClash(cfg.format, 'converted');
    case 'compress': return withSuffix('compressed', cfg.codec === 'vp9' ? 'webm' : 'mp4');
    case 'cut': return withSuffix('cut');
    case 'scale': return withSuffix('resized');
    case 'audio': return noClash(cfg.audioFormat === 'copy' ? 'mka' : cfg.audioFormat, 'audio');
    case 'gif': return noClash('gif', 'small');
    case 'concat': {
      const dir = /^.*[/\\]/.exec(source)?.[0] ?? '';
      return `${dir}joined.${same}`;
    }
    case 'subs': return withSuffix('subtitled');
    case 'speed': return withSuffix('speed');
    case 'mute': return withSuffix('muted');
    case 'frames': {
      if (cfg.frameMode === 'single') return `${base}-frame.${cfg.imageFormat}`;
      return `${base.replace(/%/g, '%%')}-%04d.${cfg.imageFormat}`;
    }
  }
}

export function fileList(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

export function buildCommand(cfg: FfmpegConfig): FfmpegResult {
  const issues: Issue[] = [];
  const notes: Note[] = [];
  const args: string[] = ['ffmpeg'];
  const error = (code: string, field?: keyof FfmpegConfig, params?: Issue['params']) => issues.push({ level: 'error', code, field, params });
  const warn = (code: string, params?: Issue['params']) => issues.push({ level: 'warn', code, params });
  const add = (key: string | null, ...parts: string[]) => {
    args.push(...parts);
    if (key) notes.push({ token: parts.join(' '), key });
  };
  const name = (field: 'input' | 'output' | 'subFile', value: string): string => {
    const v = value.trim();
    if (!v) error('empty', field);
    // eslint-disable-next-line no-control-regex
    else if (v.length > MAX_NAME || /[\u0000-\u001f]/.test(v)) error('name', field);
    return asFile(v);
  };
  const time = (field: 'start' | 'end', required = false): number | null => {
    const v = cfg[field].trim();
    if (!v) {
      if (required) error('empty', field);
      return null;
    }
    const s = parseTime(v);
    if (s === null) error('time', field);
    return s;
  };
  const integer = (field: keyof FfmpegConfig, min: number, max: number): number | null => {
    const v = String(cfg[field]).trim();
    const n = /^\d{1,6}$/.test(v) ? Number(v) : NaN;
    if (!(n >= min && n <= max)) {
      error('range', field, { min, max });
      return null;
    }
    return n;
  };

  const recipe = cfg.recipe;
  const output = cfg.output.trim() || defaultOutput(cfg);
  const outExt = splitName(output).ext.toLowerCase();
  let list = '';

  /** Solo quando il video si ricodifica: accoda il filtro delle dimensioni pari e lo spiega. */
  const evenNote = () => notes.push({ token: EVEN_FILTER, key: 'even' });
  const defaultH264 = H264_CONTAINERS.includes(outExt);
  const evenOption = () => {
    args.push('-vf', EVEN_FILTER);
    notes.push({ token: `-vf ${EVEN_FILTER}`, key: 'even' });
  };

  if (cfg.overwrite) add('yes', '-y');

  const input = recipe === 'concat' ? '' : name('input', cfg.input);
  const openInput = (before: () => void = () => undefined) => {
    before();
    add('input', '-i', input);
  };

  switch (recipe) {
    case 'convert': {
      openInput();
      if (outExt !== cfg.format) warn('extMismatch', { ext: cfg.format });
      if (cfg.remux) {
        add('copyAll', '-c', 'copy');
        if (cfg.format === 'webm') warn('webmCopy');
        else warn('remux');
      } else if (cfg.format === 'webm') {
        add('vp9', '-c:v', 'libvpx-vp9');
        add('crf', '-crf', '32');
        add('vp9rate', '-b:v', '0');
        add('opus', '-c:a', 'libopus');
      } else {
        add('h264', '-c:v', 'libx264');
        add('pixfmt', '-pix_fmt', 'yuv420p');
        evenOption();
        add('aac', '-c:a', 'aac');
      }
      if (cfg.format === 'mp4' || cfg.format === 'mov') add('faststart', '-movflags', '+faststart');
      break;
    }
    case 'compress': {
      openInput();
      const rule = CRF_RULES[cfg.codec];
      const crf = cfg.crf.trim() ? integer('crf', 0, rule.max) : rule.def;
      add(cfg.codec, '-c:v', ENCODERS[cfg.codec]);
      if (cfg.codec === 'h264' || cfg.codec === 'h265') evenOption();
      add('crf', '-crf', String(crf ?? rule.def));
      if (cfg.codec === 'vp9') add('vp9rate', '-b:v', '0');
      if ((cfg.codec === 'h264' || cfg.codec === 'h265') && cfg.preset !== 'medium') add('preset', '-preset', cfg.preset);
      if (cfg.codec === 'h265' && (outExt === 'mp4' || outExt === 'mov')) add('hvc1', '-tag:v', 'hvc1');
      if (cfg.copyAudio) add('copyAudio', '-c:a', 'copy');
      else {
        add(cfg.codec === 'vp9' ? 'opus' : 'aac', '-c:a', cfg.codec === 'vp9' ? 'libopus' : 'aac');
        add('abitrate', '-b:a', '128k');
      }
      if (crf === 0) warn('lossless');
      if (cfg.codec === 'vp9' && cfg.copyAudio) warn('webmCopyAudio');
      break;
    }
    case 'cut': {
      const start = time('start');
      const end = time('end');
      if (start === null && end === null && !cfg.start.trim() && !cfg.end.trim()) error('noCut', 'start');
      if (cfg.endMode === 'end' && end !== null && end <= (start ?? 0)) error('endBefore', 'end');
      if (cfg.endMode === 'duration' && end === 0) error('zero', 'end');
      const times = () => {
        if (cfg.start.trim()) add('ss', '-ss', cfg.start.trim());
        if (cfg.end.trim()) add(cfg.endMode === 'end' ? 'to' : 't', cfg.endMode === 'end' ? '-to' : '-t', cfg.end.trim());
      };
      if (cfg.seek === 'input') openInput(times);
      else {
        openInput();
        times();
      }
      if (cfg.copy) {
        add('copyAll', '-c', 'copy');
        warn('keyframes');
      } else {
        if (defaultH264) evenOption();
        if (cfg.seek === 'output') warn('slowSeek');
      }
      break;
    }
    case 'scale': {
      openInput();
      const w = cfg.width.trim() ? integer('width', 2, 16384) : null;
      const h = cfg.height.trim() ? integer('height', 2, 16384) : null;
      if (!cfg.width.trim() && !cfg.height.trim()) error('noSize', 'width');
      const even = (n: number) => n - (n % 2);
      if ((w !== null && w % 2) || (h !== null && h % 2)) warn('odd');
      let filter = `scale=${w === null ? -2 : even(w)}:${h === null ? -2 : even(h)}`;
      if (w !== null && h !== null) {
        if (cfg.fit === 'fit') filter += ':force_original_aspect_ratio=decrease:force_divisible_by=2';
        else warn('stretch');
      }
      add('scale', '-vf', filter);
      add('copyAudio', '-c:a', 'copy');
      break;
    }
    case 'audio': {
      openInput();
      add('vn', '-vn');
      switch (cfg.audioFormat) {
        case 'mp3':
          add('mp3', '-c:a', 'libmp3lame');
          add('quality', '-q:a', '2');
          break;
        case 'm4a':
          add('aac', '-c:a', 'aac');
          add('abitrate', '-b:a', '192k');
          break;
        case 'opus':
          add('opus', '-c:a', 'libopus');
          add('abitrate', '-b:a', '128k');
          break;
        case 'flac': add('flac', '-c:a', 'flac'); break;
        case 'wav': add('pcm', '-c:a', 'pcm_s16le'); break;
        case 'copy':
          add('copyAudio', '-c:a', 'copy');
          warn('audioCopy');
          break;
      }
      break;
    }
    case 'gif': {
      const start = time('start');
      const end = time('end');
      if (cfg.endMode === 'end' && end !== null && end <= (start ?? 0)) error('endBefore', 'end');
      if (cfg.endMode === 'duration' && end === 0) error('zero', 'end');
      const fps = integer('fps', 1, 50) ?? 12;
      const width = integer('gifWidth', 2, 4096) ?? 480;
      openInput(() => {
        if (cfg.start.trim()) add('ss', '-ss', cfg.start.trim());
        if (cfg.end.trim()) add(cfg.endMode === 'end' ? 'to' : 't', cfg.endMode === 'end' ? '-to' : '-t', cfg.end.trim());
      });
      add('palette', '-filter_complex', `fps=${fps},scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse`);
      add('loop', '-loop', '0');
      break;
    }
    case 'concat': {
      const files = fileList(cfg.files);
      if (files.length < 2) error('fewFiles', 'files');
      if (files.length > MAX_FILES) error('manyFiles', 'files', { max: MAX_FILES });
      // eslint-disable-next-line no-control-regex
      if (files.some((f) => f.length > MAX_NAME || /[\u0000-\u001f]/.test(f))) error('name', 'files');
      const used = files.slice(0, MAX_FILES);
      if (used.includes(output)) error('same', 'output');
      if (cfg.concatMode === 'copy') {
        list = used.map((f) => concatLine(asFile(f))).join('\n') + '\n';
        add('concatDemuxer', '-f', 'concat');
        add('safe', '-safe', '0');
        add('listFile', '-i', 'list.txt');
        add('copyAll', '-c', 'copy');
        warn('sameCodecs');
      } else {
        for (const f of used) add(null, '-i', asFile(f));
        notes.push({ token: '-i …', key: 'input' });
        const a = cfg.hasAudio ? 1 : 0;
        const pads = used.map((_, i) => `[${i}:v:0]${a ? `[${i}:a:0]` : ''}`).join('');
        const even = defaultH264 ? `;[c]${EVEN_FILTER}[v]` : '';
        add('concatFilter', '-filter_complex', `${pads}concat=n=${used.length}:v=1:a=${a}${even ? '[c]' : '[v]'}${a ? '[a]' : ''}${even}`);
        if (even) evenNote();
        add('map', '-map', '[v]');
        if (a) add('map', '-map', '[a]');
        warn('sameSize');
      }
      break;
    }
    case 'subs': {
      const sub = name('subFile', cfg.subFile);
      openInput();
      if (cfg.subMode === 'burn') {
        const burn = `subtitles=${escapeFilterValue(cfg.subFile.trim())}`;
        add('burn', '-vf', defaultH264 ? `${EVEN_FILTER},${burn}` : burn);
        if (defaultH264) evenNote();
        add('copyAudio', '-c:a', 'copy');
      } else {
        add('subInput', '-i', sub);
        add('map', '-map', '0:v');
        add('map', '-map', '0:a?');
        add('map', '-map', '1:0');
        add('copyAll', '-c', 'copy');
        const codec = outExt === 'mp4' || outExt === 'mov' || outExt === 'm4v' ? 'mov_text' : outExt === 'webm' ? 'webvtt' : 'srt';
        add('subCodec', '-c:s', codec);
        const lang = cfg.language.trim();
        if (lang) {
          if (/^[a-z]{3}$/.test(lang)) add('language', '-metadata:s:s:0', `language=${lang}`);
          else error('language', 'language');
        }
      }
      break;
    }
    case 'speed': {
      openInput();
      const f = decimal(cfg.factor);
      if (f === null || f < 0.1 || f > 16) error('factor', 'factor');
      else {
        if (f === 1) warn('factorOne');
        add('setpts', '-vf', defaultH264 ? `setpts=PTS/${f},${EVEN_FILTER}` : `setpts=PTS/${f}`);
        if (defaultH264) evenNote();
        if (cfg.hasAudio) add('atempo', '-af', atempoChain(f).map((x) => `atempo=${x}`).join(','));
        else add('an', '-an');
      }
      break;
    }
    case 'mute': {
      openInput();
      add('copyVideo', '-c:v', 'copy');
      add('an', '-an');
      break;
    }
    case 'frames': {
      if (cfg.frameMode === 'single') {
        const at = time('start', true);
        openInput(() => {
          if (at !== null) add('ss', '-ss', cfg.start.trim());
        });
        add('oneFrame', '-frames:v', '1');
        add('update', '-update', '1');
      } else {
        openInput();
        if (cfg.frameMode === 'every') {
          const s = decimal(cfg.interval);
          if (s === null || s <= 0 || s > 86400) error('interval', 'interval');
          else add('fps', '-vf', `fps=1/${s}`);
        }
        if (!/%0?\d*d/.test(output.replace(/%%/g, ''))) error('pattern', 'output');
        if (cfg.frameMode === 'all') warn('manyImages');
      }
      if (cfg.imageFormat === 'jpg') add('jpgQuality', '-q:v', '2');
      break;
    }
  }

  const out = name('output', output);
  if (recipe !== 'concat' && output === cfg.input.trim()) error('same', 'output');
  if (recipe === 'subs' && output === cfg.subFile.trim()) error('same', 'output');
  add('output', out);

  const failed = issues.some((i) => i.level === 'error');
  let windows = '';
  if (!failed) {
    if (args.some((a) => a.includes('"'))) warn('winQuote');
    else windows = args.map(quoteWindows).join(' ');
    if (args.some((a) => a.includes('%'))) warn('winPercent');
  }
  return {
    posix: failed ? '' : args.map(quotePosix).join(' '),
    windows,
    list: failed ? '' : list,
    output,
    notes: failed ? [] : notes.filter((n, i) => notes.findIndex((m) => m.token === n.token) === i),
    issues,
  };
}
