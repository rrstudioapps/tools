// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scrittura, lettura e controllo di ~/.ssh/config: logica pura. Riferimento: ssh_config(5) di OpenSSH.

export const MAX_INPUT = 100_000;
export const MAX_BLOCKS = 100;
export const MAX_FORWARDS = 20;

export type BlockKind = 'global' | 'host' | 'match';
export type ForwardType = 'LocalForward' | 'RemoteForward' | 'DynamicForward';
export const FORWARD_TYPES: readonly ForwardType[] = ['LocalForward', 'RemoteForward', 'DynamicForward'];

export interface Forward {
  type: ForwardType;
  listen: string;
  dest: string;
}

export interface Block {
  kind: BlockKind;
  /** Alias e modelli dopo `Host`, oppure i criteri dopo `Match`. */
  patterns: string;
  /** Righe di commento che precedono il blocco (con `#`). */
  comment: string;
  hostName: string;
  user: string;
  port: string;
  identityFile: string;
  identitiesOnly: boolean;
  proxyJump: string;
  forwardAgent: boolean;
  forwards: Forward[];
  /** Tutte le altre direttive, una per riga. */
  extra: string;
}

/** Impostazioni valide per tutti gli host: finiscono in un `Host *` in fondo al file. */
export interface Defaults {
  serverAliveInterval: string;
  addKeysToAgent: boolean;
  hashKnownHosts: boolean;
  multiplex: boolean;
}

export const NO_DEFAULTS: Defaults = { serverAliveInterval: '', addKeysToAgent: false, hashKnownHosts: false, multiplex: false };

export function emptyBlock(kind: BlockKind = 'host'): Block {
  return {
    kind, patterns: '', comment: '', hostName: '', user: '', port: '', identityFile: '', identitiesOnly: false, proxyJump: '',
    forwardAgent: false, forwards: [], extra: '',
  };
}

const KEYWORDS = new Map(
  (
    'AddKeysToAgent AddressFamily BatchMode BindAddress BindInterface CanonicalDomains CanonicalizeFallbackLocal CanonicalizeHostname ' +
    'CanonicalizeMaxDots CanonicalizePermittedCNAMEs CASignatureAlgorithms CertificateFile ChannelTimeout CheckHostIP Ciphers ClearAllForwardings ' +
    'Compression ConnectionAttempts ConnectTimeout ControlMaster ControlPath ControlPersist DynamicForward EnableEscapeCommandline EnableSSHKeysign ' +
    'EscapeChar ExitOnForwardFailure FingerprintHash ForkAfterAuthentication ForwardAgent ForwardX11 ForwardX11Timeout ForwardX11Trusted GatewayPorts ' +
    'GlobalKnownHostsFile GSSAPIAuthentication GSSAPIDelegateCredentials GSSAPIKeyExchange HashKnownHosts HostbasedAcceptedAlgorithms HostbasedAuthentication ' +
    'HostKeyAlgorithms HostKeyAlias HostName IdentitiesOnly IdentityAgent IdentityFile IgnoreUnknown Include IPQoS KbdInteractiveAuthentication ' +
    'KbdInteractiveDevices KexAlgorithms KnownHostsCommand LocalCommand LocalForward LogLevel LogVerbose MACs NoHostAuthenticationForLocalhost ' +
    'NumberOfPasswordPrompts ObscureKeystrokeTiming PasswordAuthentication PermitLocalCommand PermitRemoteOpen PKCS11Provider Port ' +
    'PreferredAuthentications ProxyCommand ProxyJump ProxyUseFdpass PubkeyAcceptedAlgorithms PubkeyAcceptedKeyTypes PubkeyAuthentication RekeyLimit ' +
    'RemoteCommand RemoteForward RequestTTY RequiredRSASize RevokedHostKeys SecurityKeyProvider SendEnv ServerAliveCountMax ServerAliveInterval ' +
    'SessionType SetEnv StdinNull StreamLocalBindMask StreamLocalBindUnlink StrictHostKeyChecking SyslogFacility Tag TCPKeepAlive Tunnel ' +
    'TunnelDevice UpdateHostKeys UseKeychain User UserKnownHostsFile VerifyHostKeyDNS VisualHostKey XAuthLocation WarnWeakCrypto'
  )
    .split(' ')
    .map((k) => [k.toLowerCase(), k] as const),
);
/** Parole chiave non più supportate. */
const DEPRECATED = new Set(['protocol', 'cipher', 'compressionlevel', 'rsaauthentication', 'rhostsrsaauthentication', 'useprivilegedport', 'useroaming']);
/** Direttive che si accumulano: ripeterle è normale. */
const REPEATABLE = new Set(['identityfile', 'certificatefile', 'localforward', 'remoteforward', 'dynamicforward', 'sendenv', 'setenv', 'include']);

