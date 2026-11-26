// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_EDITORCONFIG, GIG_TEMPLATES, buildEditorConfig, clampIndent, isTemplateId, mergeGitignore } from './gitignore-generator';

describe('catalogo', () => {
  it('ha 30-40 modelli con id unici e senza righe vuote o con spazi finali', () => {
    expect(GIG_TEMPLATES.length).toBeGreaterThanOrEqual(30);
    expect(GIG_TEMPLATES.length).toBeLessThanOrEqual(40);
    expect(new Set(GIG_TEMPLATES.map((x) => x.id)).size).toBe(GIG_TEMPLATES.length);
    for (const x of GIG_TEMPLATES) {
      expect(x.lines.length).toBeGreaterThan(0);
      for (const l of x.lines) expect(l).toBe(l.trim());
    }
  });
});

describe('mergeGitignore', () => {
  it('senza selezione dà testo vuoto', () => {
    expect(mergeGitignore([])).toEqual({ text: '', duplicates: 0, sections: 0 });
  });
  it('mette un\'intestazione per sezione e finisce con a capo', () => {
    const r = mergeGitignore(['macos']);
    expect(r.text.startsWith('# macOS\n.DS_Store')).toBe(true);
    expect(r.text.endsWith('\n')).toBe(true);
    expect(r.sections).toBe(1);
  });
  it('toglie le righe duplicate fra sezioni e le conta', () => {
    const r = mergeGitignore(['node', 'angular', 'react']);
    const lines = r.text.split('\n').filter((l) => l && !l.startsWith('#'));
    expect(new Set(lines).size).toBe(lines.length);
    expect(r.duplicates).toBeGreaterThan(0);
  });
  it('rispetta l\'ordine del catalogo, non quello della selezione', () => {
    expect(mergeGitignore(['linux', 'node']).text).toBe(mergeGitignore(['node', 'linux']).text);
    expect(mergeGitignore(['linux', 'node']).text.indexOf('# Node.js')).toBeLessThan(mergeGitignore(['linux', 'node']).text.indexOf('# Linux'));
  });
  it('ignora id sconosciuti e ripetuti', () => {
    const r = mergeGitignore(['rust', 'rust', 'inesistente']);
    expect(r.sections).toBe(1);
    expect(r.text).toContain('target/');
  });
  it('omette la sezione se tutte le righe sono già coperte', () => {
    // il modello Rust è tutto in "extra" prima? Qui: extra identico a una voce già presente non crea duplicati
    const r = mergeGitignore(['rust'], 'target/\nmio.txt\n\n  ');
    expect(r.text.match(/target\//g)?.length).toBe(1);
    expect(r.text).toContain('# Custom\nmio.txt');
    expect(r.duplicates).toBe(1);
    expect(mergeGitignore([], 'a\r\nb').text).toBe('# Custom\na\nb\n');
    expect(mergeGitignore(['rust'], 'target/\n**/*.rs.bk\n*.pdb').sections).toBe(1);
  });
  it('mantiene le negazioni nell\'ordine del modello', () => {
    const t = mergeGitignore(['vscode']).text;
    expect(t.indexOf('.vscode/*')).toBeLessThan(t.indexOf('!.vscode/settings.json'));
  });
  it('isTemplateId', () => {
    expect(isTemplateId('go')).toBe(true);
    expect(isTemplateId('nope')).toBe(false);
  });
});

describe('buildEditorConfig', () => {
  it('impostazioni predefinite', () => {
    const t = buildEditorConfig(DEFAULT_EDITORCONFIG);
    expect(t).toBe(
      'root = true\n\n[*]\nindent_style = space\nindent_size = 2\nend_of_line = lf\ncharset = utf-8\n' +
        'trim_trailing_whitespace = true\ninsert_final_newline = true\n\n[*.md]\ntrim_trailing_whitespace = false\n',
    );
  });
  it('con tab aggiunge tab_width e niente Makefile ridondante', () => {
    const t = buildEditorConfig({ ...DEFAULT_EDITORCONFIG, indentStyle: 'tab', indentSize: 4, makefileTabs: true, root: false });
    expect(t.startsWith('[*]')).toBe(true);
    expect(t).toContain('tab_width = 4');
    expect(t).not.toContain('[Makefile]');
  });
  it('sezione Makefile con spazi e niente [*.md] se non si pulisce', () => {
    const t = buildEditorConfig({ ...DEFAULT_EDITORCONFIG, makefileTabs: true, trimTrailing: false });
    expect(t).toContain('[Makefile]\nindent_style = tab');
    expect(t).not.toContain('[*.md]');
  });
  it('limita la larghezza dell\'indentazione', () => {
    expect(clampIndent(0)).toBe(1);
    expect(clampIndent(99)).toBe(16);
    expect(clampIndent(NaN)).toBe(2);
    expect(buildEditorConfig({ ...DEFAULT_EDITORCONFIG, indentSize: 40 })).toContain('indent_size = 16');
  });
});
