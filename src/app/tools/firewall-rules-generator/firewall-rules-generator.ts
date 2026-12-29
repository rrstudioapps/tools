// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Regole di firewall ufw, iptables/ip6tables (formato di iptables-restore) e nftables dagli stessi dati.
import { compressIpv6, formatIpv4, maskOf, maskOf6, parseIpv4Cidr, parseIpv6Cidr } from '../subnet-calculator/subnet';

export const MAX_RULES = 50;
export const MAX_COMMENT = 60;
/** Posti di «-m multiport»: un intervallo ne vale due. */
const MAX_PORT_SLOTS = 15;

export type Action = 'allow' | 'deny' | 'reject';
export type Direction = 'in' | 'out';
export type Proto = 'tcp' | 'udp' | 'both' | 'any';
export type InPolicy = 'deny' | 'reject' | 'allow';
export type OutPolicy = 'allow' | 'deny';

export const ACTIONS: readonly Action[] = ['allow', 'deny', 'reject'];
export const DIRECTIONS: readonly Direction[] = ['in', 'out'];
export const PROTOS: readonly Proto[] = ['tcp', 'udp', 'both', 'any'];
export const IN_POLICIES: readonly InPolicy[] = ['deny', 'reject', 'allow'];
export const OUT_POLICIES: readonly OutPolicy[] = ['allow', 'deny'];

export interface Rule {
  action: Action;
  dir: Direction;
  proto: Proto;
  ports: string;
  /** Sorgente per le regole in entrata, destinazione per quelle in uscita. */
  address: string;
  comment: string;
}

export interface Settings {
  inPolicy: InPolicy;
  outPolicy: OutPolicy;
  blockForward: boolean;
  ssh: boolean;
  sshPort: string;
  sshSource: string;
  sshLimit: boolean;
  ping: boolean;
  ufwReset: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  inPolicy: 'deny', outPolicy: 'allow', blockForward: false, ssh: true, sshPort: '22', sshSource: '', sshLimit: true, ping: true, ufwReset: false,
};

export const DEFAULT_RULES: readonly Rule[] = [{ action: 'allow', dir: 'in', proto: 'tcp', ports: '80,443', address: '', comment: 'web' }];

export type ErrorCode = 'sshPort' | 'sshSource' | 'ports' | 'address' | 'portsNeedProto' | 'empty' | 'sshBlocked' | 'tooMany';
export interface Issue {
  code: ErrorCode;
  /** Numero della regola (da 1); 0 per le impostazioni. */
  rule: number;
}

export type Warning = 'noSsh' | 'sshSource' | 'sshShadow' | 'outDeny' | 'allowAll' | 'reset' | 'forward' | 'pingUfw';

export interface Outputs {
  ufw: string;
  v4: string;
  v6: string;
  nft: string;
}
export type Target = keyof Outputs;
export const FILE_NAMES: Record<Target, string> = { ufw: 'firewall-ufw.sh', v4: 'rules.v4', v6: 'rules.v6', nft: 'nftables.conf' };

export type BuildResult = { ok: true; files: Outputs; warnings: Warning[] } | { ok: false; errors: Issue[] };

export type PortRange = readonly [number, number];

/** «80, 443, 6000-6010» → intervalli ordinati e fusi (nftables rifiuta quelli sovrapposti). null se non valido. */
export function parsePorts(s: string): PortRange[] | null {
  const parts = s.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > 100) return null;
  const list: [number, number][] = [];
  for (const p of parts) {
    const m = /^(\d{1,5})(?:\s*[-:]\s*(\d{1,5}))?$/.exec(p);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : Number(m[2]);
    if (a < 1 || b > 65535 || a > b) return null;
    list.push([a, b]);
  }
  list.sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [a, b] of list) {
    const last = out.at(-1);
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out.reduce((n, [a, b]) => n + (a === b ? 1 : 2), 0) > MAX_PORT_SLOTS ? null : out;
}

export interface Address {
  v6: boolean;
  text: string;
}

/** Indirizzo o rete IPv4/IPv6, riportata all'indirizzo di rete. */
export function parseAddress(s: string): Address | null {
  const t = s.trim();
  if (t.includes(':')) {
    const r = parseIpv6Cidr(t);
    if ('error' in r) return null;
    const net = compressIpv6(r.ip & maskOf6(r.prefix));
    return { v6: true, text: r.prefix === 128 ? net : `${net}/${r.prefix}` };
  }
  const r = parseIpv4Cidr(t);
  if ('error' in r) return null;
  const net = formatIpv4((r.ip & maskOf(r.prefix)) >>> 0);
  return { v6: false, text: r.prefix === 32 ? net : `${net}/${r.prefix}` };
}

