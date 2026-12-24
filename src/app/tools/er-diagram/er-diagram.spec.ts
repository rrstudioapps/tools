// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ERD_DICTIONARIES } from './er-diagram.i18n';
import { LIMITS, autoLayout, canvasSize, parseSchema, schemaSvg } from './er-diagram';

const PG = `
-- utenti
CREATE TABLE public.users (
  id serial PRIMARY KEY,
  email character varying(120) NOT NULL UNIQUE,
  created timestamp without time zone DEFAULT now() NOT NULL,
  tags text[] DEFAULT ARRAY['a']::text[]
);
CREATE TABLE IF NOT EXISTS orders (
  id bigint GENERATED ALWAYS AS IDENTITY,
  user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
  coupon int,
  total numeric(10,2) CHECK (total >= 0),
  CONSTRAINT orders_pk PRIMARY KEY (id)
);
ALTER TABLE ONLY orders ADD CONSTRAINT fk_c FOREIGN KEY (coupon) REFERENCES public.coupons(id) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE coupons (id int PRIMARY KEY, code text);
`;

const table = (sql: string, name: string) => parseSchema(sql).tables.find((t) => t.name === name)!;

describe('er-diagram: lettura', () => {
  it('PostgreSQL: tipi, chiavi, ALTER TABLE, nessuna nota', () => {
    const s = parseSchema(PG);
    expect(s.notes).toEqual([]);
    expect(s.tables.map((t) => t.name)).toEqual(['users', 'orders', 'coupons']);
    const users = s.tables[0];
    expect(users.columns.map((c) => c.type)).toEqual(['serial', 'character varying(120)', 'timestamp without time zone', 'text[]']);
    expect(users.columns.map((c) => c.notNull)).toEqual([true, true, true, false]);
    expect(users.uniques).toEqual([['email']]);
    expect(s.relations).toEqual([
      { from: 'orders', to: 'users', columns: ['user_id'], refColumns: ['id'], parent: '1', child: '0..N' },
      { from: 'orders', to: 'coupons', columns: ['coupon'], refColumns: ['id'], parent: '0..1', child: '0..N' },
    ]);
    expect(s.tables[1].columns[3].type).toBe('numeric(10,2)');
  });

  it('MySQL: backtick, KEY, indice unico e commenti', () => {
    const s = parseSchema(`# dump
CREATE TABLE \`a\` (
  \`id\` int(11) unsigned NOT NULL AUTO_INCREMENT COMMENT 'x, y;',
  \`key\` varchar(10) DEFAULT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`k\` (\`key\`),
  UNIQUE KEY \`u\` (\`key\`(5))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE b (a_id int(11) NOT NULL, /* c */ UNIQUE (a_id), FOREIGN KEY fk (a_id) REFERENCES a (id) ON UPDATE CASCADE);`);
    expect(s.tables[0].columns.map((c) => c.name)).toEqual(['id', 'key']);
    expect(s.tables[0].columns[0].type).toBe('int(11) unsigned');
    expect(s.tables[0].uniques).toEqual([['key']]);
    expect(s.relations[0].child).toBe('0..1');
    expect(s.notes.map((n) => [n.code, n.line])).toEqual([['index', 6]]);
  });

  it('SQL Server: parentesi quadre, IDENTITY, GO, ADD con più colonne', () => {
    const s = parseSchema(`CREATE TABLE [dbo].[Cliente] (
  [Id] [int] IDENTITY(1,1) NOT NULL,
  [Nome ]]x] [nvarchar](50) NULL,
  CONSTRAINT [PK_C] PRIMARY KEY CLUSTERED ([Id] ASC)
)
GO
CREATE TABLE [dbo].[Riga] ([ClienteId] int NOT NULL)
GO
ALTER TABLE [dbo].[Riga] WITH CHECK ADD CONSTRAINT [FK] FOREIGN KEY([ClienteId])
REFERENCES [dbo].[Cliente] ([Id])
GO
ALTER TABLE Riga ADD a int, b int
GO`);
    expect(s.notes).toEqual([]);
    expect(s.tables[0].columns.map((c) => c.name)).toEqual(['Id', 'Nome ]x']);
    expect(s.tables[0].columns[1].type).toBe('nvarchar(50)');
    expect(s.tables[1].columns.map((c) => c.name)).toEqual(['ClienteId', 'a', 'b']);
    expect(s.relations).toHaveLength(1);
  });

  it('opzioni di indice e filegroup non sono parti perse', () => {
    const s = parseSchema('CREATE TABLE a (id int, CONSTRAINT p PRIMARY KEY CLUSTERED (id ASC) WITH (PAD_INDEX = OFF) ON [PRIMARY], UNIQUE KEY u (id) USING BTREE) ON [PRIMARY]');
    expect(s.notes).toEqual([]);
    expect(s.tables[0].primary).toEqual(['id']);
  });

  it('SQLite: colonne senza tipo, virgolette, riferimento a sé stessa, indice unico', () => {
    const s = parseSchema('CREATE TABLE "nodo ""x""" (id INTEGER PRIMARY KEY AUTOINCREMENT, padre REFERENCES "nodo ""x"""(id), v);\nCREATE UNIQUE INDEX u ON "nodo ""x""" (v);');
    expect(s.tables[0].name).toBe('nodo "x"');
    expect(s.tables[0].columns[2]).toEqual({ name: 'v', type: '', notNull: false });
    expect(s.tables[0].uniques).toEqual([['v']]);
    expect(s.relations[0]).toMatchObject({ from: 'nodo "x"', to: 'nodo "x"', parent: '0..1' });
  });

  it('chiave esterna composta che fa parte di una chiave primaria', () => {
    const s = parseSchema('CREATE TABLE a (x int, y int, PRIMARY KEY (x, y));\nCREATE TABLE b (x int, y int, z int, PRIMARY KEY (x,y,z), FOREIGN KEY (x,y) REFERENCES a);');
    expect(s.relations[0]).toMatchObject({ refColumns: ['x', 'y'], parent: '1', child: '0..N' });
  });

  it('dichiara ciò che non legge, con la riga', () => {
    const s = parseSchema(`CREATE VIEW v AS SELECT 1;
INSERT INTO t VALUES (1);
CREATE TABLE t (id int, CHECK (id > 0), LIKE altra, c int REFERENCES manca(id), d int NOT NULL strano);
CREATE TABLE t (x int);
ALTER TABLE nessuna ADD x int;
CREATE TABLE u (a int, FOREIGN KEY (zz) REFERENCES t (id));`);
    expect(s.notes.map((n) => n.code)).toEqual(['statement', 'statement', 'check', 'part', 'part', 'noTable', 'duplicate', 'noTable', 'noColumn']);
    expect(s.notes[0].line).toBe(1);
    expect(s.notes.find((n) => n.code === 'duplicate')!.line).toBe(4);
    expect(table('CREATE TABLE t (id int, d int strano)', 't').columns).toHaveLength(2);
  });

  it('testi rovinati non bloccano le tabelle successive', () => {
    const s = parseSchema('CREATE TABLE a (id int,\nCREATE TABLE b (id int);');
    expect(s.tables.map((t) => t.name)).toEqual(['b']);
    expect(s.notes[0].code).toBe('statement');
    expect(parseSchema("CREATE TABLE a (id int DEFAULT 'x);").notes.map((n) => n.code)).toContain('open');
    expect(parseSchema('').tables).toEqual([]);
  });

  it('limite di tabelle', () => {
    const sql = Array.from({ length: LIMITS.tables + 2 }, (_, i) => `CREATE TABLE t${i} (id int);`).join('\n');
    const s = parseSchema(sql);
    expect(s.tables).toHaveLength(LIMITS.tables);
    expect(s.notes.filter((n) => n.code === 'limit')).toHaveLength(2);
  });
});

describe('er-diagram: disegno', () => {
  it('nessuna tabella si sovrappone, anche con cicli e molte tabelle isolate', () => {
    const many = Array.from({ length: 30 }, (_, i) => `CREATE TABLE s${i} (id int, a int, b int, c int);`).join('');
    const s = parseSchema(PG + many + 'CREATE TABLE p (id int primary key, q int references q(id)); CREATE TABLE q (id int primary key, p int references p(id));');
    const boxes = autoLayout(s);
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    const size = canvasSize(boxes);
    expect(boxes.every((b) => b.x + b.width <= size.width && b.y + b.height <= size.height)).toBe(true);
  });

  it('i nomi sono sempre con escape', () => {
    const s = parseSchema('CREATE TABLE "<script>" ("a&b" "x<y")');
    const svg = schemaSvg(s, autoLayout(s));
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('a&#38;b');
  });
});

it('er-diagram: gli esempi delle due lingue si leggono per intero', () => {
  for (const lang of ['it', 'en'] as const) {
    const s = parseSchema(ERD_DICTIONARIES[lang]['erd.example']);
    expect([s.tables.length, s.relations.length, s.notes.length]).toEqual([3, 2, 0]);
  }
});
