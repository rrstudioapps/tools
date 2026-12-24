// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_CONFIG, buildUnits, isCalendar, isTimeSpan, quoteEnv, unitName, type UnitConfig } from './systemd-unit-generator';

const cfg = (patch: Partial<UnitConfig> = {}): UnitConfig => ({ ...DEFAULT_CONFIG, name: 'app', execStart: '/usr/bin/app', user: 'app', ...patch });
const codes = (patch: Partial<UnitConfig>) => buildUnits(cfg(patch)).issues.map((i) => i.code);

describe('systemd: durate e calendario (systemd.time)', () => {
  it('accetta gli esempi della documentazione', () => {
    for (const s of ['2 h', '2hours', '48hr', '1y 12month', '55s500ms', '300ms20s 5day', '30']) expect(isTimeSpan(s)).toBe(true);
    for (const c of [
      'Sat,Thu,Mon..Wed,Sat..Sun', 'Mon,Sun 12-*-* 2,1:23', 'Wed *-1', 'Wed..Wed,Wed *-1', 'Wed, 17:48', 'Wed..Sat,Tue 12-10-15 1:2:3',
      '*-*-7 0:0:0', '10-15', 'monday *-12-* 17:00', 'Mon,Fri *-*-3,1,2 *:30:45', '12,14,13,12:20,10,30', '12..14:10,20,30',
      'mon,fri *-1/2-1,3 *:30:45', '03-05 08:05:40', '05:40', 'Sat,Sun 12-05 08:05:40', '2003-03-05 05:40', '05:40:23.4200004/3.1700005',
      '2003-02..04-05', '2003-03-05 05:40 UTC', '*-02~01', 'Mon *-05~07/1', 'daily', 'daily UTC', 'weekly Europe/Rome', '*:2/3',
    ]) expect(isCalendar(c), c).toBe(true);
  });
  it('rifiuta valori fuori scala o malformati', () => {
    for (const s of ['', 'abc', '5 parsec', '-1s', `${'1'.repeat(90)}x`]) expect(isTimeSpan(s)).toBe(false);
    for (const c of ['', 'ogni giorno', '25:00', '12:60', '*-13-01', '*-01-32', '12', 'Mon Tue', '*:0/0', 'daily daily', '05:40 extra tokens'])
      expect(isCalendar(c), c).toBe(false);
  });
});

