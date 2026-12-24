// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Comandi OpenSSL per compito: logica pura. Nessuna password finisce mai sulla riga di comando: la chiede OpenSSL.

export const TASKS = ['key', 'csr', 'selfsigned', 'read', 'sclient', 'convert', 'match', 'fingerprint', 'encrypt'] as const;
export type Task = (typeof TASKS)[number];
export const KEY_TYPES = ['rsa', 'ec', 'ed25519'] as const;
export const RSA_BITS = ['2048', '3072', '4096'] as const;
export const CURVES = ['P-256', 'P-384', 'P-521'] as const;
export const DIGESTS = ['default', 'sha384', 'sha512'] as const;
export const READ_KINDS = ['cert', 'csr', 'key'] as const;
export const FORMATS = ['pem', 'der'] as const;
export const CONVERSIONS = ['pem2der', 'der2pem', 'pem2pfx', 'pfx2pem'] as const;
export const PFX_PARTS = ['all', 'certs', 'key'] as const;
export const STARTTLS = ['none', 'smtp', 'imap', 'pop3', 'ftp', 'ldap', 'postgres'] as const;
export const MATCH_KINDS = ['cert', 'csr'] as const;
export const FINGERPRINTS = ['sha256', 'sha1', 'sha512'] as const;
export const DIRECTIONS = ['encrypt', 'decrypt'] as const;

export interface OpensslConfig {
  task: Task;
  keyType: (typeof KEY_TYPES)[number];
  rsaBits: (typeof RSA_BITS)[number];
  curve: (typeof CURVES)[number];
  keyEncrypt: boolean;
  newKey: boolean;
  keyFile: string;
  csrFile: string;
  certFile: string;
  cn: string;
  org: string;
  unit: string;
  locality: string;
  state: string;
  country: string;
  email: string;
  san: string;
  days: string;
  digest: (typeof DIGESTS)[number];
  serverAuth: boolean;
  readKind: (typeof READ_KINDS)[number];
  readFile: string;
  format: (typeof FORMATS)[number];
  host: string;
  port: string;
  servername: string;
  starttls: (typeof STARTTLS)[number];
  showcerts: boolean;
  conversion: (typeof CONVERSIONS)[number];
  chainFile: string;
  pfxFile: string;
  pemFile: string;
  derFile: string;
  pfxPart: (typeof PFX_PARTS)[number];
  noKeyPassword: boolean;
  oldCompat: boolean;
  matchKind: (typeof MATCH_KINDS)[number];
  fingerprint: (typeof FINGERPRINTS)[number];
  direction: (typeof DIRECTIONS)[number];
  plainFile: string;
  cipherFile: string;
  iter: string;
}

export const DEFAULT_CONFIG: OpensslConfig = {
  task: 'key', keyType: 'rsa', rsaBits: '3072', curve: 'P-256', keyEncrypt: false, newKey: true, keyFile: 'key.pem', csrFile: 'request.csr',
  certFile: 'cert.pem', cn: 'example.com', org: '', unit: '', locality: '', state: '', country: '', email: '', san: 'example.com\nwww.example.com',
  days: '365', digest: 'default', serverAuth: true, readKind: 'cert', readFile: 'cert.pem', format: 'pem', host: 'example.com', port: '443',
  servername: '', starttls: 'none', showcerts: false, conversion: 'pem2der', chainFile: '', pfxFile: 'bundle.pfx', pemFile: 'bundle.pem',
  derFile: 'cert.der', pfxPart: 'all', noKeyPassword: false, oldCompat: false, matchKind: 'cert', fingerprint: 'sha256', direction: 'encrypt',
  plainFile: 'document.pdf', cipherFile: 'document.pdf.enc', iter: '600000',
};

export const MAX_SAN = 100;
const MAX_TEXT = 500;

export interface Issue {
  level: 'error' | 'warn';
  code: string;
  field?: keyof OpensslConfig;
  params?: Record<string, string | number>;
}
export interface Note {
  token: string;
  key: string;
}
export interface Command {
  /** Chiave del titolo mostrato sopra il comando. */
  title: string;
  line: string;
}
export interface OpensslResult {
  commands: Command[];
  notes: Note[];
  issues: Issue[];
}

