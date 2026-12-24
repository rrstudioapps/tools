// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_ENTRIES, apaAuthors, emptySource, format, importText, initials, parseName, parseNames, plain, sortSources, toBibtex, toHtml, toRis,
  type Run, type Source, type StyleId,
} from './citation-generator';

const make = (p: Partial<Omit<Source, 'authors' | 'editors'>> & { a?: string; e?: string }): Source => {
  const { a = '', e = '', ...rest } = p;
  return { ...emptySource(rest.type), ...rest, authors: parseNames(a), editors: parseNames(e) };
};
/** Testo con i corsivi fra asterischi. */
const md = (runs: Run[]): string => runs.map((r) => (r.i ? `*${r.t}*` : r.t)).join('');
const cite = (s: Source, style: StyleId) => md(format(s, style));

// Esempi dai manuali e dalle guide ufficiali dei singoli stili
const grady = make({
  type: 'article', a: 'Grady, J. S.\nHer, M.\nMoreno, G.\nPerez, C.\nYelinek, J.', year: '2019',
  title: 'Emotions in storybooks: A comparison of storybooks that represent ethnic and racial groups in the United States',
  container: 'Psychology of Popular Media Culture', volume: '8', issue: '3', pages: '207–217', doi: 'https://doi.org/10.1037/ppm0000185',
});
const jackson = make({
  a: 'Jackson, L. M.', year: '2019', title: 'The psychology of prejudice: From attitudes to social action', edition: '2',
  publisher: 'American Psychological Association', doi: '10.1037/0000168-000',
});
const grazer = make({ a: 'Grazer, Brian\nFishman, Charles', title: 'A Curious Mind: The Secret to a Bigger Life', place: 'New York', publisher: 'Simon & Schuster', year: '2015' });
const thoreau = make({
  type: 'chapter', a: 'Thoreau, Henry David', title: 'Walking', container: 'The Making of the American Essay', e: "D'Agata, John",
  pages: '167-95', place: 'Minneapolis', publisher: 'Graywolf Press', year: '2016',
});

describe('nomi', () => {
  it('riconosce le varie forme', () => {
    expect(parseName('Mario Rossi')).toEqual({ family: 'Rossi', given: 'Mario' });
    expect(parseName('Ludwig van Beethoven')).toEqual({ family: 'van Beethoven', given: 'Ludwig' });
    expect(parseName('King, Jr., Martin Luther')).toEqual({ family: 'King', suffix: 'Jr.', given: 'Martin Luther' });
    expect(parseName('{World Health Organization}')).toEqual({ family: 'World Health Organization', given: '', org: true });
    expect(parseName('  ')).toBeNull();
    expect(parseName(',')).toBeNull();
    expect(initials('Jean-Paul Marie')).toBe('J.-P. M.');
  });

  it('APA: oltre 20 autori, i primi 19, i puntini e l’ultimo', () => {
    const text = apaAuthors(parseNames(Array.from({ length: 22 }, (_, i) => `A${i + 1}, B.`).join('\n')));
    expect(text).toContain('A19, B., . . . A22, B.');
    expect(text).not.toContain('A20');
  });
});

describe('APA 7', () => {
  it('articolo e libro', () => {
    expect(cite(grady, 'apa')).toBe(
      'Grady, J. S., Her, M., Moreno, G., Perez, C., & Yelinek, J. (2019). Emotions in storybooks: A comparison of storybooks that represent ethnic and racial groups in the United States. *Psychology of Popular Media Culture*, *8*(3), 207–217. https://doi.org/10.1037/ppm0000185',
    );
    expect(cite(jackson, 'apa')).toBe(
      'Jackson, L. M. (2019). *The psychology of prejudice: From attitudes to social action* (2nd ed.). American Psychological Association. https://doi.org/10.1037/0000168-000',
    );
  });

  it('capitolo, pagina web e tesi', () => {
    const aron = make({
      type: 'chapter', a: 'Aron, L.\nBotella, M.\nLubart, T.', year: '2019', title: 'Culinary arts: Talent and their development',
      e: 'Subotnik, R. F.\nOlszewski-Kubilius, P.\nWorrell, F. C.', container: 'The psychology of high performance: Developing human potential into domain-specific talent',
      pages: '345-359', publisher: 'American Psychological Association', doi: '10.1037/0000120-016',
    });
    expect(plain(format(aron, 'apa'))).toBe(
      'Aron, L., Botella, M., & Lubart, T. (2019). Culinary arts: Talent and their development. In R. F. Subotnik, P. Olszewski-Kubilius, & F. C. Worrell (Eds.), The psychology of high performance: Developing human potential into domain-specific talent (pp. 345–359). American Psychological Association. https://doi.org/10.1037/0000120-016',
    );
    const fagan = make({ type: 'website', a: 'Fagan, J.', year: '2019', month: '3', day: '25', title: 'Nursing clinical brain', container: 'OER Commons', url: 'https://www.oercommons.org/authoring/53029-nursing-clinical-brain/view' });
    expect(cite(fagan, 'apa')).toBe('Fagan, J. (2019, March 25). *Nursing clinical brain*. OER Commons. https://www.oercommons.org/authoring/53029-nursing-clinical-brain/view');
    const kabir = make({ type: 'thesis', a: 'Kabir, J. M.', year: '2016', title: 'Factors influencing customer satisfaction', publisher: 'Wilmington University', container: 'ProQuest Dissertations & Theses Global' });
    expect(cite(kabir, 'apa')).toBe('Kabir, J. M. (2016). *Factors influencing customer satisfaction* [Doctoral dissertation, Wilmington University]. ProQuest Dissertations & Theses Global.');
  });

  it('libro con autore e curatore: il curatore non si perde', () => {
    const s = make({ a: 'Rossi, A.', e: 'Bianchi, Carla', title: 'Opere', year: '2000', edition: '3' });
    expect(cite(s, 'apa')).toBe('Rossi, A. (2000). *Opere* (C. Bianchi, Ed.; 3rd ed.).');
    expect(cite(s, 'iso')).toBe('ROSSI, A. *Opere*. BIANCHI, Carla, ed. 3rd ed. 2000.');
  });

  it('senza autore né data il titolo apre la voce', () => {
    const s = make({ type: 'website', title: 'Guida?', url: 'https://example.org', accessed: '2020-01-07' });
    expect(cite(s, 'apa')).toBe('*Guida?* (n.d.). Retrieved January 7, 2020, from https://example.org');
  });
});