describe('systemd: file .service', () => {
  it('genera le sezioni di base', () => {
    const r = buildUnits(cfg({ name: 'app.service', description: 'La mia app', waitNetwork: true }));
    expect(r.name).toBe('app');
    expect(r.service).toBe(
      '[Unit]\nDescription=La mia app\nWants=network-online.target\nAfter=network-online.target\n\n[Service]\nType=simple\nUser=app\n' +
        'ExecStart=/usr/bin/app\nRestart=on-failure\nRestartSec=5s\nNoNewPrivileges=yes\nPrivateTmp=yes\nProtectSystem=full\n\n[Install]\nWantedBy=multi-user.target\n',
    );
    expect(r.timer).toBe('');
    expect(r.commands).toContain('sudo systemctl enable --now app.service');
  });
  it('protegge le variabili di ambiente e la percentuale', () => {
    expect(quoteEnv('A', 'x "y" \\ 50%')).toBe('"A=x \\"y\\" \\\\ 50%%"');
    const r = buildUnits(cfg({ environment: 'API_TOKEN=abc def', description: '100% test' }));
    expect(r.service).toContain('Environment="API_TOKEN=abc def"');
    expect(buildUnits(cfg({ environment: 'A="b c"' })).service).toContain('Environment="A=b c"');
    expect(r.service).toContain('Description=100%% test');
    expect(r.issues.map((i) => i.code)).toContain('envSecret');
    expect(codes({ environment: 'non valida' })).toContain('env');
  });
  it('controlla nome e comandi', () => {
    expect(unitName(' x.timer ')).toBe('x');
    expect(codes({ name: '' })).toContain('nameEmpty');
    expect(codes({ name: 'a b; rm' })).toContain('nameChars');
    expect(codes({ execStart: '' })).toContain('execMissing');
    expect(codes({ execStart: './run.sh' })).toContain('execRelative');
    expect(codes({ execStart: 'node server.js' })).toContain('execPath');
    expect(codes({ execStart: '/bin/a | /bin/b' })).toContain('execShell');
    expect(codes({ execStart: "/bin/sh -c '/bin/a | /bin/b'" })).not.toContain('execShell');
    expect(codes({ execStart: '/bin/echo $(date)' })).toContain('execShell');
    expect(codes({ execStart: '/bin/date +%Y' })).toContain('percent');
    expect(codes({ execStart: '/bin/date +%%Y' })).not.toContain('percent');
    expect(codes({ execStart: '/bin/a\n/bin/b' })).toContain('execMany');
    expect(codes({ execStart: '/bin/a\n/bin/b', type: 'oneshot' })).not.toContain('execMany');
    expect(codes({ execStart: '/bin/a \\' })).toContain('backslash');
    expect(codes({ user: 'a\nExecStart=/bin/x' })).toContain('newline');
  });
  it('rifiuta combinazioni e valori non validi senza produrre file', () => {
    const r = buildUnits(cfg({ type: 'oneshot', restart: 'always' }));
    expect(r.issues.map((i) => i.code)).toContain('oneshotAlways');
    expect(r.service).toBe('');
    expect(r.commands).toBe('');
    expect(codes({ memoryMax: '2 GB' })).toContain('memory');
    expect(codes({ cpuQuota: '50' })).toContain('cpu');
    expect(codes({ limitNofile: 'tanti' })).toContain('nofile');
    expect(codes({ restartSec: 'subito' })).toContain('span');
    expect(codes({ workingDirectory: 'srv' })).toContain('absolute');
    expect(codes({ readWritePaths: 'var' })).toContain('absolute');
  });
  it('avvisa sulle opzioni di sicurezza', () => {
    expect(codes({ user: '' })).toContain('root');
    expect(codes({ protectSystem: 'strict' })).toContain('strict');
    expect(codes({ protectHome: 'true', workingDirectory: '/home/app' })).toContain('protectHome');
    const r = buildUnits(cfg({ capabilities: 'none' }));
    expect(r.service).toContain('\nCapabilityBoundingSet=\n');
  });
  it('nelle unità utente toglie User e rete', () => {
    const r = buildUnits(cfg({ scope: 'user', waitNetwork: true }));
    expect(r.service).not.toContain('User=');
    expect(r.service).not.toContain('network-online');
    expect(r.service).toContain('WantedBy=default.target');
    expect(r.commands).toContain('systemctl --user daemon-reload');
    expect(r.commands).not.toContain('sudo');
  });
});

describe('systemd: file .timer', () => {
  it('crea il timer a calendario e sposta [Install]', () => {
    const r = buildUnits(cfg({ timer: true, type: 'oneshot', restart: 'no', onCalendar: '*-*-* 03:00' }));
    expect(r.service).not.toContain('[Install]');
    expect(r.timer).toBe('[Unit]\nDescription=app (timer)\n\n[Timer]\nOnCalendar=*-*-* 03:00\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n');
    expect(r.commands).toContain("systemd-analyze calendar '*-*-* 03:00'");
    expect(r.commands).toContain('sudo systemctl enable --now app.timer');
  });
  it('gestisce il timer a intervalli', () => {
    const base = { timer: true, type: 'oneshot' as const, restart: 'no' as const, schedule: 'interval' as const };
    expect(buildUnits(cfg(base)).timer).toContain('OnBootSec=5min\nOnUnitActiveSec=1h');
    expect(codes({ ...base, onBootSec: '' })).toContain('intervalNoBoot');
    expect(codes({ ...base, onBootSec: '', onUnitActiveSec: '' })).toContain('intervalEmpty');
    expect(codes({ timer: true })).toContain('timerType');
    expect(codes({ timer: true, onCalendar: "daily'; rm -rf /" })).toContain('calendar');
  });
});
