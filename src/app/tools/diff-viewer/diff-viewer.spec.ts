// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { applyPatch, parsePatch, splitRows, unifiedRows, unquotePath } from './diff-viewer';

const BASIC = `diff --git a/src/a.txt b/src/a.txt
index 1111111..2222222 100644
--- a/src/a.txt
+++ b/src/a.txt
@@ -1,3 +1,3 @@ titolo
 uno
-due
+DUE
 tre
`;
const file = (patch: string) => parsePatch(patch).files[0];
const applied = (text: string, patch: string, reverse = false) => {
  const r = applyPatch(text, file(patch), reverse);
  if (!r.ok) throw new Error(r.error.code);
  return r;
};

describe('lettura', () => {
  it('legge file, blocchi e statistiche', () => {
    const p = parsePatch(BASIC);
    expect(p.warnings).toEqual([]);
    expect([p.files.length, p.added, p.removed]).toEqual([1, 1, 1]);
    expect(p.files[0]).toMatchObject({ oldPath: 'src/a.txt', newPath: 'src/a.txt', status: 'modified', binary: false });
    expect(p.files[0].hunks[0]).toMatchObject({ oldStart: 1, oldLines: 3, newStart: 1, newLines: 3, section: 'titolo' });
  });

  it('riconosce rinomina, nuovo, cancellato, binario e sola modalità', () => {
    const p = parsePatch(`diff --git a/vecchio nome b/nuovo nome
similarity index 100%
rename from vecchio nome
rename to nuovo nome
diff --git a/n.sh b/n.sh
new file mode 100755
--- /dev/null
+++ b/n.sh
@@ -0,0 +1 @@
+ciao
diff --git a/d b/d
deleted file mode 100644
--- a/d
+++ /dev/null
@@ -1 +0,0 @@
-addio
diff --git a/img.png b/img.png
index 1..2 100644
Binary files a/img.png and b/img.png differ
diff --git a/m b/m
old mode 100644
new mode 100755
`);
    expect(p.files.map((f) => [f.status, f.newPath, f.binary])).toEqual([
      ['renamed', 'nuovo nome', false],
      ['added', 'n.sh', false],
      ['deleted', 'd', false],
      ['modified', 'img.png', true],
      ['modified', 'm', false],
    ]);
    expect(p.files[0]).toMatchObject({ oldPath: 'vecchio nome', similarity: 100 });
    expect(p.files[4]).toMatchObject({ oldMode: '100644', newMode: '100755' });
  });

  it('legge un diff -u senza git, con date, e la firma di format-patch', () => {
    const p = parsePatch('Subject: x\n---\n\n--- prova.orig\t2026-01-01 10:00:00\n+++ prova\t2026-01-02 10:00:00\n@@ -1 +1 @@\n-a\n+b\n-- \n2.43.0\n');
    expect(p.warnings).toEqual([]);
    expect(p.files[0]).toMatchObject({ oldPath: 'prova.orig', newPath: 'prova', status: 'modified' });
  });

  it('toglie le virgolette di git e legge i byte in ottale', () => {
    expect(unquotePath('"citt\\303\\240\\t\\"x\\""')).toBe('città\t"x"');
    expect(file('diff --git "a/\\303\\250" "b/\\303\\250"\nold mode 100644\nnew mode 100755\n').newPath).toBe('è');
  });

  it('segnala blocchi troncati, conteggi errati, righe in più e diff combinati', () => {
    const codes = (s: string) => parsePatch(s).warnings.map((w) => `${w.code}:${w.line}`);
    expect(codes('@@ -1,3 +1,3 @@\n a\n')).toEqual(['truncated:3']);
    expect(codes('@@ -1 +1,2 @@\n-a\n-b\n+c\n')).toEqual(['counts:3']);
    expect(codes('@@ -1 +1 @@\n-a\n+b\n+c\n')).toEqual(['extra:4']);
    expect(codes('@@ -x +1 @@\n')).toEqual(['header:1']);
    expect(codes('diff --cc a\n@@@ -1 -1 +1 @@@\n')).toEqual(['combined:1']);
    expect(parsePatch('testo qualsiasi').files).toEqual([]);
  });

  it('accetta CRLF e righe di contesto vuote senza spazio', () => {
    const p = parsePatch('@@ -1,3 +1,3 @@\r\n a\r\n\r\n-b\r\n+c\r\n');
    expect(p.warnings).toEqual([]);
    expect(p.files[0].hunks[0].lines.map((l) => l.kind + l.text)).toEqual([' a', ' ', '-b', '+c']);
  });
});

