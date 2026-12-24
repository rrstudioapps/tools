// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_INPUT, buildTar, type TarInput, type TarResult } from './tar-command-builder';

const build = (over: Partial<TarInput>): TarResult => {
  const r = buildTar({ ...DEFAULT_INPUT, archive: 'a.tar.gz', files: 'docs', ...over });
  if (!r.ok) throw new Error(r.errors.join());
  return r;
};
const errors = (over: Partial<TarInput>): string[] => {
  const r = buildTar({ ...DEFAULT_INPUT, archive: 'a.tar.gz', files: 'docs', ...over });
  return r.ok ? [] : r.errors;
};

describe('buildTar', () => {
  it('crea con -C, esclusioni prima dei nomi e nomi protetti', () => {
    const r = build({ baseDir: '/srv/x', excludes: 'node_modules/\n*.log', files: "-trattino\nl'anno" });
    expect(r.command).toBe("tar -czvf a.tar.gz --exclude=node_modules --exclude='*.log' -C /srv/x -- -trattino 'l'\\''anno'");
    expect(r.warnings).toEqual([]);
  });
  it('usa la lettera o l’opzione giusta per ogni compressione', () => {
    const c = (compression: TarInput['compression']) => build({ compression, verbose: false }).command;
    expect(c('none')).toBe('tar -cf a.tar.gz -- docs');
    expect(c('bz2')).toContain('tar -cjf ');
    expect(c('xz')).toContain('tar -cJf ');
    expect(c('zst')).toContain('tar --zstd -cf ');
    expect(build({ compression: 'xz' }).warnings).toEqual(['extension']);
  });
  it('estrae con cartella, strip e senza sovrascrivere', () => {
    const r = build({ mode: 'extract', destDir: 'out dir', strip: '1', keep: true, members: 'a b/c' });
    expect(r.command).toBe("mkdir -p -- 'out dir' && tar -xzvf a.tar.gz --strip-components=1 -k -C 'out dir' -- 'a b/c'");
    expect(r.warnings).toEqual(['untrusted']);
    expect(build({ mode: 'extract' }).warnings).toEqual(['overwrite', 'untrusted']);
    expect(build({ mode: 'extract', destDir: 'o', mkdir: false }).command).toBe('tar -xzvf a.tar.gz -C o');
  });
  it('elenca senza cartelle né strip', () => {
    expect(build({ mode: 'list', destDir: 'o', strip: '2', baseDir: 'b', excludes: 'x' }).command).toBe('tar -tzvf a.tar.gz');
  });
  it('protegge i nomi d’archivio con due punti o trattino e le barre rovesciate', () => {
    expect(build({ archive: 'copia:1.tar.gz' }).command).toContain('-czvf ./copia:1.tar.gz ');
    expect(build({ archive: '-x.tgz' }).command).toContain('-czvf ./-x.tgz ');
    expect(build({ files: 'a\\b' }).command).toContain(" --no-unquote -- 'a\\b'");
    expect(build({ files: 'a\\b', system: 'bsd' }).command).not.toContain('--no-unquote');
  });
  it('avvisa per percorsi assoluti e archivio dentro ciò che archivia', () => {
    expect(build({ files: '/etc' }).warnings).toEqual(['absolute']);
    expect(build({ files: '.' }).warnings).toEqual(['selfInclude']);
    expect(build({ files: '.', archive: '../a.tar.gz' }).warnings).toEqual([]);
  });
  it('scrive l’equivalente zip', () => {
    expect(build({ excludes: 'tmp' }).zip.command).toBe("zip -r a.zip docs -x tmp 'tmp/*' '*/tmp' '*/tmp/*'");
    expect(build({ baseDir: 'src' }).zip.command).toBe('(cd -- src && zip -r "$OLDPWD"/a.zip docs)');
    expect(build({ baseDir: 'src', archive: '/b/a.tgz' }).zip.command).toBe('(cd -- src && zip -r /b/a.zip docs)');
  });
  it('scrive l’equivalente unzip', () => {
    const r = build({ mode: 'extract', destDir: 'o', keep: true, members: 'a[1]\nd/', strip: '1' });
    expect(r.zip.command).toBe("mkdir -p -- o && unzip -n a.zip 'a[[]1]' 'd/*' -d o");
    expect(r.zip.notes).toEqual(['zipStrip', 'zipMembers']);
    expect(build({ mode: 'list' }).zip.command).toBe('unzip -l a.zip');
    expect(build({ mode: 'list', members: 'a\\b' }).zip.command).toBe("unzip -l a.zip 'a\\\\b'");
  });
  it('rifiuta i valori non validi', () => {
    expect(errors({ archive: '', files: ' \n' })).toEqual(['archive', 'files']);
    expect(errors({ mode: 'extract', strip: '-1' })).toEqual(['strip']);
    expect(errors({ files: 'a\n'.repeat(101) })).toEqual(['entries']);
    expect(errors({ archive: 'x'.repeat(1001) })).toEqual(['long']);
    expect(errors({ files: 'a\0' })).toEqual(['nul']);
  });
});
