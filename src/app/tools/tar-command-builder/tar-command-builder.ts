// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { dashSafe, lines, shellPath, shellQuote, type Part } from '../rsync-command-builder/shell-quote';

export const SYSTEMS = ['gnu', 'bsd'] as const;
export const MODES = ['create', 'extract', 'list'] as const;
export const COMPRESSIONS = ['none', 'gz', 'bz2', 'xz', 'zst'] as const;
export type Mode = (typeof MODES)[number];
export type Compression = (typeof COMPRESSIONS)[number];

export interface TarInput {
  system: (typeof SYSTEMS)[number];
  mode: Mode;
  compression: Compression;
  archive: string;
  files: string;
  members: string;
  baseDir: string;
  destDir: string;
  mkdir: boolean;
  excludes: string;
  strip: string;
  verbose: boolean;
  keep: boolean;
}

export const DEFAULT_INPUT: TarInput = {
  system: 'gnu', mode: 'create', compression: 'gz', archive: '', files: '', members: '', baseDir: '', destDir: '', mkdir: true, excludes: '',
  strip: '', verbose: true, keep: false,
};

export const MAX_ENTRIES = 100;
export const MAX_VALUE = 1000;
export const EXTENSIONS: Record<Compression, string> = { none: '.tar', gz: '.tar.gz', bz2: '.tar.bz2', xz: '.tar.xz', zst: '.tar.zst' };

export type TarError = 'archive' | 'files' | 'strip' | 'entries' | 'long' | 'nul';
export type TarWarning = 'extension' | 'absolute' | 'selfInclude' | 'overwrite' | 'untrusted';
export type ZipNote = 'zipAdds' | 'zipStrip' | 'zipMembers' | 'zipLinks';

export interface TarResult {
  ok: true;
  command: string;
  parts: Part[];
  warnings: TarWarning[];
  zip: { command: string; notes: ZipNote[] };
}
export type TarBuild = TarResult | { ok: false; errors: TarError[] };

const COMPRESS_FLAG: Record<Compression, { letter: string; long: string }> = {
  none: { letter: '', long: '' }, gz: { letter: 'z', long: '' }, bz2: { letter: 'j', long: '' }, xz: { letter: 'J', long: '' }, zst: { letter: '', long: '--zstd' },
};
const SUFFIXES: Record<Compression, RegExp> = {
  none: /\.tar$/i, gz: /\.(tar\.gz|tgz)$/i, bz2: /\.(tar\.bz2|tbz2?)$/i, xz: /\.(tar\.xz|txz)$/i, zst: /\.(tar\.zst|tzst)$/i,
};

/** «nome:resto» per GNU tar è un archivio su un altro computer: con «./» resta un file. */
function archivePath(name: string): string {
  return /^[^/]*:/.test(name) || name === '-' ? `./${name}` : dashSafe(name);
}