/** Commento sicuro in shell, iptables-restore e nft: niente virgolette, apici, barre rovesce o caratteri di controllo. */
export function cleanComment(s: string): string {
  return s.replace(/["'\\`$\u0000-\u001f\u007f\u2028\u2029]/g, '').trim().slice(0, MAX_COMMENT);
}

interface Parsed {
  action: Action;
  dir: Direction;
  proto: Proto;
  ports: PortRange[];
  address: Address | null;
  comment: string;
}

interface Model {
  c: (typeof COMMENTS)['it' | 'en'];
  s: Settings;
  sshPort: number;
  sshSource: Address | null;
  rules: Parsed[];
}

export function build(s: Settings, rules: readonly Rule[], lang: 'it' | 'en' = 'it'): BuildResult {
  const errors: Issue[] = [];
  let sshPort = 0;
  let sshSource: Address | null = null;
  if (s.ssh) {
    sshPort = /^\s*\d{1,5}\s*$/.test(s.sshPort) ? Number(s.sshPort) : 0;
    if (sshPort < 1 || sshPort > 65535) errors.push({ code: 'sshPort', rule: 0 });
    if (s.sshSource.trim()) {
      sshSource = parseAddress(s.sshSource);
      if (!sshSource) errors.push({ code: 'sshSource', rule: 0 });
    }
  }
  if (rules.length > MAX_RULES) errors.push({ code: 'tooMany', rule: 0 });
  const parsed: Parsed[] = [];
  rules.slice(0, MAX_RULES).forEach((r, i) => {
    const rule = i + 1;
    const ports = r.ports.trim() ? parsePorts(r.ports) : [];
    const address = r.address.trim() ? parseAddress(r.address) : null;
    if (!ports) errors.push({ code: 'ports', rule });
    if (r.address.trim() && !address) errors.push({ code: 'address', rule });
    if (ports?.length && r.proto === 'any') errors.push({ code: 'portsNeedProto', rule });
    // senza porta, indirizzo né protocollo la regola varrebbe per tutto il traffico: la si imposta con la politica
    if (!r.ports.trim() && !r.address.trim() && r.proto === 'any') errors.push({ code: 'empty', rule });
    const rulePorts = ports ?? [];
    // «ufw» sostituisce la regola con la stessa corrispondenza: un «deny» così toglierebbe il permesso SSH
    if (r.action !== 'allow' && sameAsSsh(s, sshPort, sshSource, r.dir, r.proto, rulePorts, address)) errors.push({ code: 'sshBlocked', rule });
    parsed.push({ action: r.action, dir: r.dir, proto: r.proto, ports: rulePorts, address, comment: cleanComment(r.comment) });
  });
  if (errors.length) return { ok: false, errors };
  const model: Model = { s, sshPort, sshSource, rules: parsed, c: COMMENTS[lang] };
  return { ok: true, files: { ufw: ufw(model), v4: iptables(model, false), v6: iptables(model, true), nft: nft(model) }, warnings: warnings(model) };
}

/** La regola corrisponde esattamente al permesso SSH (stessa porta, stessa sorgente, TCP). */
function sameAsSsh(s: Settings, sshPort: number, sshSource: Address | null, dir: Direction, proto: Proto, ports: readonly PortRange[], address: Address | null): boolean {
  return (
    s.ssh && dir === 'in' && (proto === 'tcp' || proto === 'both') && ports.length === 1 && ports[0][0] === sshPort && ports[0][1] === sshPort && address?.text === sshSource?.text
  );
}

function warnings({ s, sshPort, sshSource, rules }: Model): Warning[] {
  const out: Warning[] = [];
  if (!s.ssh) out.push('noSsh');
  if (sshSource) out.push('sshSource');
  if (
    s.ssh &&
    rules.some((r) => r.dir === 'in' && r.action !== 'allow' && r.proto !== 'udp' && (r.ports.length === 0 || r.ports.some(([a, b]) => sshPort >= a && sshPort <= b)))
  ) {
    out.push('sshShadow');
  }
  if (s.outPolicy === 'deny') out.push('outDeny');
  if (s.inPolicy === 'allow') out.push('allowAll');
  if (s.ufwReset) out.push('reset');
  if (s.blockForward) out.push('forward');
  if (!s.ping) out.push('pingUfw');
  return out;
}

const HEAD = '# rrstudio Tools';

/** Commenti scritti negli script: sono avvisi di sicurezza, seguono la lingua della pagina. */
const COMMENTS = {
  it: {
    docker: '# Docker: le porte pubblicate dei container aggirano queste regole in entrata (usa la catena DOCKER-USER o pubblica su 127.0.0.1).',
    ufwHead: 'Controlla che in /etc/default/ufw ci sia IPV6=yes.',
    reset: '# cancella TUTTE le regole esistenti (e disattiva ufw finché non lo riattivi)',
    sshFirst: '# SSH prima di tutto il resto',
    ping: "# ufw accetta il ping in /etc/ufw/before.rules (e before6.rules): per rifiutarlo cambia lì la riga «echo-request»",
    confirm: '# chiede conferma: tieni aperta la sessione SSH attuale e provane una seconda',
    apply: "Con ritorno automatico se perdi l'accesso:",
    replaces: '# Attenzione: il caricamento sostituisce tutta la tabella filter, comprese le catene di Docker (riavvialo dopo).',
    nftCheck: 'Prima controlla la sintassi:',
    nftTable: "# Sostituisce solo la tabella «inet rrfilter»: le altre (anche quelle di Docker) restano, e un loro «drop» vale comunque.",
  },
  en: {
    docker: '# Docker: published container ports bypass these incoming rules (use the DOCKER-USER chain or publish on 127.0.0.1).',
    ufwHead: 'Check that /etc/default/ufw has IPV6=yes.',
    reset: '# deletes ALL existing rules (and disables ufw until you enable it again)',
    sshFirst: '# SSH before everything else',
    ping: '# ufw accepts ping in /etc/ufw/before.rules (and before6.rules): to refuse it change the "echo-request" line there',
    confirm: '# asks for confirmation: keep the current SSH session open and try a second one',
    apply: 'With automatic rollback if you lose access:',
    replaces: '# Warning: loading this replaces the whole filter table, Docker chains included (restart Docker afterwards).',
    nftCheck: 'Check the syntax first:',
    nftTable: '# Replaces only the "inet rrfilter" table: the others (Docker ones too) stay, and a "drop" in them still applies.',
  },
} as const;

/** Protocolli da scrivere uno per uno. */
const each = (p: Proto): ('tcp' | 'udp' | null)[] => (p === 'both' ? ['tcp', 'udp'] : p === 'any' ? [null] : [p]);

// ---------- ufw ----------

function ufwRule(verb: string, dir: Direction, proto: 'tcp' | 'udp' | null, address: Address | null, ports: string, comment: string): string {
  const where = address?.text ?? 'any';
  const parts = ['ufw', verb, dir];
  if (proto) parts.push('proto', proto);
  parts.push(...(dir === 'in' ? ['from', where, 'to', 'any'] : ['from', 'any', 'to', where]));
  if (ports) parts.push('port', ports);
  if (comment) parts.push('comment', `'${comment}'`);
  return parts.join(' ');
}

function ufw({ s, sshPort, sshSource, rules, c }: Model): string {
  const lines = ['#!/bin/sh', `${HEAD} - ufw. ${c.ufwHead}`, c.docker, 'set -eu', ''];
  if (s.ufwReset) lines.push(c.reset, 'ufw --force reset', '');
  // SSH per primo: se ufw è già attivo, la politica «deny» vale subito
  if (s.ssh) lines.push(c.sshFirst, ufwRule(s.sshLimit ? 'limit' : 'allow', 'in', 'tcp', sshSource, String(sshPort), 'SSH'), '');
  for (const r of rules) {
    const ports = r.ports.map(([a, b]) => (a === b ? `${a}` : `${a}:${b}`)).join(',');
    // una porta sola senza protocollo vale già per TCP e UDP; liste e intervalli vogliono il protocollo
    const single = r.ports.length === 1 && r.ports[0][0] === r.ports[0][1];
    let protos = r.proto === 'both' && single ? [null] : each(r.proto);
    // riscritta, sostituirebbe la regola SSH (togliendo il limite ai tentativi): resta solo l'eventuale UDP
    if (sameAsSsh(s, sshPort, sshSource, r.dir, r.proto, r.ports, r.address)) protos = r.proto === 'both' ? ['udp'] : [];
    for (const proto of protos) lines.push(ufwRule(r.action, r.dir, proto, r.address, ports, r.comment));
  }
  lines.push('', `ufw default ${s.inPolicy} incoming`, `ufw default ${s.outPolicy} outgoing`);
  if (s.blockForward) lines.push('ufw default deny routed');
  if (!s.ping) lines.push(c.ping);
  lines.push('', c.confirm, 'ufw enable', 'ufw status verbose');
  return lines.join('\n') + '\n';
}

// ---------- iptables ----------

const TARGETS: Record<Action, string> = { allow: 'ACCEPT', deny: 'DROP', reject: 'REJECT' };
/** ICMPv6 indispensabili: errori (1-4) e scoperta di router e vicini (133-136). */
const ICMP6_TYPES = [1, 2, 3, 4, 133, 134, 135, 136];

function iptablesRule(chain: string, r: Parsed, proto: 'tcp' | 'udp' | null): string {
  const parts = ['-A', chain];
  if (r.address) parts.push(r.dir === 'in' ? '-s' : '-d', r.address.text);
  if (proto) parts.push('-p', proto);
  if (r.ports.length) {
    const list = r.ports.map(([a, b]) => (a === b ? `${a}` : `${a}:${b}`)).join(',');
    if (r.ports.length === 1) parts.push('-m', proto!, '--dport', list);
    else parts.push('-m', 'multiport', '--dports', list);
  }
  if (r.comment) parts.push('-m', 'comment', '--comment', `"${r.comment}"`);
  parts.push('-j', TARGETS[r.action]);
  return parts.join(' ');
}

function iptables({ s, sshPort, sshSource, rules, c }: Model, v6: boolean): string {
  const restore = v6 ? 'ip6tables' : 'iptables';
  const lines = [
    `${HEAD} - ${restore}. ${c.apply} ${restore}-apply -t 30 ${v6 ? 'rules.v6' : 'rules.v4'}`,
    c.replaces,
    c.docker,
    '*filter',
    `:INPUT ${s.inPolicy === 'allow' ? 'ACCEPT' : 'DROP'} [0:0]`,
    `:FORWARD ${s.blockForward ? 'DROP' : 'ACCEPT'} [0:0]`,
    `:OUTPUT ${s.outPolicy === 'allow' ? 'ACCEPT' : 'DROP'} [0:0]`,
    '-A INPUT -i lo -j ACCEPT',
    '-A INPUT -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT',
    '-A INPUT -m conntrack --ctstate INVALID -j DROP',
  ];
  if (v6) {
    for (const t of ICMP6_TYPES) lines.push(`-A INPUT -p ipv6-icmp -m icmp6 --icmpv6-type ${t} -j ACCEPT`);
    lines.push('-A INPUT -s fe80::/10 -p udp -m udp --dport 546 -j ACCEPT');
  }
  if (s.ping) lines.push(v6 ? '-A INPUT -p ipv6-icmp -m icmp6 --icmpv6-type 128 -j ACCEPT' : '-A INPUT -p icmp -m icmp --icmp-type 8 -j ACCEPT');
  else if (s.inPolicy === 'allow') lines.push(v6 ? '-A INPUT -p ipv6-icmp -m icmp6 --icmpv6-type 128 -j DROP' : '-A INPUT -p icmp -m icmp --icmp-type 8 -j DROP');
  if (s.ssh && (!sshSource || sshSource.v6 === v6)) {
    const match = `-A INPUT${sshSource ? ' -s ' + sshSource.text : ''} -p tcp -m tcp --dport ${sshPort} -m conntrack --ctstate NEW`;
    // come «ufw limit»: scarta chi apre 6 connessioni in 30 secondi
    if (s.sshLimit) lines.push(`${match} -m recent --set --name SSH`, `${match} -m recent --update --seconds 30 --hitcount 6 --name SSH -j DROP`);
    lines.push(`${match} -j ACCEPT`);
  }
  const mine = rules.filter((r) => !r.address || r.address.v6 === v6);
  const chainRules = (dir: Direction, chain: string) => mine.filter((r) => r.dir === dir).flatMap((r) => each(r.proto).map((p) => iptablesRule(chain, r, p)));
  lines.push(...chainRules('in', 'INPUT'));
  if (s.inPolicy === 'reject') lines.push('-A INPUT -j REJECT');
  const out = chainRules('out', 'OUTPUT');
  if (s.outPolicy === 'deny' || out.length) {
    lines.push('-A OUTPUT -o lo -j ACCEPT', '-A OUTPUT -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT');
    if (v6) for (const t of ICMP6_TYPES) lines.push(`-A OUTPUT -p ipv6-icmp -m icmp6 --icmpv6-type ${t} -j ACCEPT`);
    lines.push(...out);
  }
  lines.push('COMMIT');
  return lines.join('\n') + '\n';
}

// ---------- nftables ----------

const VERDICTS: Record<Action, string> = { allow: 'accept', deny: 'drop', reject: 'reject' };
const ICMP6_NAMES =
  'destination-unreachable, packet-too-big, time-exceeded, parameter-problem, nd-router-solicit, nd-router-advert, nd-neighbor-solicit, nd-neighbor-advert';

const nftAddress = (a: Address, field: 'saddr' | 'daddr') => `${a.v6 ? 'ip6' : 'ip'} ${field} ${a.text}`;

function nftRule(r: Parsed): string {
  const parts: string[] = [];
  if (r.address) parts.push(nftAddress(r.address, r.dir === 'in' ? 'saddr' : 'daddr'));
  const list = r.ports.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ');
  const ports = r.ports.length === 1 ? list : `{ ${list} }`;
  if (r.proto === 'both') parts.push(r.ports.length ? `meta l4proto { tcp, udp } th dport ${ports}` : 'meta l4proto { tcp, udp }');
  else if (r.proto !== 'any') parts.push(r.ports.length ? `${r.proto} dport ${ports}` : `meta l4proto ${r.proto}`);
  parts.push(VERDICTS[r.action]);
  if (r.comment) parts.push(`comment "${r.comment}"`);
  return parts.join(' ');
}

function nft({ s, sshPort, sshSource, rules, c }: Model): string {
  const input = ['iifname "lo" accept', 'ct state established,related accept', 'ct state invalid drop', `icmpv6 type { ${ICMP6_NAMES} } accept`, 'ip6 saddr fe80::/10 udp dport 546 accept'];
  if (s.ping) input.push('icmp type echo-request accept', 'icmpv6 type echo-request accept');
  else if (s.inPolicy === 'allow') input.push('icmp type echo-request drop', 'icmpv6 type echo-request drop');
  const sets: string[] = [];
  if (s.ssh) {
    const match = `${sshSource ? nftAddress(sshSource, 'saddr') + ' ' : ''}tcp dport ${sshPort} ct state new`;
    if (s.sshLimit) {
      // un contatore per indirizzo: oltre il limite le nuove connessioni si scartano
      for (const v6 of [false, true]) {
        if (sshSource && sshSource.v6 !== v6) continue;
        const name = v6 ? 'ssh6' : 'ssh4';
        sets.push(`  set ${name} {`, `    type ${v6 ? 'ipv6_addr' : 'ipv4_addr'}`, '    size 65535', '    flags dynamic, timeout', '    timeout 1m', '  }');
        input.push(`${match} update @${name} { ${v6 ? 'ip6' : 'ip'} saddr limit rate over 12/minute burst 6 packets } drop`);
      }
    }
    input.push(`${match} accept comment "SSH"`);
  }
  input.push(...rules.filter((r) => r.dir === 'in').map(nftRule));
  if (s.inPolicy === 'reject') input.push('reject');
  const mine = rules.filter((r) => r.dir === 'out').map(nftRule);
  const output = s.outPolicy === 'deny' || mine.length ? ['oifname "lo" accept', 'ct state established,related accept', `icmpv6 type { ${ICMP6_NAMES} } accept`, ...mine] : [];
  const chain = (name: string, policy: string, body: string[]) => [
    `  chain ${name} {`,
    `    type filter hook ${name} priority filter; policy ${policy};`,
    ...body.map((l) => '    ' + l),
    '  }',
  ];
  return (
    [
      '#!/usr/sbin/nft -f',
      `${HEAD} - nftables. ${c.nftCheck} nft -c -f nftables.conf`,
      c.nftTable,
      c.docker,
      '',
      'table inet rrfilter',
      'delete table inet rrfilter',
      '',
      'table inet rrfilter {',
      ...sets,
      ...chain('input', s.inPolicy === 'allow' ? 'accept' : 'drop', input),
      ...chain('forward', s.blockForward ? 'drop' : 'accept', []),
      ...chain('output', s.outPolicy === 'allow' ? 'accept' : 'drop', output),
      '}',
    ].join('\n') + '\n'
  );
}

// ---------- link condivisibile ----------

/** Una regola in una riga; il commento, che può contenere «|», sta in fondo. */
export function encodeRule(r: Rule): string {
  return [r.action, r.dir, r.proto, r.ports.replaceAll('|', ''), r.address.replaceAll('|', ''), r.comment].join('|');
}

export function decodeRule(line: string): Rule | null {
  const [action, dir, proto, ports, address, ...comment] = line.split('|');
  if (address === undefined || !(ACTIONS as readonly string[]).includes(action) || !(DIRECTIONS as readonly string[]).includes(dir) || !(PROTOS as readonly string[]).includes(proto)) {
    return null;
  }
  return { action: action as Action, dir: dir as Direction, proto: proto as Proto, ports, address, comment: comment.join('|') };
}
