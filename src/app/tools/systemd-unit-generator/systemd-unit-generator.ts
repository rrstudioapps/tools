// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Generatore di unità systemd (.service e .timer): logica pura.
// Riferimenti: systemd.service(5), systemd.exec(5), systemd.timer(5), systemd.time(7).

export const SCOPES = ['system', 'user'] as const;
export const SERVICE_TYPES = ['simple', 'exec', 'forking', 'oneshot', 'notify'] as const;
export const RESTARTS = ['no', 'on-failure', 'always'] as const;
export const PROTECT_SYSTEM = ['no', 'true', 'full', 'strict'] as const;
export const PROTECT_HOME = ['no', 'true', 'read-only', 'tmpfs'] as const;
export const SCHEDULES = ['calendar', 'interval'] as const;
/** Opzioni di sicurezza a interruttore, nell'ordine in cui finiscono nel file. */
export const HARDENING = [
  'NoNewPrivileges',
  'PrivateTmp',
  'PrivateDevices',
  'ProtectKernelTunables',
  'ProtectKernelModules',
  'ProtectControlGroups',
  'RestrictSUIDSGID',
  'RestrictNamespaces',
  'LockPersonality',
  'MemoryDenyWriteExecute',
] as const;
export const CAPABILITIES = ['keep', 'none', 'bind'] as const;
export const MAX_FIELD = 2000;

export type Scope = (typeof SCOPES)[number];
export type ServiceType = (typeof SERVICE_TYPES)[number];
export type Restart = (typeof RESTARTS)[number];
export type ProtectSystem = (typeof PROTECT_SYSTEM)[number];
export type ProtectHome = (typeof PROTECT_HOME)[number];
export type Schedule = (typeof SCHEDULES)[number];
export type Hardening = (typeof HARDENING)[number];
export type Capabilities = (typeof CAPABILITIES)[number];

export interface UnitConfig {
  scope: Scope;
  name: string;
  description: string;
  type: ServiceType;
  /** Una riga per comando; più righe solo con Type=oneshot. */
  execStart: string;
  execStartPre: string;
  execReload: string;
  pidFile: string;
  remainAfterExit: boolean;
  workingDirectory: string;
  user: string;
  group: string;
  /** Righe CHIAVE=valore. */
  environment: string;
  environmentFile: string;
  restart: Restart;
  restartSec: string;
  timeoutStopSec: string;
  waitNetwork: boolean;
  hardening: Hardening[];
  protectSystem: ProtectSystem;
  protectHome: ProtectHome;
  readWritePaths: string;
  capabilities: Capabilities;
  memoryMax: string;
  cpuQuota: string;
  limitNofile: string;
  timer: boolean;
  schedule: Schedule;
  onCalendar: string;
  persistent: boolean;
  onBootSec: string;
  onUnitActiveSec: string;
  randomizedDelaySec: string;
}

export const DEFAULT_CONFIG: UnitConfig = {
  scope: 'system', name: '', description: '', type: 'simple', execStart: '', execStartPre: '', execReload: '', pidFile: '',
  remainAfterExit: false, workingDirectory: '', user: '', group: '', environment: '', environmentFile: '', restart: 'on-failure',
  restartSec: '5s', timeoutStopSec: '', waitNetwork: false, hardening: ['NoNewPrivileges', 'PrivateTmp'], protectSystem: 'full',
  protectHome: 'no', readWritePaths: '', capabilities: 'keep', memoryMax: '', cpuQuota: '', limitNofile: '', timer: false,
  schedule: 'calendar', onCalendar: 'daily', persistent: true, onBootSec: '5min', onUnitActiveSec: '1h', randomizedDelaySec: '',
};

export interface Issue {
  level: 'error' | 'warn';
  code: string;
  params?: Record<string, string | number>;
}

export interface UnitResult {
  issues: Issue[];
  /** Nome senza suffisso. */
  name: string;
  service: string;
  timer: string;
  commands: string;
  /** Direttive presenti nei file, senza ripetizioni (per le spiegazioni). */
  directives: string[];
}

