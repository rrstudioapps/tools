// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { dashSafe, lines, shellPath, shellQuote, type Part } from './shell-quote';

export const DIRECTIONS = ['local', 'push', 'pull'] as const;
export type Direction = (typeof DIRECTIONS)[number];
export const COPY_MODES = ['folder', 'content'] as const;
export type CopyMode = (typeof COPY_MODES)[number];
export const FLAGS = ['archive', 'verbose', 'compress', 'human', 'progress', 'update', 'checksum', 'oneFs', 'protect', 'del'] as const;
export type Flag = (typeof FLAGS)[number];

export const MAX_EXCLUDES = 100;
export const MAX_VALUE = 1000;

export interface RsyncInput extends Record<Flag, boolean> {
  direction: Direction;
  copy: CopyMode;
  source: string;
  dest: string;
  user: string;
  host: string;
  port: string;
  key: string;
  bwlimit: string;
  excludes: string;
}

export const DEFAULT_INPUT: RsyncInput = {
  direction: 'local', copy: 'content', source: '', dest: '', user: '', host: '', port: '', key: '', bwlimit: '', excludes: '',
  archive: true, verbose: true, compress: false, human: true, progress: false, update: false, checksum: false, oneFs: false, protect: false, del: false,
};

export type RsyncError = 'source' | 'dest' | 'host' | 'user' | 'port' | 'bwlimit' | 'excludes' | 'long' | 'nul';
export type RsyncWarning = 'del' | 'dot' | 'remoteSpecial' | 'root' | 'looksRemote';

export interface RsyncResult {
  ok: true;
  test: string;
  real: string;
  parts: Part[];
  warnings: RsyncWarning[];
  /** Dove finisce un file «a.txt» che sta dentro l'origine. */
  example: { from: string; to: string };
}
export type RsyncBuild = RsyncResult | { ok: false; errors: RsyncError[] };

const HOST = /^(\[[0-9A-Fa-f:.%A-Za-z]+\]|[A-Za-z0-9_][A-Za-z0-9_.-]*)$/;
const USER = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\$?$/;

function trimSlashes(path: string): string {
  return path.replace(/\/+$/, '') || (path ? '/' : '');
}

function withSlash(path: string): string {
  return path.endsWith('/') ? path : `${path}/`;
}

/** Sul server i percorsi relativi partono già dalla home: la «~» non serve. */
function remotePath(path: string): string {
  if (path === '~' || path === '~/') return '.';
  return path.startsWith('~/') ? path.slice(2).replace(/^\/+/, '') || '.' : path;
}

/** Un percorso locale con «:» prima di ogni «/» per rsync sarebbe un host remoto. */
function localPath(path: string): string {
  return /^[^/]*:/.test(path) ? `./${path}` : dashSafe(path);
}

/** Virgolette secondo le regole con cui rsync spezza il valore di -e (raddoppiate, niente barre rovesciate). */
export function rshWord(value: string): string {
  return /[\s'"]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function positiveInt(value: string, max: number): boolean {
  return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= max;
}

export function buildRsync(input: RsyncInput): RsyncBuild {
  const errors: RsyncError[] = [];
  const remote = input.direction !== 'local';
  const excludes = lines(input.excludes);
  const [host, user, port, key, bwlimit] = [input.host, input.user, input.port, input.key, input.bwlimit].map((v) => v.trim());
  const all = [input.source, input.dest, key, ...excludes];
  if (!input.source) errors.push('source');
  if (!input.dest) errors.push('dest');
  if (remote && !HOST.test(host)) errors.push('host');
  if (remote && user && !USER.test(user)) errors.push('user');
  if (remote && port && !positiveInt(port, 65535)) errors.push('port');
  if (bwlimit && !positiveInt(bwlimit, 100_000_000)) errors.push('bwlimit');
  if (excludes.length > MAX_EXCLUDES) errors.push('excludes');
  if (all.some((v) => v.length > MAX_VALUE)) errors.push('long');
  if (all.some((v) => v.includes('\0'))) errors.push('nul');
  if (errors.length) return { ok: false, errors };

  const srcRemote = input.direction === 'pull';
  const dstRemote = input.direction === 'push';
  const bare = trimSlashes(srcRemote ? dashSafe(remotePath(input.source)) : input.source);
  const source = input.copy === 'content' ? withSlash(bare) : bare;
  const dest = dstRemote ? dashSafe(remotePath(input.dest)) : input.dest;
  const prefix = remote ? `${user ? `${user}@` : ''}${host}:` : '';
  const sourceArg = srcRemote ? shellQuote(prefix + source) : shellPath(localPath(source));
  const destArg = dstRemote ? shellQuote(prefix + dest) : shellPath(localPath(dest));

  const parts: Part[] = [];
  let short = '';
  const letter = (char: string, name: string): void => {
    short += char;
    parts.push({ token: `-${char}`, key: name });
  };
  if (input.archive) letter('a', 'archive');
  else letter('r', 'recursive');
  if (input.verbose) letter('v', 'verbose');
  if (input.compress) letter('z', 'compress');
  if (input.human) letter('h', 'human');
  if (input.progress) letter('P', 'progress');
  if (input.update) letter('u', 'update');
  if (input.checksum) letter('c', 'checksum');
  if (input.oneFs) letter('x', 'oneFs');
  if (input.protect && remote) letter('s', 'protect');

  const options = [`-${short}`];
  const option = (arg: string, name: string, params?: Part['params']): void => {
    options.push(arg);
    parts.push({ token: arg, key: name, params });
  };
  if (input.del) option('--delete', 'del');
  if (bwlimit) option(`--bwlimit=${bwlimit}`, 'bwlimit', { n: bwlimit });
  if (remote && (port || key)) {
    const ssh = ['ssh', ...(port ? ['-p', port] : []), ...(key ? ['-i', rshWord(key)] : [])].join(' ');
    options.push('-e', shellQuote(ssh));
    parts.push({ token: `-e ${shellQuote(ssh)}`, key: 'ssh' });
  }
  for (const pattern of excludes) option(`--exclude=${shellQuote(pattern)}`, pattern.endsWith('/') ? 'excludeDir' : 'exclude', { p: pattern });
  parts.push({ token: sourceArg, key: input.copy === 'content' ? 'srcContent' : 'srcFolder' }, { token: destArg, key: 'destination' });

  const tail = [...options, sourceArg, destArg].join(' ');
  const warnings: RsyncWarning[] = [];
  // «utente@server:/percorso» in modalità locale diventa una cartella con quel nome (una sola lettera è un disco Windows)
  if (!remote && [input.source, input.dest].some((p) => /^([\w.-]+@)?[\w.-]{2,}:/.test(p.trim()))) warnings.push('looksRemote');
  if (input.del) warnings.push('del');
  if (input.copy === 'folder' && /(^|\/)\.\.?$/.test(bare)) warnings.push('dot');
  if (remote && !input.protect && /[^A-Za-z0-9_./:=@,+%~-]/.test(srcRemote ? source : dest)) warnings.push('remoteSpecial');
  if (input.del && /^(\/|~\/?)$/.test(input.dest)) warnings.push('root');

  // il nome della cartella compare a destinazione solo se la si copia senza barra finale
  const name = input.copy === 'content' || bare === '/' || /(^|\/)\.\.?$/.test(bare) ? '' : `${bare.slice(bare.lastIndexOf('/') + 1)}/`;
  const example = { from: `${withSlash(bare)}a.txt`, to: `${withSlash(dest)}${name}a.txt` };

  return { ok: true, test: `rsync --dry-run --itemize-changes ${tail}`, real: `rsync ${tail}`, parts, warnings, example };
}