describe('viste', () => {
  const hunk = file('@@ -5,4 +5,3 @@\n x\n-colore rosso\n-via\n+colore blu\n y\n').hunks[0];

  it('accoppia righe tolte e aggiunte con le differenze interne', () => {
    const rows = splitRows(hunk);
    expect(rows.map((r) => [r.left?.no ?? null, r.right?.no ?? null])).toEqual([[5, 5], [6, 6], [7, null], [8, 7]]);
    expect(rows[1].right?.segs?.filter((s) => s.changed).map((s) => s.text)).toEqual(['blu']);
  });

  it('nella vista unita mette prima le tolte', () => {
    expect(unifiedRows(hunk).map((r) => r.cell.kind + r.cell.text)).toEqual([' x', '-colore rosso', '-via', '+colore blu', ' y']);
  });
});

describe('applicazione', () => {
  it('applica, al contrario e conservando CRLF', () => {
    expect(applied('uno\ndue\ntre\n', BASIC).text).toBe('uno\nDUE\ntre\n');
    expect(applied('uno\nDUE\ntre\n', BASIC, true).text).toBe('uno\ndue\ntre\n');
    expect(applied('uno\r\ndue\r\ntre\r\n', BASIC).text).toBe('uno\r\nDUE\r\ntre\r\n');
    expect(applied('uno\ndue\ntre', BASIC).text).toBe('uno\nDUE\ntre');
  });

  it('trova il blocco spostato e dice di quanto', () => {
    const r = applied('zero\nzero\nuno\ndue\ntre\n', BASIC);
    expect(r.text).toBe('zero\nzero\nuno\nDUE\ntre\n');
    expect(r.offsets).toEqual([{ hunk: 1, offset: 2 }]);
  });

  it('spiega perché non si applica', () => {
    const error = (text: string) => {
      const r = applyPatch(text, file(BASIC));
      return r.ok ? null : r.error;
    };
    expect(error('uno\ndue!\ntre\n')).toMatchObject({ code: 'mismatch', hunk: 1, line: 2, expected: 'due', found: 'due!', whitespace: false });
    expect(error('uno\n due\ntre\n')).toMatchObject({ whitespace: true });
    expect(error('uno\n')).toMatchObject({ code: 'mismatch', line: 2, found: null });
    expect(error('uno\nDUE\ntre\n')).toMatchObject({ code: 'applied' });
    expect(applyPatch('x', file('diff --git a/m b/m\nold mode 1\nnew mode 2\n'))).toMatchObject({ error: { code: 'empty' } });
  });

  it('crea e svuota un file', () => {
    expect(applied('', '--- /dev/null\n+++ b/n\n@@ -0,0 +1,2 @@\n+a\n+b\n').text).toBe('a\nb\n');
    expect(applied('a\n', '--- a/n\n+++ /dev/null\n@@ -1 +0,0 @@\n-a\n').text).toBe('');
  });

  it('rispetta «No newline at end of file»', () => {
    const add = '@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+a\n';
    expect(applied('a', add).text).toBe('a\n');
    expect(applied('a\n', add, true).text).toBe('a');
  });

  it('applica più blocchi e inserimenti senza contesto', () => {
    expect(applied('1\n2\n3\n4\n5\n', '@@ -1 +1 @@\n-1\n+uno\n@@ -4,0 +5 @@\n+4bis\n').text).toBe('uno\n2\n3\n4\n4bis\n5\n');
    expect(applyPatch('1\n', file('@@ -9,0 +10 @@\n+x\n')).ok).toBe(false);
  });
});