describe('MLA 9', () => {
  it('articolo, capitolo e tesi', () => {
    const goldman = make({ type: 'article', a: 'Goldman, Anne', title: 'Questions of Transport: Reading Primo Levi Reading Dante', container: 'The Georgia Review', volume: '64', issue: '1', year: '2010', pages: '69-88' });
    expect(cite(goldman, 'mla')).toBe('Goldman, Anne. “Questions of Transport: Reading Primo Levi Reading Dante.” *The Georgia Review*, vol. 64, no. 1, 2010, pp. 69-88.');
    const bazin = make({ type: 'chapter', a: 'Bazin, Patrick', title: 'Toward Metareading', container: 'The Future of the Book', e: 'Nunberg, Geoffrey', publisher: 'U of California P', year: '1996', pages: '153-68' });
    expect(cite(bazin, 'mla')).toBe('Bazin, Patrick. “Toward Metareading.” *The Future of the Book*, edited by Geoffrey Nunberg, U of California P, 1996, pp. 153-68.');
    const njus = make({ type: 'thesis', a: 'Njus, Jesse', title: 'Performing the Passion: A Study on the Nature of Medieval Acting', year: '2010', publisher: 'Northwestern University' });
    expect(cite(njus, 'mla')).toBe('Njus, Jesse. *Performing the Passion: A Study on the Nature of Medieval Acting*. 2010. Northwestern University, PhD dissertation.');
  });

  it('due autori, tre autori e sito', () => {
    expect(plain(format(grazer, 'mla'))).toBe('Grazer, Brian, and Charles Fishman. A Curious Mind: The Secret to a Bigger Life. Simon & Schuster, 2015.');
    expect(plain(format(grady, 'mla')).startsWith('Grady, J. S., et al. “Emotions')).toBe(true);
    const web = make({ type: 'website', title: 'Pagina', container: 'Sito', year: '2019', month: '3', day: '25', url: 'https://example.org/a', accessed: '2020-01-07' });
    expect(cite(web, 'mla')).toBe('“Pagina.” *Sito*, 25 Mar. 2019, example.org/a. Accessed 7 Jan. 2020.');
  });
});

describe('Chicago 17', () => {
  it('libro, capitolo, articolo e tesi', () => {
    expect(cite(grazer, 'chicago')).toBe('Grazer, Brian, and Charles Fishman. *A Curious Mind: The Secret to a Bigger Life*. New York: Simon & Schuster, 2015.');
    expect(cite(thoreau, 'chicago')).toBe(
      'Thoreau, Henry David. “Walking.” In *The Making of the American Essay*, edited by John D\'Agata, 167–95. Minneapolis: Graywolf Press, 2016.',
    );
    const livy = make({ type: 'article', a: 'Satterfield, Susan', title: 'Livy and the Pax Deum', container: 'Classical Philology', volume: '111', issue: '2', month: '4', year: '2016', pages: '165-76' });
    expect(cite(livy, 'chicago')).toBe('Satterfield, Susan. “Livy and the Pax Deum.” *Classical Philology* 111, no. 2 (April 2016): 165–76.');
    const rutz = make({ type: 'thesis', a: 'Rutz, Cynthia Lillian', title: 'King Lear and Its Folktale Analogues', publisher: 'University of Chicago', year: '2013' });
    expect(cite(rutz, 'chicago')).toBe('Rutz, Cynthia Lillian. “King Lear and Its Folktale Analogues.” PhD diss., University of Chicago, 2013.');
  });
});

