// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { buildCommit, bumpFor, draftErrors, nextVersion, parseCommit, MAX_MESSAGE, type Draft } from './conventional-commit';

const codes = (m: string): string[] => parseCommit(m).issues.map((i) => i.code);

// Esempi della specifica Conventional Commits 1.0.0
describe('esempi della specifica', () => {
  it('footer BREAKING CHANGE', () => {
    const p = parseCommit('feat: allow provided config object to extend other configs\n\nBREAKING CHANGE: `extends` key in config file is now used for extending other config files');
    expect(p.valid).toBe(true);
    expect(p.breaking).toBe(true);
    expect(p.bump).toBe('major');
    expect(p.body).toBe('');
    expect(p.footers[0].token).toBe('BREAKING CHANGE');
  });
  it('punto esclamativo, con e senza ambito', () => {
    expect(parseCommit('feat!: send an email to the customer when a product is shipped').bump).toBe('major');
    const p = parseCommit('feat(api)!: send an email to the customer when a product is shipped');
    expect([p.type, p.scope, p.bang, p.bump]).toEqual(['feat', 'api', true, 'major']);
  });
  it('punto esclamativo e footer insieme', () => {
    const p = parseCommit('chore!: drop support for Node 6\n\nBREAKING CHANGE: use JavaScript features not available in Node 6.');
    expect([p.valid, p.bump]).toEqual([true, 'major']);
  });
  it('senza corpo, con ambito', () => {
    expect(parseCommit('docs: correct spelling of CHANGELOG').bump).toBe('none');
    expect(parseCommit('feat(lang): add Polish language').bump).toBe('minor');
  });
  it('corpo di più paragrafi e più footer', () => {
    const p = parseCommit('fix: prevent racing of requests\n\nIntroduce a request id and a reference to latest request. Dismiss\nincoming responses other than from latest request.\n\nRemove timeouts which were used to mitigate the racing issue but are\nobsolete now.\n\nReviewed-by: Z\nRefs: #123');
    expect(p.valid).toBe(true);
    expect(p.bump).toBe('patch');
    expect(p.body.split('\n\n')).toHaveLength(2);
    expect(p.footers).toEqual([
      { token: 'Reviewed-by', separator: ': ', value: 'Z' },
      { token: 'Refs', separator: ': ', value: '#123' },
    ]);
  });
});

describe('controllo', () => {
  it('footer con « #», valore su più righe e sinonimo BREAKING-CHANGE', () => {
    const p = parseCommit('fix: x\n\nCloses #42\nBREAKING-CHANGE: prima riga\nseconda riga');
    expect(p.footers[0]).toEqual({ token: 'Closes', separator: ' #', value: '42' });
    expect(p.footers[1].value).toBe('prima riga\nseconda riga');
    expect(p.bump).toBe('major');
  });
  it('errori di intestazione', () => {
    expect(codes('')).toEqual(['empty']);
    expect(codes('aggiunto login')).toContain('noColon');
    expect(codes('feat:manca lo spazio')).toContain('spaceAfterColon');
    expect(codes('feat: ')).toContain('description');
    expect(codes('feat(): x')).toContain('scope');
    expect(codes('feat(a(b)): x')).toContain('scope');
    expect(codes('feat (api): x')).toContain('type');
    expect(codes(': x')).toContain('type');
    expect(codes('x'.repeat(MAX_MESSAGE + 1))).toEqual(['tooLong']);
  });
  it('riga vuota obbligatoria dopo la descrizione', () => {
    const p = parseCommit('fix: x\ncorpo');
    expect(p.valid).toBe(false);
    expect(p.bump).toBe('none');
  });
  it('avvisi', () => {
    expect(codes('feat: ' + 'a'.repeat(50))).toEqual(['headerSoft']);
    expect(codes('feat: ' + 'a'.repeat(70))).toEqual(['headerHard']);
    expect(codes('wip: x.')).toEqual(['unknownType', 'period']);
    expect(codes('FEAT: x')).toEqual([]);
    expect(codes('fix: x\n\nbreaking change: y')).toContain('breakingCase');
    expect(codes('fix: x\n\nBreaking-Change: y')).toContain('breakingCase');
    expect(codes('fix: x\n\ncorpo\nBREAKING CHANGE: y')).toContain('footerNoBlank');
    expect(codes('fix: x\n\nBREAKING CHANGE: ')).toContain('breakingEmpty');
  });
  it('accetta CRLF e righe vuote attorno', () => {
    expect(parseCommit('\n\nfix: x\r\n\r\ncorpo\r\n\n').body).toBe('corpo');
  });
});

describe('composizione', () => {
  const d: Draft = { type: 'feat', scope: ' api ', breaking: true, description: ' nuova rotta ', body: 'Corpo.', breakingText: 'la vecchia sparisce', footers: 'Refs: #1' };
  it('compone e torna valido', () => {
    const msg = buildCommit(d);
    expect(msg).toBe('feat(api)!: nuova rotta\n\nCorpo.\n\nBREAKING CHANGE: la vecchia sparisce\nRefs: #1');
    expect(parseCommit(msg).valid).toBe(true);
    expect(buildCommit({ ...d, breaking: false, scope: '', body: '', breakingText: '', footers: '' })).toBe('feat: nuova rotta');
  });
  it('errori dei campi', () => {
    expect(draftErrors({ ...d, type: 'due parole', scope: 'a)', description: ' ', footers: 'testo libero' })).toEqual(['type', 'scope', 'description', 'footers']);
    expect(draftErrors(d)).toEqual([]);
  });
});

describe('SemVer', () => {
  it('incremento e versione successiva', () => {
    expect(bumpFor('Feat', false)).toBe('minor');
    expect(nextVersion('1.4.2', 'major')).toBe('2.0.0');
    expect(nextVersion('v1.4.2', 'minor')).toBe('v1.5.0');
    expect(nextVersion('1.4.2', 'patch')).toBe('1.4.3');
    expect(nextVersion('1.4.2', 'none')).toBe('1.4.2');
    expect(nextVersion('1.4', 'patch')).toBeNull();
    expect(nextVersion('01.0.0', 'patch')).toBeNull();
  });
});