/** unzip legge i nomi come modelli: i caratteri jolly vanno presi alla lettera. */
function unzipLiteral(name: string): string {
  return name.replace(/\\/g, '\\\\').replace(/[[*?]/g, '[$&]').replace(/^-/, '[-]');
}

/** Lo stesso modello che tar applica a ogni livello del percorso, scritto per zip e unzip. */
function zipPatterns(pattern: string): string[] {
  return [pattern, `${pattern}/*`, `*/${pattern}`, `*/${pattern}/*`];
}

export function buildTar(input: TarInput): TarBuild {
  const errors: TarError[] = [];
  const create = input.mode === 'create';
  const extract = input.mode === 'extract';
  const files = create ? lines(input.files) : [];
  const members = create ? [] : lines(input.members);
  // con la barra finale GNU tar non riconosce la cartella da escludere
  const excludes = lines(input.mode === 'list' ? '' : input.excludes).map((e) => e.replace(/(?<=.)\/+$/, ''));
  const dir = create ? input.baseDir : extract ? input.destDir : '';
  const stripText = extract ? input.strip.trim() : '';

  if (!input.archive) errors.push('archive');
  if (create && !files.length) errors.push('files');
  if (stripText && !(/^\d+$/.test(stripText) && Number(stripText) <= 100)) errors.push('strip');
  if ([files, members, excludes].some((list) => list.length > MAX_ENTRIES)) errors.push('entries');
  const all = [input.archive, dir, ...files, ...members, ...excludes];
  if (all.some((v) => v.length > MAX_VALUE)) errors.push('long');
  if (all.some((v) => v.includes('\0'))) errors.push('nul');
  if (errors.length) return { ok: false, errors };

  const gnu = input.system === 'gnu';
  const archive = archivePath(input.archive);
  const archiveArg = shellPath(archive);
  const strip = Number(stripText);
  const flag = COMPRESS_FLAG[input.compression];
  const parts: Part[] = [];
  const args: string[] = ['tar'];
  const add = (arg: string, key: string, params?: Part['params']): void => {
    args.push(arg);
    parts.push({ token: arg, key, params });
  };

  const op = create ? 'c' : extract ? 'x' : 't';
  parts.push({ token: `-${op}`, key: `op.${input.mode}` });
  if (flag.long) add(flag.long, 'zstd');
  else if (flag.letter) parts.push({ token: `-${flag.letter}`, key: `comp.${input.compression}` });
  if (input.verbose) parts.push({ token: '-v', key: 'verbose' });
  args.push(`-${op}${flag.letter}${input.verbose ? 'v' : ''}f`, archiveArg);
  parts.push({ token: `-f ${archiveArg}`, key: 'file' });

  // GNU tar interpreta le barre rovesciate nei nomi passati sulla riga di comando
  if (gnu && [...files, ...members].some((n) => n.includes('\\'))) add('--no-unquote', 'noUnquote');
  if (stripText && strip > 0) add(`--strip-components=${strip}`, 'strip', { n: strip });
  if (extract && input.keep) add('-k', gnu ? 'keepGnu' : 'keepBsd');
  // --exclude deve venire prima dei nomi a cui si applica
  for (const pattern of excludes) add(`--exclude=${shellQuote(pattern)}`, 'exclude', { p: pattern });
  const dirArg = dir ? shellPath(dashSafe(dir)) : '';
  if (dirArg) add(`-C ${dirArg}`, create ? 'baseDir' : 'destDir');
  const names = create ? files.map((f) => shellPath(f)) : members.map(shellQuote);
  if (names.length) {
    add('--', 'endOptions');
    args.push(...names);
    parts.push({ token: names.join(' '), key: create ? 'files' : 'members' });
  }

  let command = args.join(' ');
  const makeDir = extract && Boolean(dirArg) && input.mkdir;
  if (makeDir) {
    const prefix = `mkdir -p -- ${dirArg}`;
    command = `${prefix} && ${command}`;
    parts.unshift({ token: prefix, key: 'mkdir' });
  }

  const warnings: TarWarning[] = [];
  if (!SUFFIXES[input.compression].test(input.archive)) warnings.push('extension');
  if (files.some((f) => f.startsWith('/') || f.startsWith('~'))) warnings.push('absolute');
  if (create && !input.baseDir && files.some((f) => /^\.\/?$/.test(f)) && !/^(\/|~|\.\.\/)/.test(input.archive)) warnings.push('selfInclude');
  if (extract && !input.keep) warnings.push('overwrite');
  if (extract) warnings.push('untrusted');

  return { ok: true, command, parts, warnings, zip: buildZip(input, { files, members, excludes, strip, dirArg, makeDir }) };
}

interface ZipData {
  files: string[];
  members: string[];
  excludes: string[];
  strip: number;
  dirArg: string;
  makeDir: boolean;
}

function buildZip(input: TarInput, { files, members, excludes, strip, dirArg, makeDir }: ZipData): { command: string; notes: ZipNote[] } {
  const name = input.archive.replace(/(\.tar(\.(gz|bz2|xz|zst))?|\.tgz|\.tbz2?|\.txz|\.tzst)$/i, '').replace(/\.zip$/i, '');
  const archive = dashSafe(`${name}.zip`);
  const notes: ZipNote[] = [];
  const exclude = excludes.length ? ['-x', ...excludes.flatMap(zipPatterns).map(shellQuote)] : [];

  if (input.mode === 'create') {
    notes.push('zipAdds', 'zipLinks');
    const relative = dirArg && !/^[/~]/.test(archive);
    // dopo «cd» il percorso dell'archivio deve restare riferito alla cartella di partenza
    const target = relative ? `"$OLDPWD"/${shellQuote(archive.replace(/^\.\//, ''))}` : shellPath(archive);
    const zip = ['zip', '-r', target, ...files.map((f) => shellPath(dashSafe(f))), ...exclude].join(' ');
    return { command: dirArg ? `(cd -- ${dirArg} && ${zip})` : zip, notes };
  }

  const list = input.mode === 'list';
  if (strip > 0) notes.push('zipStrip');
  if (members.length) notes.push('zipMembers');
  const args = ['unzip', ...(list ? ['-l'] : input.keep ? ['-n'] : []), shellPath(archive)];
  args.push(...members.map((m) => shellQuote(unzipLiteral(m) + (m.endsWith('/') ? '*' : ''))), ...exclude);
  if (dirArg) args.push('-d', dirArg);
  const command = args.join(' ');
  return { command: makeDir ? `mkdir -p -- ${dirArg} && ${command}` : command, notes };
}