const SPAN_UNIT = '(?:usec|us|msec|ms|seconds|second|sec|s|minutes|minute|min|months|month|M|m|hours|hour|hr|h|days|day|d|weeks|week|w|years|year|y)';
// dopo ogni numero serve un'unità, uno spazio o la fine: così le cifre non si possono spezzare in più modi (ritorni esponenziali)
const SPAN_RE = new RegExp(`^(?:\\d+(?:\\.\\d+)?(?:\\s*${SPAN_UNIT}\\s*|\\s+|$))+$`);

/** Durata come in systemd.time(7): «30», «5s», «1h 30min». */
export function isTimeSpan(value: string): boolean {
  return value.length <= 100 && SPAN_RE.test(value.trim());
}

const DOW = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)';
const DOW_RE = new RegExp(`^${DOW}(?:(?:\\.\\.|-)${DOW})?(?:,${DOW}(?:(?:\\.\\.|-)${DOW})?)*,?$`, 'i');
const SHORTHANDS = ['minutely', 'hourly', 'daily', 'monthly', 'weekly', 'yearly', 'annually', 'quarterly', 'semiannually'];

/** Componente di un'espressione di calendario: «*», valori, elenchi, intervalli «a..b» e passi «/n». */
function validComponent(text: string, min: number, max: number, fraction = false): boolean {
  const num = fraction ? '\\d+(?:\\.\\d+)?' : '\\d+';
  const item = new RegExp(`^(\\*|${num})(?:\\.\\.(${num}))?(?:/(${num}))?$`);
  return text.split(',').every((part) => {
    const m = item.exec(part);
    if (!m) return false;
    const [, from, to, step] = m;
    if (step !== undefined && !(Number(step) > 0)) return false;
    if (from === '*') return to === undefined;
    const a = Number(from);
    if (a < min || a >= max + 1) return false;
    return to === undefined || (Number(to) >= a && Number(to) < max + 1);
  });
}

function validDate(text: string): boolean {
  // «~» conta i giorni dalla fine del mese
  const parts = text.replace('~', '-').split('-');
  if (parts.length < 2 || parts.length > 3) return false;
  const [day, month, year] = [...parts].reverse();
  // anche l’anno a due cifre è ammesso
  return (year === undefined || validComponent(year, 0, 2199)) && validComponent(month, 1, 12) && validComponent(day, 1, 31);
}

function validTime(text: string): boolean {
  const parts = text.split(':');
  if (parts.length < 2 || parts.length > 3) return false;
  return validComponent(parts[0], 0, 23) && validComponent(parts[1], 0, 59) && (parts[2] === undefined || validComponent(parts[2], 0, 59, true));
}