/** Quoting POSIX: tra apici singoli tutto è letterale, l'apice stesso si chiude, si protegge e si riapre. */
export function quotePosix(arg: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`;
}

/** Un valore di `-subj`: `/` separa i campi, `+` unisce più valori, `\` protegge. */
export function escapeSubject(value: string): string {
  return value.replace(/[\\/+]/g, '\\$&');
}

export function isIpv4(text: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  return !!m && m.slice(1).every((p) => Number(p) <= 255 && String(Number(p)) === p);
}

export function isIpv6(text: string): boolean {
  if (!/^[0-9a-f:.]+$/i.test(text) || !text.includes(':')) return false;
  const halves = text.split('::');
  if (halves.length > 2) return false;
  const groups = halves.flatMap((h) => (h ? h.split(':') : []));
  let size = 0;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (/^[0-9a-f]{1,4}$/i.test(g)) size += 1;
    else if (i === groups.length - 1 && isIpv4(g)) size += 2;
    else return false;
  }
  return halves.length === 2 ? size < 8 : size === 8;
}

/** Nome DNS in ASCII (i domini con accenti vanno in punycode); `*` solo come prima etichetta intera. */
export function isDnsName(text: string, wildcard = false): boolean {
  const name = wildcard && text.startsWith('*.') ? text.slice(2) : text;
  if (!name || text.length > 253 || /^[\d.]+$/.test(name)) return false;
  return name.split('.').every((l) => /^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?$/i.test(l));
}

/** Nomi alternativi: uno per riga o separati da virgole, con prefisso facoltativo DNS:, IP:, email:, URI:. */
export function parseSan(text: string): { entries: string[]; bad: string[] } {
  const entries: string[] = [];
  const bad: string[] = [];
  for (const raw of text.split(/[\n,]/)) {
    const item = raw.trim();
    if (!item) continue;
    const m = /^(dns|ip|email|uri):\s*(.*)$/i.exec(item);
    const kind = m ? m[1].toLowerCase() : null;
    const value = m ? m[2] : item;
    let entry = '';
    if (kind === 'ip' || (!kind && (isIpv4(value) || isIpv6(value)))) entry = isIpv4(value) || isIpv6(value) ? `IP:${value}` : '';
    else if (kind === 'email' || (!kind && value.includes('@') && !value.includes('/'))) entry = /^[^\s@,]+@[^\s@,]+$/.test(value) ? `email:${value}` : '';
    else if (kind === 'uri' || (!kind && value.includes('://'))) entry = /^[a-z][a-z0-9+.-]*:[^\s,]+$/i.test(value) ? `URI:${value}` : '';
    else entry = isDnsName(value, true) ? `DNS:${value}` : '';
    if (!entry) bad.push(item);
    else if (!entries.includes(entry)) entries.push(entry);
  }
  return { entries, bad };
}

/** Un nome che inizia con «-» verrebbe preso per un'opzione. */
function asFile(name: string): string {
  return name.startsWith('-') ? `./${name}` : name;
}

export function buildCommands(cfg: OpensslConfig): OpensslResult {
  const issues: Issue[] = [];
  const notes: Note[] = [];
  const commands: Command[] = [];
  const error = (code: string, field: keyof OpensslConfig, params?: Issue['params']) => issues.push({ level: 'error', code, field, params });
  const warn = (code: string, params?: Issue['params']) => issues.push({ level: 'warn', code, params });
  const note = (token: string, key: string) => {
    if (!notes.some((n) => n.token === token)) notes.push({ token, key });
  };
  const used: (keyof OpensslConfig)[] = [];
  const file = (field: 'keyFile' | 'csrFile' | 'certFile' | 'readFile' | 'chainFile' | 'pfxFile' | 'pemFile' | 'derFile' | 'plainFile' | 'cipherFile'): string => {
    const v = cfg[field].trim();
    if (!v) error('empty', field);
    // eslint-disable-next-line no-control-regex
    else if (v.length > MAX_TEXT || /[\u0000-\u001f]/.test(v)) error('name', field);
    used.push(field);
    return asFile(v);
  };
  /** Compone la riga: ogni parte è [argomenti, chiave della spiegazione]. */
  const line = (title: string, parts: [string[], string?][]): void => {
    const out: string[] = [];
    for (const [args, key] of parts) {
      const text = args.map(quotePosix).join(' ');
      out.push(text);
      if (key) note(text, key);
    }
    commands.push({ title, line: out.join(' ') });
  };
  const protect = (title: string, path: string) => line(title, [[['chmod', '600', path], 'chmod']]);

  const keyOptions = (): [string[], string?][] => {
    const parts: [string[], string?][] = [];
    if (cfg.keyType === 'rsa') parts.push([['-newkey', `rsa:${cfg.rsaBits}`], 'newkeyRsa']);
    else if (cfg.keyType === 'ec') parts.push([['-newkey', 'ec', '-pkeyopt', `ec_paramgen_curve:${cfg.curve}`], 'newkeyEc']);
    else parts.push([['-newkey', 'ed25519'], 'newkeyEd']);
    return parts;
  };

  const subject = (): [string[], string?][] => {
    const fields: [string, keyof OpensslConfig][] = [
      ['C', 'country'], ['ST', 'state'], ['L', 'locality'], ['O', 'org'], ['OU', 'unit'], ['CN', 'cn'], ['emailAddress', 'email'],
    ];
    let subj = '';
    for (const [tag, field] of fields) {
      const v = String(cfg[field]).trim();
      if (!v) continue;
      // eslint-disable-next-line no-control-regex
      if (v.length > MAX_TEXT || /[\u0000-\u001f]/.test(v)) error('name', field);
      if (field === 'country' && !/^[A-Za-z]{2}$/.test(v)) error('country', field);
      if ((field === 'cn' || field === 'org' || field === 'unit') && [...v].length > 64) error('tooLong', field, { max: 64 });
      subj += `/${tag}=${escapeSubject(field === 'country' ? v.toUpperCase() : v)}`;
    }
    if (!subj) {
      warn('prompted');
      return [];
    }
    // eslint-disable-next-line no-control-regex
    const utf8: [string[], string?][] = /[^\u0000-\u007f]/.test(subj) ? [[['-utf8'], 'utf8']] : [];
    return [...utf8, [['-subj', subj], 'subj']];
  };

  const extensions = (): [string[], string?][] => {
    const san = parseSan(cfg.san);
    if (san.bad.length) error('san', 'san', { value: san.bad[0].slice(0, 80) });
    if (san.entries.length > MAX_SAN) error('manySan', 'san', { max: MAX_SAN });
    const parts: [string[], string?][] = [];
    const cn = cfg.cn.trim();
    if (!san.entries.length) warn('noSan');
    else {
      parts.push([['-addext', `subjectAltName=${san.entries.join(',')}`], 'san']);
      if (cn && isDnsName(cn, true) && !san.entries.some((e) => e.toLowerCase() === `dns:${cn.toLowerCase()}`)) warn('cnNotInSan', { cn });
    }
    if (cfg.serverAuth) parts.push([['-addext', 'extendedKeyUsage=serverAuth'], 'eku']);
    return parts;
  };

  const digestOption = (): [string[], string?][] => {
    if (cfg.digest === 'default' || cfg.keyType === 'ed25519') return [];
    return [[[`-${cfg.digest}`], 'digest']];
  };

  switch (cfg.task) {
    case 'key': {
      const out = file('keyFile');
      const algo: [string[], string?][] =
        cfg.keyType === 'rsa'
          ? [[['-algorithm', 'RSA'], 'algorithm'], [['-pkeyopt', `rsa_keygen_bits:${cfg.rsaBits}`], 'bits']]
          : cfg.keyType === 'ec'
            ? [[['-algorithm', 'EC'], 'algorithm'], [['-pkeyopt', `ec_paramgen_curve:${cfg.curve}`], 'curve']]
            : [[['-algorithm', 'ED25519'], 'algorithm']];
      line('genKey', [
        [['openssl', 'genpkey'], 'genpkey'],
        ...algo,
        ...(cfg.keyEncrypt ? [[['-aes-256-cbc'], 'aesKey'] as [string[], string]] : []),
        [['-out', out], 'out'],
      ]);
      protect('perms', out);
      line('pubKey', [[['openssl', 'pkey']], [['-in', out], 'in'], [['-pubout'], 'pubout']]);
      if (!cfg.keyEncrypt) warn('plainKey');
      break;
    }
    case 'csr':
    case 'selfsigned': {
      const self = cfg.task === 'selfsigned';
      const key = file('keyFile');
      const out = file(self ? 'certFile' : 'csrFile');
      const days = /^\d{1,5}$/.test(cfg.days.trim()) ? Number(cfg.days) : 0;
      if (self && (days < 1 || days > 36500)) error('days', 'days');
      line(self ? 'selfSigned' : 'csr', [
        [['openssl', 'req'], 'req'],
        ...(self ? [[['-x509'], 'x509'] as [string[], string], [['-days', String(days)], 'days'] as [string[], string]] : []),
        ...(cfg.newKey
          ? [
              ...keyOptions(),
              ...(cfg.keyEncrypt ? [] : [[['-nodes'], 'nodes'] as [string[], string]]),
              [['-keyout', key], 'keyout'] as [string[], string],
            ]
          : [[['-new'], 'new'] as [string[], string], [['-key', key], 'key'] as [string[], string]]),
        ...digestOption(),
        ...subject(),
        ...extensions(),
        [['-out', out], 'out'],
      ]);
      if (cfg.newKey) {
        protect('perms', key);
        if (!cfg.keyEncrypt) warn('plainKey');
      }
      line('check', self
        ? [[['openssl', 'x509']], [['-in', out], 'in'], [['-noout'], 'noout'], [['-text'], 'text']]
        : [[['openssl', 'req']], [['-in', out], 'in'], [['-noout'], 'noout'], [['-text'], 'text'], [['-verify'], 'verify']]);
      if (self) warn('untrusted');
      break;
    }
    case 'read': {
      const input = file('readFile');
      const der: [string[], string?][] = cfg.format === 'der' ? [[['-inform', 'DER'], 'inform']] : [];
      const tool = { cert: 'x509', csr: 'req', key: 'pkey' }[cfg.readKind];
      line('read', [
        [['openssl', tool], tool === 'x509' ? 'x509cmd' : tool === 'req' ? 'req' : 'pkey'],
        ...der,
        [['-in', input], 'in'],
        [['-noout'], 'noout'],
        ...(cfg.readKind === 'key' ? [[['-text_pub'], 'textPub'] as [string[], string]] : [[['-text'], 'text'] as [string[], string]]),
        ...(cfg.readKind === 'csr' ? [[['-verify'], 'verify'] as [string[], string]] : []),
      ]);
      if (cfg.readKind === 'cert') {
        line('summary', [
          [['openssl', 'x509']], ...der, [['-in', input], 'in'], [['-noout'], 'noout'],
          [['-subject', '-issuer', '-dates'], 'summary'], [['-ext', 'subjectAltName'], 'ext'],
        ]);
      }
      break;
    }
    case 'sclient': {
      let host = cfg.host.trim();
      if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
      const v6 = isIpv6(host);
      const ip = v6 || isIpv4(host);
      if (!ip && !isDnsName(host)) error('host', 'host');
      const port = /^\d{1,5}$/.test(cfg.port.trim()) ? Number(cfg.port) : 0;
      if (port < 1 || port > 65535) error('port', 'port');
      const sni = cfg.servername.trim() || (ip ? '' : host);
      if (sni && !isDnsName(sni)) error('host', 'servername');
      if (ip && !sni) warn('noSni');
      const parts: [string[], string?][] = [
        [['openssl', 's_client'], 'sclient'],
        [['-connect', `${v6 ? `[${host}]` : host}:${port}`], 'connect'],
        ...(sni ? [[['-servername', sni], 'servername'] as [string[], string]] : []),
        ...(sni ? [[['-verify_hostname', sni], 'verifyHost'] as [string[], string]] : []),
        ...(cfg.starttls !== 'none' ? [[['-starttls', cfg.starttls], 'starttls'] as [string[], string]] : []),
        ...(cfg.showcerts ? [[['-showcerts'], 'showcerts'] as [string[], string]] : []),
      ];
      line('connect', parts);
      commands[0].line += ' </dev/null';
      note('</dev/null', 'devnull');
      commands.push({
        title: 'dates',
        line: `${commands[0].line} 2>/dev/null | openssl x509 -noout -subject -issuer -dates -ext subjectAltName`,
      });
      break;
    }
    case 'convert': {
      if (cfg.conversion === 'pem2der' || cfg.conversion === 'der2pem') {
        const toDer = cfg.conversion === 'pem2der';
        const pem = file('certFile');
        const der = file('derFile');
        line('convert', [
          [['openssl', 'x509'], 'x509cmd'],
          ...(toDer ? [] : [[['-inform', 'DER'], 'inform'] as [string[], string]]),
          [['-in', toDer ? pem : der], 'in'],
          ...(toDer ? [[['-outform', 'DER'], 'outform'] as [string[], string]] : []),
          [['-out', toDer ? der : pem], 'out'],
        ]);
      } else if (cfg.conversion === 'pem2pfx') {
        const cert = file('certFile');
        const key = file('keyFile');
        const chain = cfg.chainFile.trim() ? file('chainFile') : '';
        const out = file('pfxFile');
        line('convert', [
          [['openssl', 'pkcs12', '-export'], 'pkcs12Export'],
          [['-inkey', key], 'inkey'],
          [['-in', cert], 'in'],
          ...(chain ? [[['-certfile', chain], 'certfile'] as [string[], string]] : []),
          ...(cfg.oldCompat ? [[['-certpbe', 'PBE-SHA1-3DES', '-keypbe', 'PBE-SHA1-3DES', '-macalg', 'sha1'], 'oldCompat'] as [string[], string]] : []),
          [['-out', out], 'out'],
        ]);
        if (cfg.oldCompat) warn('weakPfx');
      } else {
        const input = file('pfxFile');
        const out = file('pemFile');
        line('convert', [
          [['openssl', 'pkcs12'], 'pkcs12'],
          [['-in', input], 'in'],
          ...(cfg.pfxPart === 'certs' ? [[['-nokeys'], 'nokeys'] as [string[], string]] : []),
          ...(cfg.pfxPart === 'key' ? [[['-nocerts'], 'nocerts'] as [string[], string]] : []),
          ...(cfg.noKeyPassword && cfg.pfxPart !== 'certs' ? [[['-nodes'], 'nodesPfx'] as [string[], string]] : []),
          [['-out', out], 'out'],
        ]);
        if (cfg.pfxPart !== 'certs') {
          protect('perms', out);
          if (cfg.noKeyPassword) warn('plainKey');
        }
        warn('legacyPfx');
      }
      break;
    }
    case 'match': {
      const isCsr = cfg.matchKind === 'csr';
      const other = file(isCsr ? 'csrFile' : 'certFile');
      const key = file('keyFile');
      line(isCsr ? 'pubCsr' : 'pubCert', [
        [['openssl', isCsr ? 'req' : 'x509'], isCsr ? 'req' : 'x509cmd'], [['-in', other], 'in'], [['-noout'], 'noout'], [['-pubkey'], 'pubkey'],
      ]);
      line('pubFromKey', [[['openssl', 'pkey'], 'pkey'], [['-in', key], 'in'], [['-pubout'], 'pubout']]);
      for (const c of commands) c.line += ' | openssl sha256';
      note('| openssl sha256', 'sha256');
      break;
    }
    case 'fingerprint': {
      const cert = file('certFile');
      line('fingerprint', [
        [['openssl', 'x509'], 'x509cmd'],
        ...(cfg.format === 'der' ? [[['-inform', 'DER'], 'inform'] as [string[], string]] : []),
        [['-in', cert], 'in'], [['-noout'], 'noout'], [['-fingerprint'], 'fingerprint'], [[`-${cfg.fingerprint}`], 'fpDigest'],
      ]);
      if (cfg.fingerprint === 'sha1') warn('sha1');
      break;
    }
    case 'encrypt': {
      const decrypt = cfg.direction === 'decrypt';
      const plain = file('plainFile');
      const cipher = file('cipherFile');
      const iter = /^\d{1,8}$/.test(cfg.iter.trim()) ? Number(cfg.iter) : 0;
      if (iter < 1000 || iter > 10_000_000) error('iter', 'iter');
      else if (iter < 100_000) warn('lowIter');
      line(decrypt ? 'decrypt' : 'encrypt', [
        [['openssl', 'enc'], 'enc'],
        ...(decrypt ? [[['-d'], 'decrypt'] as [string[], string]] : []),
        [['-aes-256-cbc'], 'aes'],
        [['-pbkdf2'], 'pbkdf2'],
        [['-iter', String(iter)], 'iter'],
        [['-md', 'sha256'], 'md'],
        ...(decrypt ? [] : [[['-salt'], 'salt'] as [string[], string]]),
        [['-in', decrypt ? cipher : plain], 'in'],
        [['-out', decrypt ? plain : cipher], 'out'],
      ]);
      warn('noIntegrity');
      break;
    }
  }

  // due file con lo stesso nome: OpenSSL sovrascrive senza chiedere
  const value = (f: keyof OpensslConfig) => String(cfg[f]).trim();
  const names = used.map(value).filter(Boolean);
  const dup = used.find((f, i) => value(f) && names.indexOf(value(f)) !== i);
  if (dup) error('same', dup);
  if (['key', 'csr', 'selfsigned', 'convert', 'encrypt'].includes(cfg.task)) warn('overwrite');

  const failed = issues.some((i) => i.level === 'error');
  return { commands: failed ? [] : commands, notes: failed ? [] : notes, issues };
}