export interface Line {
  key: string;
  value: string;
  /** Commento in fondo alla riga. */
  inline: boolean;
  quoteError: boolean;
}

/** Divide una riga in parola chiave e valore; `null` se non è una direttiva. */
export function splitLine(raw: string): Line | null {
  const m = /^\s*([A-Za-z][A-Za-z0-9]*)(?:\s*=\s*|\s+|$)(.*)$/.exec(raw);
  if (!m) return null;
  let quoted = false;
  let end = m[2].length;
  for (let i = 0; i < m[2].length; i++) {
    const c = m[2][i];
    if (c === '"') quoted = !quoted;
    else if (c === '#' && !quoted && (i === 0 || /\s/.test(m[2][i - 1]))) {
      end = i;
      break;
    }
  }
  return { key: m[1], value: m[2].slice(0, end).trim(), inline: end < m[2].length, quoteError: quoted };
}

/** Argomenti di un valore, rispettando le virgolette. */
export function tokens(value: string): string[] {
  return [...value.matchAll(/"([^"]*)"|([^\s"]+)/g)].map((m) => m[1] ?? m[2]);
}

const quote = (value: string): string => (/[\s#]/.test(value) && !/^".*"$/.test(value) ? `"${value}"` : value);

function directiveLines(b: Block): string[] {
  const out: string[] = [];
  const add = (key: string, value: string) => {
    if (value.trim()) out.push(`${key} ${value.trim()}`);
  };
  add('HostName', b.hostName);
  add('User', quote(b.user.trim()));
  add('Port', b.port);
  add('IdentityFile', quote(b.identityFile.trim()));
  if (b.identitiesOnly) add('IdentitiesOnly', 'yes');
  add('ProxyJump', b.proxyJump);
  for (const f of b.forwards) {
    if (f.listen.trim()) add(f.type, f.type === 'DynamicForward' || !f.dest.trim() ? f.listen : `${f.listen.trim()} ${f.dest.trim()}`);
  }
  if (b.forwardAgent) add('ForwardAgent', 'yes');
  for (const line of b.extra.split(/\r?\n/)) if (line.trim()) out.push(line.trim());
  return out;
}

function defaultsBlock(d: Defaults): Block | null {
  const extra: string[] = [];
  if (d.serverAliveInterval.trim()) extra.push(`ServerAliveInterval ${d.serverAliveInterval.trim()}`);
  if (d.addKeysToAgent) extra.push('AddKeysToAgent yes');
  if (d.hashKnownHosts) extra.push('HashKnownHosts yes');
  if (d.multiplex) extra.push('ControlMaster auto', 'ControlPath ~/.ssh/cm-%C', 'ControlPersist 10m');
  return extra.length ? { ...emptyBlock(), patterns: '*', extra: extra.join('\n') } : null;
}

/** Blocchi che finiscono nel file: quelli senza nome o senza righe si saltano. */
function emitted(blocks: readonly Block[], defaults: Defaults): { block: Block; index: number }[] {
  const list = blocks.map((block, index) => ({ block, index }));
  const extra = defaultsBlock(defaults);
  if (extra) list.push({ block: extra, index: -1 });
  return list.filter(({ block }) => (block.kind === 'global' ? block.extra.trim() || block.comment.trim() : block.patterns.trim()));
}

export function generate(blocks: readonly Block[], defaults: Defaults = NO_DEFAULTS): string {
  const parts = emitted(blocks, defaults).map(({ block: b }) => {
    const comment = b.comment.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => (l.startsWith('#') ? l : `# ${l}`));
    if (b.kind === 'global') return [...comment, ...directiveLines(b)].join('\n');
    const head = `${b.kind === 'host' ? 'Host' : 'Match'} ${b.patterns.trim()}`;
    return [...comment, head, ...directiveLines(b).map((l) => `    ${l}`)].join('\n');
  });
  return parts.length ? `${parts.join('\n\n')}\n` : '';
}

/** Sposta nei campi del modulo le direttive che si possono riscrivere senza cambiarne l'effetto. */
function fill(block: Block, body: string[]): Block {
  const rest: string[] = [];
  // un Include va letto al suo posto: se c'è, l'ordine delle righe non si tocca
  const keepAll = block.kind !== 'host' || body.some((l) => splitLine(l)?.key.toLowerCase() === 'include');
  /** Parole chiave che devono restare tra le altre righe: se la prima occorrenza ci è rimasta, anche le successive. */
  const stay = new Set<string>();
  for (const raw of body) {
    const line = keepAll ? null : splitLine(raw);
    if (!line) {
      rest.push(raw);
      continue;
    }
    const key = line.key.toLowerCase();
    if (!stay.has(key) && !line.inline && !line.quoteError && take(block, key, line.value)) continue;
    stay.add(key);
    rest.push(raw);
  }
  block.extra = rest.join('\n');
  return block;
}

function take(b: Block, key: string, value: string): boolean {
  const args = tokens(value);
  const forward = FORWARD_TYPES.find((t) => t.toLowerCase() === key);
  if (forward) {
    const max = forward === 'DynamicForward' ? 1 : 2;
    if (b.forwards.length >= MAX_FORWARDS || args.length < 1 || args.length > max || value.includes('"')) return false;
    b.forwards.push({ type: forward, listen: args[0], dest: args[1] ?? '' });
    return true;
  }
  if (args.length !== 1) return false;
  const [v] = args;
  if (key === 'identitiesonly' || key === 'forwardagent') {
    const field = key === 'identitiesonly' ? 'identitiesOnly' : 'forwardAgent';
    if (v !== 'yes' || b[field]) return false;
    b[field] = true;
    return true;
  }
  const field = ({ hostname: 'hostName', user: 'user', port: 'port', identityfile: 'identityFile', proxyjump: 'proxyJump' } as const)[key];
  if (!field || b[field]) return false;
  b[field] = v;
  return true;
}

/** Legge un file di configurazione. `truncated` se supera i limiti (il resto viene ignorato). */
export function parseConfig(text: string): { blocks: Block[]; truncated: boolean } {
  let truncated = text.length > MAX_INPUT;
  const blocks: Block[] = [];
  let block = emptyBlock('global');
  let body: string[] = [];
  let pending: string[] = [];
  const close = () => {
    if (block.kind !== 'global' || body.length || block.comment) blocks.push(fill(block, body));
  };
  for (const raw of text.slice(0, MAX_INPUT).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      pending.push(line);
      continue;
    }
    const split = splitLine(line);
    const key = split?.key.toLowerCase();
    if (split && (key === 'host' || key === 'match') && split.value) {
      close();
      if (blocks.length >= MAX_BLOCKS) {
        truncated = true;
        return { blocks, truncated };
      }
      block = emptyBlock(key);
      block.patterns = split.value;
      // il commento in fondo alla riga di Host passa sopra il blocco
      if (split.inline) pending.push(line.slice(line.indexOf('#', line.indexOf(split.value) + split.value.length)));
      block.comment = pending.join('\n');
      body = [];
    } else {
      body.push(...pending, line);
    }
    pending = [];
  }
  body.push(...pending);
  close();
  return { blocks, truncated };
}

