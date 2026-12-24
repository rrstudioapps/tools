// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_INPUT, buildRsync, rshWord, type RsyncInput, type RsyncResult } from './rsync-command-builder';
import { dashSafe, lines, shellPath, shellQuote } from './shell-quote';

const build = (over: Partial<RsyncInput>): RsyncResult => {
  const r = buildRsync({ ...DEFAULT_INPUT, source: 'foto', dest: 'backup', ...over });
  if (!r.ok) throw new Error(r.errors.join());
  return r;
};
const errors = (over: Partial<RsyncInput>): string[] => {
  const r = buildRsync({ ...DEFAULT_INPUT, source: 'foto', dest: 'backup', ...over });
  return r.ok ? [] : r.errors;
};

describe('shellQuote', () => {
  it('lascia i valori innocui e protegge gli altri', () => {
    expect(shellQuote('a/b-c_1.txt')).toBe('a/b-c_1.txt');
    expect(shellQuote('')).toBe("''");
    expect(shellQuote('due parole')).toBe("'due parole'");
    expect(shellQuote("l'anno")).toBe("'l'\\''anno'");
    expect(shellQuote('$(rm -rf /)')).toBe("'$(rm -rf /)'");
    expect(shellQuote('a\nb')).toBe("'a\nb'");
    expect(shellQuote('*.tmp')).toBe("'*.tmp'");
    expect(shellQuote('=x')).toBe("'=x'");
    expect(shellQuote('~x')).toBe("'~x'");
  });
  it('lascia espandere la tilde iniziale', () => {
    expect(shellPath('~')).toBe('~');
    expect(shellPath('~/')).toBe('~/');
    expect(shellPath('~/Le mie foto')).toBe("~/'Le mie foto'");
    expect(shellPath('~anna/x')).toBe('~anna/x');
    expect(shellPath('~$(id)/x')).toBe("'~$(id)/x'");
  });
  it('mette ./ ai nomi col trattino e legge le righe', () => {
    expect(dashSafe('-rf')).toBe('./-rf');
    expect(lines(' a \n\n\r\nb\r\n')).toEqual(['a', 'b']);
  });
});

describe('buildRsync', () => {
  it('copia il contenuto con la barra finale', () => {
    const r = build({});
    expect(r.real).toBe('rsync -avh foto/ backup');
    expect(r.test).toBe('rsync --dry-run --itemize-changes -avh foto/ backup');
    expect(r.example).toEqual({ from: 'foto/a.txt', to: 'backup/a.txt' });
  });
  it('copia la cartella senza barra finale', () => {
    const r = build({ copy: 'folder', source: 'dati/foto///' });
    expect(r.real).toBe('rsync -avh dati/foto backup');
    expect(r.example.to).toBe('backup/foto/a.txt');
  });
  it('non aggiunge barre alla radice', () => {
    expect(build({ source: '/' }).real).toBe('rsync -avh / backup');
  });
  it('protegge spazi, apici, trattini e due punti', () => {
    const r = build({ source: "-l'anno", dest: 'ora:12' });
    expect(r.real).toBe("rsync -avh './-l'\\''anno/' ./ora:12");
  });
  it('senza archivio aggiunge -r', () => {
    expect(build({ archive: false, verbose: false, human: false }).real).toBe('rsync -r foto/ backup');
  });
  it('mette tutte le opzioni nel comando', () => {
    const r = build({ compress: true, progress: true, update: true, checksum: true, oneFs: true, del: true, bwlimit: '500', excludes: '*.tmp\nnode_modules/' });
    expect(r.real).toBe("rsync -avzhPucx --delete --bwlimit=500 --exclude='*.tmp' --exclude=node_modules/ foto/ backup");
    expect(r.warnings).toEqual(['del']);
  });
  it('compone l’invio al server con porta e chiave', () => {
    const r = build({ direction: 'push', user: 'anna', host: 'example.org', port: '2222', key: '~/.ssh/la mia', dest: '~/copie nuove' });
    expect(r.real).toBe(`rsync -avh -e 'ssh -p 2222 -i "~/.ssh/la mia"' foto/ 'anna@example.org:copie nuove'`);
    expect(r.warnings).toEqual(['remoteSpecial']);
  });
  it('compone lo scaricamento e traduce la home remota', () => {
    const r = build({ direction: 'pull', host: '[2001:db8::1]', source: '~', dest: '.' });
    expect(r.real).toBe("rsync -avh '[2001:db8::1]:./' .");
    expect(build({ direction: 'push', host: 'h', dest: '-x' }).real).toBe('rsync -avh foto/ h:./-x');
  });
  it('usa -s solo con un server', () => {
    expect(build({ protect: true }).real).toBe('rsync -avh foto/ backup');
    const r = build({ protect: true, direction: 'push', host: 'h', dest: 'a b' });
    expect(r.real).toBe("rsync -avhs foto/ 'h:a b'");
    expect(r.warnings).toEqual([]);
  });
  it('avvisa per --delete verso la home o la radice e per «.» come cartella', () => {
    expect(build({ del: true, dest: '~' }).warnings).toEqual(['del', 'root']);
    expect(build({ del: true, dest: '/' }).warnings).toEqual(['del', 'root']);
    expect(build({ copy: 'folder', source: '.' }).warnings).toEqual(['dot']);
  });
  it('raddoppia le virgolette per -e', () => {
    expect(rshWord('a"b c')).toBe('"a""b c"');
    expect(rshWord("l'x")).toBe(`"l'x"`);
    expect(rshWord('/k')).toBe('/k');
  });
  it('rifiuta i valori non validi', () => {
    expect(errors({ source: '', dest: '' })).toEqual(['source', 'dest']);
    expect(errors({ direction: 'push', host: '-oProxyCommand=x', user: 'a b', port: '70000' })).toEqual(['host', 'user', 'port']);
    expect(errors({ bwlimit: '0' })).toEqual(['bwlimit']);
    expect(errors({ excludes: 'a\n'.repeat(101) })).toEqual(['excludes']);
    expect(errors({ source: 'x'.repeat(1001) })).toEqual(['long']);
    expect(errors({ source: 'a\0b' })).toEqual(['nul']);
  });
});