describe('ISO 690', () => {
  it('libro e capitolo', () => {
    const lom = make({ a: 'Lominadze, D. G.', title: 'Cyclotron waves in plasma', edition: '1', place: 'Oxford', publisher: 'Pergamon Press', year: '1981', isbn: '0-08-021680-3' });
    expect(cite(lom, 'iso')).toBe('LOMINADZE, D. G. *Cyclotron waves in plasma*. 1st ed. Oxford: Pergamon Press, 1981. ISBN 0-08-021680-3.');
    const wri = make({ type: 'chapter', a: 'Wrigley, E. A.', title: 'Parish registers and the historian', e: 'Steel, D. J.', container: 'National index of parish registers', place: 'London', publisher: 'Society of Genealogists', year: '1968', volume: '1', pages: '155-167' });
    expect(plain(format(wri, 'iso'))).toBe(
      'WRIGLEY, E. A. Parish registers and the historian. In: STEEL, D. J., ed. National index of parish registers. London: Society of Genealogists, 1968, vol. 1, pp. 155–167.',
    );
  });

  it('risorsa in rete in italiano', () => {
    const web = make({ type: 'website', title: 'Guida', url: 'https://example.org', accessed: '2020-01-07' });
    expect(plain(format(web, 'iso', 'it'))).toBe('Guida [online]. [consultato il 7 gennaio 2020]. Disponibile su: https://example.org');
  });
});

describe('bibliografia', () => {
  it('ordina per autore, anno e titolo ignorando l’articolo iniziale', () => {
    const list = [make({ title: 'The Zoo' }), make({ a: 'Bianchi, A.', title: 'Due', year: '2020' }), make({ a: 'Bianchi, A.', title: 'Uno', year: '2001' }), make({ title: 'Alfa' })];
    expect(sortSources(list).map((s) => s.title)).toEqual(['Alfa', 'Uno', 'Due', 'The Zoo']);
  });

  it('l’HTML per gli appunti non lascia passare marcatori', () => {
    expect(toHtml([format(make({ title: '<img src=x> & co' }), 'mla')])).toBe('<p><i>&lt;img src=x&gt; &amp; co</i>.</p>');
  });
});

describe('BibTeX e RIS', () => {
  it('legge macro, graffe, accenti e nomi', () => {
    const bib = `@comment{niente}
      @string{pm = "Penguin"}
      @book{k1, author = {M{\\"u}ller, J{\\'o}zef and {World Health Organization} and others},
        title = {A {DNA} story \\& more}, publisher = pm # " Books", year = 1987, month = mar }`;
    const [s] = importText(bib).sources;
    expect(s.authors).toEqual([{ family: 'Müller', given: 'Józef' }, { family: 'World Health Organization', given: '', org: true }]);
    expect([s.title, s.publisher, s.year, s.month]).toEqual(['A DNA story & more', 'Penguin Books', '1987', '3']);
  });

  it('andata e ritorno BibTeX e RIS', () => {
    const thesis = make({ type: 'thesis', thesisType: 'master', a: '{Ente & Co}', title: '50% di _prova_', publisher: 'Ateneo', container: 'Archivio', year: '2020', doi: '10.1000/a--b_c' });
    const web = make({ type: 'website', a: 'King, Jr., Martin Luther', title: 'Pagina', container: 'Sito', year: '2019', month: '3', day: '5', url: 'https://example.org/a_b?x=1&y=2', accessed: '2020-01-07' });
    const list = [grady, jackson, thoreau, thesis, web];
    expect(importText(toBibtex(list)).sources).toEqual(importText(toRis(list)).sources);
    const back = importText(toRis(list)).sources;
    for (const [i, s] of list.entries()) for (const st of ['apa', 'mla', 'chicago', 'iso'] as const) expect(cite(back[i], st)).toBe(cite(s, st));
  });

  it('chiavi BibTeX distinte e RIS con i tag standard', () => {
    expect(toBibtex([jackson, jackson]).match(/@book\{[^,]+/g)).toEqual(['@book{jackson2019psychology', '@book{jackson2019psychologyb']);
    expect(toRis([grady])).toContain('TY  - JOUR\r\nAU  - Grady, J. S.\r\n');
    expect(toRis([grady])).toContain('SP  - 207\r\nEP  - 217\r\n');
    expect(toRis([grady]).endsWith('ER  - \r\n')).toBe(true);
  });

  it('testo non valido, voci tronche e limite', () => {
    expect(importText('ciao mondo').sources).toEqual([]);
    expect(importText('@book{x, title = {Non chiuso').sources.map((s) => s.title)).toEqual(['Non chiuso']);
    expect(importText('@@@{{{').sources).toEqual([]);
    const many = importText('@book{a, title={x}}\n'.repeat(MAX_ENTRIES + 5));
    expect([many.sources.length, many.truncated]).toEqual([MAX_ENTRIES, true]);
  });
});