/** Confronto con `*` e `?` senza espressioni regolari (niente ritorni all'indietro esponenziali). */
export function wildcard(pattern: string, text: string): boolean {
  let p = 0;
  let t = 0;
  let star = -1;
  let mark = 0;
  while (t < text.length) {
    if (pattern[p] === '*') {
      star = p++;
      mark = t;
    } else if (pattern[p] === '?' || pattern[p] === text[t]) {
      p++;
      t++;
    } else if (star >= 0) {
      p = star + 1;
      t = ++mark;
    } else return false;
  }
  while (pattern[p] === '*') p++;
  return p === pattern.length;
}

const patternList = (patterns: string): string[] => tokens(patterns).filter(Boolean);

/** Un nome corrisponde a un `Host` se combacia con un modello e con nessuno di quelli negati (`!`). */
export function hostMatches(patterns: string, name: string): boolean {
  const list = patternList(patterns);
  return !list.some((p) => p.startsWith('!') && wildcard(p.slice(1), name)) && list.some((p) => !p.startsWith('!') && wildcard(p, name));
}

export interface Issue {
  level: 'error' | 'warn';
  code: string;
  /** Posizione del blocco nel modulo; -1 per le impostazioni comuni. */
  block: number;
  params?: Record<string, string>;
}

const PORT_RE = /^(?:[1-9]\d{0,3}|[1-5]\d{4}|6[0-4]\d{3}|65[0-4]\d{2}|655[0-2]\d|6553[0-5])$/;

