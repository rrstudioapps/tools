// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_INPUT, buildFind, splitWords, type FindInput, type FindResult } from './find-command-builder';

const build = (over: Partial<FindInput>): FindResult => {
  const r = buildFind({ ...DEFAULT_INPUT, ...over });
  if (!r.ok) throw new Error(r.errors.join());
  return r;
};
const errors = (over: Partial<FindInput>): string[] => {
  const r = buildFind({ ...DEFAULT_INPUT, ...over });
  return r.ok ? [] : r.errors;
};

describe('splitWords', () => {
  it('spezza come la shell senza espandere', () => {
    expect(splitWords(`grep -l 'due parole' "a \\"b\\"" c\\ d ''`)?.map((w) => w.value)).toEqual(['grep', '-l', 'due parole', 'a "b"', 'c d', '']);
    expect(splitWords('  ')).toEqual([]);
    expect(splitWords("echo 'aperto")).toBeNull();
    expect(splitWords('echo a\\')).toBeNull();
  });
});

describe('buildFind', () => {
  it('cerca per nome e tipo', () => {
    const r = build({ type: 'f', names: '*.log' });
    expect(r.command).toBe("find . -type f -name '*.log' -print");
    expect(r.preview).toBeNull();
    expect(r.warnings).toEqual([]);
  });
  it('raggruppa più nomi, ignora le maiuscole e protegge la partenza', () => {
    const r = build({ start: '-le mie', names: "*.jpg\nl'a*", ignoreCase: true });
    expect(r.command).toBe("find './-le mie' \\( -iname '*.jpg' -o -iname 'l'\\''a*' \\) -print");
    expect(build({ start: '!x' }).command).toBe("find './!x' -print");
    expect(build({ start: '~/a b' }).command).toBe("find ~/'a b' -print");
  });
  it('mette le profondità prima delle prove', () => {
    expect(build({ minDepth: '1', maxDepth: '3', type: 'd' }).command).toBe('find . -mindepth 1 -maxdepth 3 -type d -print');
  });
  it('scrive la dimensione e spiega l’arrotondamento GNU', () => {
    const size = (over: Partial<FindInput>) => build({ type: 'f', size: '2', ...over }).parts.find((p) => p.key.startsWith('size'));
    expect(size({})).toMatchObject({ token: '-size +2M', key: 'size.bytes.more', params: { n: 2097152 } });
    expect(size({ sizeCmp: 'less' })).toMatchObject({ token: '-size -2M', key: 'size.upTo', params: { n: 1048576 } });
    expect(size({ sizeCmp: 'exact' })).toMatchObject({ key: 'size.range', params: { a: 1048576, b: 2097152 } });
    expect(size({ sizeCmp: 'less', system: 'bsd' })).toMatchObject({ token: '-size -2M', key: 'size.bytes.less', params: { n: 2097152 } });
    expect(size({ exactBytes: true, sizeCmp: 'less' })).toMatchObject({ token: '-size -2097152c', params: { n: 2097152 } });
    expect(build({ type: 'f', size: '1', sizeCmp: 'less' }).warnings).toEqual(['sizeRound']);
    expect(build({ size: '1' }).warnings).toEqual(['sizeDir']);
  });
  it('scrive i tempi con le differenze fra GNU e BSD', () => {
    const time = (over: Partial<FindInput>) => build({ time: '7', ...over }).parts.find((p) => /day|min|bsdDay/.test(p.key));
    expect(time({})).toMatchObject({ token: '-mtime +7', key: 'day.older', params: { n: 8 } });
    expect(time({ age: 'newer' })).toMatchObject({ token: '-mtime -7', params: { n: 7 } });
    expect(time({ age: 'exact', timeField: 'a' })).toMatchObject({ token: '-atime 7', params: { n: 7, m: 8 } });
    expect(time({ system: 'bsd' })).toMatchObject({ key: 'bsdDay.older', params: { n: 7 } });
    expect(time({ system: 'bsd', age: 'newer' })).toMatchObject({ params: { n: 6 } });
    expect(time({ timeUnit: 'min', timeField: 'c' })).toMatchObject({ token: '-cmin +7', key: 'min.older' });
  });
  it('scrive i permessi nei tre modi', () => {
    expect(build({ perm: '644' }).command).toContain('-perm 644');
    expect(build({ perm: '644', permMode: 'all' }).command).toContain('-perm -644');
    expect(build({ perm: '022', permMode: 'any' }).command).toContain('-perm /022');
    expect(build({ perm: '022', permMode: 'any', system: 'bsd' }).command).toContain('-perm +022');
  });
  it('esclude con -prune', () => {
    expect(build({ excludes: 'node_modules/\n.git', type: 'f' }).command).toBe('find . \\( -name node_modules -o -name .git \\) -prune -o -type f -print');
    expect(build({ excludes: 'a/b c' }).command).toBe("find . -path './a/b c' -prune -o -print");
    expect(build({ start: 'x[1]', excludes: 'a/b' }).command).toBe("find 'x[1]' -path 'x\\[1\\]/a/b' -prune -o -print");
    expect(build({ start: '/', excludes: 'proc/x' }).command).toContain('-path /proc/x');
    expect(build({ excludes: '.*' }).warnings).toEqual(['pruneStart']);
  });
  it('con -delete non usa -prune e mostra prima -print', () => {
    const r = build({ action: 'delete', excludes: 'keep', names: '*.tmp' });
    expect(r.command).toBe("find . ! -name keep ! -path './keep/*' ! -path './*/keep/*' -name '*.tmp' -delete");
    expect(r.preview).toBe("find . ! -name keep ! -path './keep/*' ! -path './*/keep/*' -name '*.tmp' -print");
    expect(r.warnings).toEqual(['delete']);
    expect(build({ minDepth: '2', excludes: 'keep' }).command).not.toContain('-prune');
  });
  it('avvisa quando -delete non ha filtri o parte dalla radice', () => {
    expect(build({ action: 'delete', start: '/' }).warnings).toEqual(['deleteAll', 'rootStart']);
    expect(build({ action: 'delete', empty: true }).warnings).toEqual(['delete', 'emptyDelete']);
  });
  it('compone -exec con gli argomenti protetti', () => {
    const r = build({ action: 'exec', command: "grep -l 'due parole' --", type: 'f' });
    expect(r.command).toBe("find . -type f -exec grep -l 'due parole' -- '{}' +".replace("'{}'", '{}'));
    expect(build({ action: 'exec', command: 'chmod 600', execMode: 'semi' }).command).toBe('find . -exec chmod 600 {} \\;');
    expect(build({ action: 'exec', command: "echo '|'" }).command).toContain("echo '|' {}");
  });
  it('rifiuta i valori non validi', () => {
    expect(errors({ start: '' })).toEqual(['start']);
    expect(errors({ names: 'a/b' })).toEqual(['nameSlash']);
    expect(build({ names: './a/*', nameMode: 'path' }).command).toBe("find . -path './a/*' -print");
    expect(errors({ size: '1.5', time: '-1', perm: '888', user: 'a b', group: '-x' })).toEqual(['size', 'time', 'perm', 'user', 'group']);
    expect(errors({ size: '0', sizeCmp: 'less', time: '0', age: 'newer' })).toEqual(['sizeZero', 'timeZero']);
    expect(errors({ minDepth: 'x', maxDepth: '101' })).toEqual(['minDepth', 'maxDepth']);
    expect(errors({ minDepth: '3', maxDepth: '1' })).toEqual(['depthOrder']);
    expect(errors({ action: 'exec' })).toEqual(['command']);
    expect(errors({ action: 'exec', command: "a 'b" })).toEqual(['commandQuote']);
    expect(errors({ action: 'exec', command: 'cat | wc' })).toEqual(['commandShell']);
    expect(errors({ action: 'exec', command: 'mv {} /tmp' })).toEqual(['commandBraces']);
    expect(errors({ names: 'a\n'.repeat(51) })).toEqual(['patterns']);
    expect(errors({ start: 'a\0' })).toEqual(['nul']);
    expect(errors({ start: 'x'.repeat(1001) })).toEqual(['long']);
  });
});
