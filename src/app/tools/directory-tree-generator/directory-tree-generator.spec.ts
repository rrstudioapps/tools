// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  DEFAULT_OPTIONS, MAX_ENTRIES, MAX_TREE_DEPTH, detectMode, displayWidth, folderPaths, parseTree, renderTree, type TreeOptions,
} from './directory-tree-generator';

const run = (text: string, o: Partial<TreeOptions> = {}) => {
  const options = { ...DEFAULT_OPTIONS, ...o };
  return renderTree(parseTree(text, options.mode, options.ignore), options);
};
const tree = (text: string, o: Partial<TreeOptions> = {}) => run(text, o).text.replace(/\n$/, '');

const PATHS = 'app/src/main.ts\napp/src/util.ts\napp/README.md';
const DRAWN = 'app/\n├── src/\n│   ├── main.ts\n│   └── util.ts\n└── README.md';

describe('percorsi', () => {
  it('unisce le cartelle e le mette prima', () => {
    expect(tree(PATHS)).toBe(DRAWN);
    expect(run(PATHS)).toMatchObject({ dirs: 1, files: 3, dropped: 0 });
  });
  it('radice «.» con più voci, barre rovesciate, ./ e cartelle vuote', () => {
    expect(tree('./b\\c\nvuota/\n/a/../x')).toBe('.\n├── a/\n│   └── x\n├── b/\n│   └── c\n└── vuota/');
  });
  it('nome della radice scelto', () => {
    expect(tree('a', { root: 'progetto' })).toBe('progetto/\n└── a');
  });
  it('input vuoto', () => {
    expect(tree('')).toBe('');
    expect(tree(' \n\n')).toBe('');
  });
});

describe('testo rientrato', () => {
  it('riconosce il formato', () => {
    expect(detectMode(PATHS)).toBe('paths');
    expect(detectMode('a\n  b')).toBe('indent');
    expect(detectMode(DRAWN)).toBe('indent');
  });
  it('spazi, tabulazioni ed elenchi Markdown', () => {
    expect(tree('app\n  src\n    main.ts\n    util.ts\n  README.md')).toBe(DRAWN);
    expect(tree('app\n\tsrc\n\t\tmain.ts\n\t\tutil.ts\n\tREADME.md')).toBe(DRAWN);
    expect(tree('- app\n  - src\n    - main.ts\n    - util.ts\n  - README.md')).toBe(DRAWN);
  });
  it('rilegge il proprio disegno in ogni stile', () => {
    for (const style of ['unicode', 'ascii', 'bold', 'spaces', 'markdown'] as const) {
      expect(tree(tree(PATHS, { style }))).toBe(DRAWN);
    }
  });
  it('uscita di tree con radice «.» e riepilogo', () => {
    expect(tree('.\n├── a\n└── b\n\n0 directories, 2 files')).toBe('.\n├── a\n└── b');
  });
  it('percorsi dentro una riga', () => {
    expect(tree('app\n  src/lib\n    x.ts')).toBe('app/\n└── src/\n    └── lib/\n        └── x.ts');
  });
});

describe('opzioni', () => {
  it('stili', () => {
    expect(tree(PATHS, { style: 'ascii' }).split('\n')[2]).toBe('|   |-- main.ts');
    expect(tree(PATHS, { style: 'markdown', slash: false })).toBe('- app\n  - src\n    - main.ts\n    - util.ts\n  - README.md');
  });
  it('ordine: per nome con i numeri, o come scritto', () => {
    expect(tree('f10\nf2', { sort: 'name' })).toBe('.\n├── f2\n└── f10');
    expect(tree('z\na', { sort: 'input' })).toBe('.\n├── z\n└── a');
  });
  it('solo cartelle e profondità', () => {
    expect(tree(PATHS, { dirsOnly: true })).toBe('app/\n└── src/');
    expect(tree(PATHS, { depth: 1 })).toBe('app/\n├── src/\n└── README.md');
  });
  it('salta i nomi esclusi e il loro contenuto', () => {
    expect(tree('a/node_modules/x/y.js\na/i.ts\na/e.log', { ignore: 'node_modules, *.log' })).toBe('a/\n└── i.ts');
    expect(tree('a\n  node_modules\n    x\n  b', {})).toBe('a/\n└── b');
  });
  it('un nome con punto non è un carattere jolly', () => {
    expect(tree('xgit\n.git', { ignore: '.git' })).toBe('.\n└── xgit');
  });
});

describe('commenti', () => {
  it('allineati in colonna', () => {
    expect(tree('a/lungo-nome.ts # uno\na/b # due\na/c')).toBe(
      'a/\n├── b              # due\n├── c\n└── lungo-nome.ts  # uno',
    );
    expect(tree('x # nota', { marker: '//' })).toBe('.\n└── x  // nota');
  });
  it('un nome lunghissimo non allarga le altre righe', () => {
    const lines = tree(`${'a'.repeat(300)} # x\nb # y`).split('\n');
    expect(lines[2]).toBe(`└── b${' '.repeat(77)}# y`);
  });
  it('il cancelletto attaccato resta nel nome', () => {
    expect(tree('C#\nn #1')).toBe('.\n├── C#\n└── n #1');
  });
  it('larghezza di ideogrammi, emoji e accenti combinati', () => {
    expect(displayWidth('ab')).toBe(2);
    expect(displayWidth('漢字')).toBe(4);
    expect(displayWidth('📁')).toBe(2);
    expect(displayWidth('e\u0301')).toBe(1);
  });
});

describe('limiti', () => {
  it('troppe voci e troppa profondità', () => {
    const many = Array.from({ length: MAX_ENTRIES + 5 }, (_, i) => `f${i}`).join('\n');
    expect(run(many)).toMatchObject({ files: MAX_ENTRIES, dropped: 5 });
    expect(run('a/'.repeat(MAX_TREE_DEPTH + 1)).dropped).toBe(1);
  });
});

describe('cartella scelta', () => {
  it('toglie i nomi esclusi, ordina e taglia', () => {
    expect(folderPaths(['p/b', 'p/node_modules/x', 'p/a'], 'node_modules')).toEqual({ text: 'p/a\np/b', dropped: 0 });
    const many = Array.from({ length: MAX_ENTRIES + 2 }, (_, i) => `p/${i}`);
    expect(folderPaths(many, '').dropped).toBe(2);
  });
});