/** `[indirizzo:]porta`, `[ipv6]:porta` o percorso di un socket. */
export function isListen(value: string, allowZero = false): boolean {
  if (value.includes('/')) return !/\s/.test(value);
  const m = /^(?:(?:\[[0-9A-Fa-f:.%a-z]+\]|[^\s:[\]]*):)?(\d+)$/.exec(value);
  return !!m && (PORT_RE.test(m[1]) || (allowZero && m[1] === '0'));
}

/** `host:porta`, `[ipv6]:porta` o percorso di un socket. */
export function isDestination(value: string): boolean {
  if (value.includes('/')) return !/\s/.test(value);
  const m = /^(?:\[[0-9A-Fa-f:.%a-z]+\]|[^\s:[\]]+):(\d+)$/.exec(value);
  return !!m && PORT_RE.test(m[1]);
}

export function check(blocks: readonly Block[], defaults: Defaults = NO_DEFAULTS): Issue[] {
  const issues: Issue[] = [];
  const list = emitted(blocks, defaults);
  const add = (level: Issue['level'], code: string, block: number, params?: Issue['params']) => issues.push({ level, code, block, params });

  // blocchi compilati ma senza nome: non finirebbero nel file
  blocks.forEach((b, i) => {
    if (b.kind !== 'global' && !b.patterns.trim() && directiveLines(b).length) add('error', 'noName', i);
    // un inoltro senza porta in ascolto non finirebbe nel file
    for (const f of b.forwards) if (!f.listen.trim() && f.dest.trim()) add('error', 'forward', i, { key: f.type, value: f.dest.trim().slice(0, 60) });
  });
  const interval = defaults.serverAliveInterval.trim();
  if (interval && !/^\d{1,5}$/.test(interval)) add('error', 'number', -1, { key: 'ServerAliveInterval' });

  /** Per ogni blocco: parola chiave in minuscolo → primo valore. */
  const settings = list.map(({ block, index }) => {
    const first = new Map<string, string>();
    for (const raw of directiveLines(block)) {
      if (raw.startsWith('#')) continue;
      const line = splitLine(raw);
      if (!line) {
        add('error', 'syntax', index, { line: raw.slice(0, 60) });
        continue;
      }
      const key = line.key.toLowerCase();
      const name = KEYWORDS.get(key) ?? line.key;
      if (key === 'host' || key === 'match') {
        add('error', 'nested', index, { key: line.key });
        continue;
      }
      if (line.quoteError) add('error', 'quote', index, { key: name });
      else if (!line.value) add('error', 'noValue', index, { key: name });
      if (DEPRECATED.has(key)) add('warn', 'deprecated', index, { key: line.key });
      else if (!KEYWORDS.has(key)) add('warn', 'unknown', index, { key: line.key });
      if (first.has(key) && !REPEATABLE.has(key)) add('warn', 'repeated', index, { key: name });
      if (!first.has(key)) first.set(key, line.value);

      const args = tokens(line.value);
      const value = (args[0] ?? '').toLowerCase();
      if (key === 'port' && line.value && !PORT_RE.test(args.join(' '))) add('error', 'port', index);
      if ((key === 'hostname' || key === 'proxyjump') && args.length > 1) add('error', 'spaces', index, { key: name });
      if (key === 'localforward' || key === 'remoteforward' || key === 'dynamicforward') {
        const remote = key === 'remoteforward';
        const sizes = key === 'localforward' ? [2] : remote ? [1, 2] : [1];
        if (!sizes.includes(args.length) || !isListen(args[0] ?? '', remote) || (args.length === 2 && !isDestination(args[1])))
          add('error', 'forward', index, { key: name, value: line.value.slice(0, 60) });
        else {
          const port = Number(/(\d+)$/.exec(args[0])?.[1]);
          if (!remote && !args[0].includes('/') && port < 1024) add('warn', 'lowPort', index, { port: String(port) });
        }
      }
      if (key === 'stricthostkeychecking' && (value === 'no' || value === 'off')) add('warn', 'noHostCheck', index);
      if (key === 'userknownhostsfile' && value === '/dev/null') add('warn', 'noKnownHosts', index);
      if (key === 'identityfile' && value.endsWith('.pub') && !/^\s*IdentitiesOnly[\s=]+yes/im.test(directiveLines(block).join('\n')))
        add('warn', 'pubKey', index);
      if (key === 'forwardagent' && value !== 'no') add('warn', block.patterns.trim() === '*' || block.kind === 'global' ? 'agentAll' : 'agent', index);
    }
    if (block.kind !== 'global' && !first.size) add('warn', 'emptyHost', index);
    if (first.has('proxyjump') && first.has('proxycommand')) add('warn', 'jumpCommand', index);
    return first;
  });

  const seen = new Set<string>();
  list.forEach(({ block, index }) => {
    if (block.kind !== 'host') return;
    for (const p of patternList(block.patterns)) {
      if (seen.has(p)) add('warn', 'duplicate', index, { name: p });
      seen.add(p);
    }
  });

  // vale il primo valore letto: un blocco generico precedente nasconde quello più specifico
  list.forEach(({ block, index }, j) => {
    if (block.kind !== 'host') return;
    const aliases = patternList(block.patterns).filter((p) => !/[*?!]/.test(p));
    const reported = new Set<string>();
    for (let i = 0; i < j; i++) {
      const before = list[i].block;
      const general = before.kind === 'global' || (before.kind === 'host' && /[*?]/.test(before.patterns));
      if (!general || (before.kind === 'host' && !aliases.some((a) => hostMatches(before.patterns, a)))) continue;
      for (const [key, value] of settings[i]) {
        const own = settings[j].get(key);
        if (own === undefined || own === value || REPEATABLE.has(key) || reported.has(key)) continue;
        reported.add(key);
        add('warn', 'shadowed', index, { key: KEYWORDS.get(key) ?? key, value: value.slice(0, 40) });
      }
    }
  });

  // salti che tornano su un host già attraversato
  const jumps = new Map<string, string[]>();
  list.forEach(({ block }, i) => {
    const jump = settings[i].get('proxyjump');
    if (block.kind !== 'host' || !jump || jump.toLowerCase() === 'none') return;
    const names = jump.split(',').map((hop) => hop.replace(/^ssh:\/\//, '').replace(/^[^@]*@/, '').replace(/:\d+$/, ''));
    for (const a of patternList(block.patterns)) if (!jumps.has(a)) jumps.set(a, names);
  });
  list.forEach(({ block, index }) => {
    if (block.kind !== 'host') return;
    const start = patternList(block.patterns).find((a) => jumps.has(a));
    if (!start) return;
    const queue = [...(jumps.get(start) as string[])];
    const visited = new Set<string>();
    while (queue.length) {
      const name = queue.pop() as string;
      if (name === start) {
        add('error', 'jumpLoop', index, { name: start });
        return;
      }
      if (visited.has(name)) continue;
      visited.add(name);
      queue.push(...(jumps.get(name) ?? []));
    }
  });
  return issues;
}

/** Primo alias usabile in un comando da terminale, o stringa vuota. */
export function commandAlias(block: Block): string {
  if (block.kind !== 'host') return '';
  return patternList(block.patterns).find((p) => /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(p)) ?? '';
}