/** Controllo della sintassi di OnCalendar (non calcola le date: per quello c'è `systemd-analyze calendar`). */
export function isCalendar(value: string): boolean {
  const tokens = value.trim().split(/\s+/);
  if (tokens.length === 0 || tokens[0] === '' || value.length > 200) return false;
  const last = tokens[tokens.length - 1];
  if (tokens.length > 1 && /^(?:UTC|[A-Z][A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/.test(last)) tokens.pop();
  if (tokens.length === 1 && SHORTHANDS.includes(tokens[0].toLowerCase())) return true;
  if (DOW_RE.test(tokens[0])) tokens.shift();
  if (tokens.length && !tokens[0].includes(':')) {
    if (!validDate(tokens.shift() as string)) return false;
  }
  if (tokens.length && !validTime(tokens.shift() as string)) return false;
  return tokens.length === 0;
}

const lines = (text: string): string[] => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
/** `%` introduce gli specificatori di systemd: nei testi letterali va raddoppiato. */
const percent = (text: string): string => text.replaceAll('%', '%%');

/** Riga di `Environment=`: tutto tra virgolette, con `\` e `"` protetti. */
export function quoteEnv(key: string, value: string): string {
  return `"${key}=${percent(value.replace(/\\/g, '\\\\').replace(/"/g, '\\"'))}"`;
}

/** Controlla una riga `Exec…=`: percorso del programma e costrutti da shell che systemd non interpreta. */
function checkExec(command: string, field: string, issues: Issue[]): void {
  const bare = command.replace(/^[-@:+!|]+/, '').trim();
  const program = bare.startsWith('"') || bare.startsWith("'") ? bare.slice(1) : bare;
  const first = program.split(/["'\s]/)[0];
  if (!first) issues.push({ level: 'error', code: 'execEmpty', params: { field } });
  else if (!first.startsWith('/') && first.includes('/')) issues.push({ level: 'error', code: 'execRelative', params: { field } });
  else if (!first.startsWith('/')) issues.push({ level: 'warn', code: 'execPath', params: { field, program: first } });
  const shell = /^(?:\/(?:usr\/)?bin\/)?(?:ba|da|z)?sh\s+-[a-z]*c\b/.test(bare);
  if (!shell && /(?:^|\s)(?:\|\|?|&&|>>?|<|2>&1|&)(?:\s|$)|\$\(|`/.test(bare)) issues.push({ level: 'warn', code: 'execShell', params: { field } });
  if (command.replaceAll('%%', '').includes('%')) issues.push({ level: 'warn', code: 'percent', params: { field } });
}

export function unitName(raw: string): string {
  return raw.trim().replace(/\.(service|timer)$/i, '');
}

export function buildUnits(cfg: UnitConfig): UnitResult {
  const issues: Issue[] = [];
  const error = (code: string, params?: Issue['params']) => issues.push({ level: 'error', code, params });
  const warn = (code: string, params?: Issue['params']) => issues.push({ level: 'warn', code, params });
  const directives = new Set<string>();
  const user = cfg.scope === 'user';
  const name = unitName(cfg.name);

  if (!name) error('nameEmpty');
  else if (!/^[A-Za-z0-9:_.-]+$/.test(name) || name.startsWith('.') || name.startsWith('-') || name.length > 200) error('nameChars');

  const single: [string, string][] = [
    ['Description', cfg.description], ['ExecStartPre', cfg.execStartPre], ['ExecReload', cfg.execReload], ['PIDFile', cfg.pidFile],
    ['WorkingDirectory', cfg.workingDirectory], ['User', cfg.user], ['Group', cfg.group], ['EnvironmentFile', cfg.environmentFile],
    ['ReadWritePaths', cfg.readWritePaths],
  ];
  for (const [field, value] of single) {
    if (/[\r\n]/.test(value)) error('newline', { field });
  }
  // una barra rovesciata a fine riga unisce la riga con la successiva
  for (const [field, value] of [...single, ['ExecStart', cfg.execStart], ['Environment', cfg.environment]] as [string, string][]) {
    if (lines(value).some((l) => l.endsWith('\\') && field !== 'Environment')) error('backslash', { field });
    if (value.length > MAX_FIELD) error('tooLong', { field, max: MAX_FIELD });
  }

  const starts = lines(cfg.execStart);
  if (starts.length === 0) error('execMissing');
  if (starts.length > 1 && cfg.type !== 'oneshot') error('execMany');
  for (const c of starts) checkExec(c, 'ExecStart', issues);
  const pre = cfg.execStartPre.trim();
  const reload = cfg.execReload.trim();
  if (pre) checkExec(pre, 'ExecStartPre', issues);
  if (reload) checkExec(reload, 'ExecReload', issues);

  const service: string[] = [];
  const add = (target: string[], key: string, value: string) => {
    target.push(`${key}=${value}`);
    directives.add(key);
  };

  // [Unit]
  const unit: string[] = [];
  const description = percent(cfg.description.trim() || name);
  add(unit, 'Description', description);
  if (cfg.waitNetwork) {
    if (user) warn('userNetwork');
    else {
      add(unit, 'Wants', 'network-online.target');
      add(unit, 'After', 'network-online.target');
    }
  }

  // [Service]
  add(service, 'Type', cfg.type);
  if (cfg.type === 'oneshot' && cfg.remainAfterExit) add(service, 'RemainAfterExit', 'yes');
  if (cfg.type === 'notify') warn('notify');
  const pid = cfg.pidFile.trim();
  if (cfg.type === 'forking') {
    if (!pid) warn('forkingPid');
    else if (!pid.startsWith('/')) error('absolute', { field: 'PIDFile' });
    else add(service, 'PIDFile', pid);
  }

  const account = cfg.user.trim();
  const group = cfg.group.trim();
  if (user) {
    if (account || group) warn('userAccount');
  } else {
    for (const [key, value] of [['User', account], ['Group', group]] as const) {
      if (!value) continue;
      if (!/^(?:[A-Za-z_][A-Za-z0-9_.-]*\$?|\d+)$/.test(value)) error('account', { field: key });
      else add(service, key, value);
    }
    if (!account) warn('root');
  }

  const dir = cfg.workingDirectory.trim();
  if (dir) {
    if (!dir.startsWith('/') && dir !== '~') error('absolute', { field: 'WorkingDirectory' });
    add(service, 'WorkingDirectory', dir);
  }

  const envFile = cfg.environmentFile.trim();
  if (envFile) {
    if (!envFile.replace(/^-/, '').startsWith('/')) error('absolute', { field: 'EnvironmentFile' });
    add(service, 'EnvironmentFile', envFile);
  }
  for (const line of lines(cfg.environment)) {
    const eq = line.indexOf('=');
    const key = eq > 0 ? line.slice(0, eq) : '';
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      error('env', { line: line.slice(0, 40) });
      continue;
    }
    add(service, 'Environment', quoteEnv(key, line.slice(eq + 1).replace(/^(["'])(.*)\1$/, '$2')));
    if (/PASS|SECRET|TOKEN|KEY/i.test(key)) warn('envSecret', { name: key });
  }

  if (pre) add(service, 'ExecStartPre', pre);
  for (const c of starts) add(service, 'ExecStart', c);
  if (reload) add(service, 'ExecReload', reload);

  if (cfg.restart !== 'no') {
    if (cfg.type === 'oneshot' && cfg.restart === 'always') error('oneshotAlways');
    add(service, 'Restart', cfg.restart);
    const sec = cfg.restartSec.trim();
    if (sec) {
      if (!isTimeSpan(sec)) error('span', { field: 'RestartSec' });
      add(service, 'RestartSec', sec);
    }
  }
  const stop = cfg.timeoutStopSec.trim();
  if (stop) {
    if (stop !== 'infinity' && !isTimeSpan(stop)) error('span', { field: 'TimeoutStopSec' });
    add(service, 'TimeoutStopSec', stop);
  }

  // risorse
  const memory = cfg.memoryMax.trim();
  if (memory) {
    if (!/^(?:\d+(?:\.\d+)?[KMGT]?|\d{1,3}%|infinity)$/.test(memory)) error('memory');
    add(service, 'MemoryMax', memory);
  }
  const cpu = cfg.cpuQuota.trim();
  if (cpu) {
    if (!/^[1-9]\d{0,5}%$/.test(cpu)) error('cpu');
    add(service, 'CPUQuota', cpu);
  }
  const files = cfg.limitNofile.trim();
  if (files) {
    if (!/^(?:\d+(?::\d+)?|infinity)$/.test(files)) error('nofile');
    add(service, 'LimitNOFILE', files);
  }

  // sicurezza
  for (const key of HARDENING) if (cfg.hardening.includes(key)) add(service, key, 'yes');
  if (cfg.hardening.includes('MemoryDenyWriteExecute')) warn('jit');
  if (cfg.protectSystem !== 'no') add(service, 'ProtectSystem', cfg.protectSystem);
  if (cfg.protectHome !== 'no') {
    add(service, 'ProtectHome', cfg.protectHome);
    const inHome = [dir, ...starts.map((s) => s.replace(/^[-@:+!|]+/, ''))].some((p) => /^\/(?:home|root)(?:\/|$)/.test(p));
    if (inHome && cfg.protectHome !== 'read-only') warn('protectHome');
  }
  const paths = cfg.readWritePaths.trim().split(/\s+/).filter(Boolean);
  if (paths.length) {
    if (!paths.every((p) => /^[-+]{0,2}\//.test(p))) error('absolute', { field: 'ReadWritePaths' });
    add(service, 'ReadWritePaths', paths.join(' '));
  } else if (cfg.protectSystem === 'strict') warn('strict');
  if (cfg.capabilities === 'none') add(service, 'CapabilityBoundingSet', '');
  if (cfg.capabilities === 'bind') {
    add(service, 'CapabilityBoundingSet', 'CAP_NET_BIND_SERVICE');
    add(service, 'AmbientCapabilities', 'CAP_NET_BIND_SERVICE');
  }
  if (user && (cfg.hardening.length || cfg.protectSystem !== 'no' || cfg.protectHome !== 'no')) warn('userHardening');

  const sections = [`[Unit]\n${unit.join('\n')}`, `[Service]\n${service.join('\n')}`];
  // con un timer il servizio non si abilita da solo: si abilita il timer
  if (!cfg.timer) {
    const target = user ? 'default.target' : 'multi-user.target';
    directives.add('WantedBy');
    sections.push(`[Install]\nWantedBy=${target}`);
  }

  let timer = '';
  if (cfg.timer) {
    if (cfg.type !== 'oneshot') warn('timerType');
    if (cfg.restart === 'always') warn('timerRestart');
    if (cfg.remainAfterExit && cfg.type === 'oneshot') warn('timerRemain');
    const body: string[] = [];
    if (cfg.schedule === 'calendar') {
      const cal = cfg.onCalendar.trim();
      if (!isCalendar(cal)) error('calendar');
      add(body, 'OnCalendar', cal);
      if (cfg.persistent) add(body, 'Persistent', 'true');
    } else {
      const boot = cfg.onBootSec.trim();
      const every = cfg.onUnitActiveSec.trim();
      if (!boot && !every) error('intervalEmpty');
      if (!boot && every) warn('intervalNoBoot');
      for (const [key, value] of [['OnBootSec', boot], ['OnUnitActiveSec', every]] as const) {
        if (!value) continue;
        if (!isTimeSpan(value)) error('span', { field: key });
        add(body, key, value);
      }
    }
    const delay = cfg.randomizedDelaySec.trim();
    if (delay) {
      if (!isTimeSpan(delay)) error('span', { field: 'RandomizedDelaySec' });
      add(body, 'RandomizedDelaySec', delay);
    }
    directives.add('WantedBy');
    timer = `[Unit]\nDescription=${description} (timer)\n\n[Timer]\n${body.join('\n')}\n\n[Install]\nWantedBy=timers.target\n`;
  }

  const ok = !issues.some((i) => i.level === 'error');
  return {
    issues,
    name,
    service: ok ? `${sections.join('\n\n')}\n` : '',
    timer: ok ? timer : '',
    commands: ok ? installCommands(cfg, name) : '',
    directives: ok ? [...directives] : [],
  };
}

/** Comandi per copiare, controllare e attivare le unità. Il nome è già validato (nessun carattere speciale per la shell). */
export function installCommands(cfg: UnitConfig, name: string): string {
  const user = cfg.scope === 'user';
  const ctl = user ? 'systemctl --user' : 'sudo systemctl';
  const dir = user ? '~/.config/systemd/user' : '/etc/systemd/system';
  const files = cfg.timer ? [`${name}.service`, `${name}.timer`] : [`${name}.service`];
  const target = cfg.timer ? `${name}.timer` : `${name}.service`;
  const out: string[] = [];
  if (user) out.push(`mkdir -p ${dir}`);
  out.push(`${user ? '' : 'sudo '}cp ${files.join(' ')} ${dir}/`);
  out.push(`systemd-analyze ${user ? '--user ' : ''}verify ${files.map((f) => `${dir}/${f}`).join(' ')}`);
  if (cfg.timer && cfg.schedule === 'calendar') out.push(`systemd-analyze calendar '${cfg.onCalendar.trim()}'`);
  out.push(`${ctl} daemon-reload`);
  out.push(`${ctl} enable --now ${target}`);
  if (cfg.timer) {
    out.push(`${ctl} start ${name}.service`);
    out.push(`${user ? 'systemctl --user' : 'systemctl'} list-timers ${name}.timer`);
  }
  out.push(`${user ? 'systemctl --user' : 'systemctl'} status ${name}.service`);
  out.push(`journalctl ${user ? '--user ' : ''}-u ${name}.service -e`);
  if (user) out.push('loginctl enable-linger "$USER"');
  return out.join('\n');
}
