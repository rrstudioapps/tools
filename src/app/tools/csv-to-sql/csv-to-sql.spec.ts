// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  CsvSqlError, MAX_ROWS, analyzeColumn, buildSql, columnNames, literal, parseDate, parseDateTime, quoteIdentifier, quoteString,
  quoteTable, readCsv, snakeCase, sqlFileName, type Options,
} from './csv-to-sql';

const base: Options = { dialect: 'postgresql', table: 'people', header: true, infer: true, create: true, emptyAsNull: true, batch: 100, names: 'keep', dates: 'dmy' };
const build = async (csv: string, o: Partial<Options> = {}) => buildSql(await readCsv(csv, 'auto'), { ...base, ...o });
const kind = (values: string[], commaAllowed = false) => analyzeColumn(values, { infer: true, dates: 'dmy', commaAllowed }).kind;

describe('lettura del CSV', () => {
  it('riconosce il separatore, toglie il BOM e tiene le righe di soli separatori', async () => {
    const data = await readCsv('\uFEFFa;b\n1;2\n;\n\n3;4\n', 'auto');
    expect(data.delimiter).toBe(';');
    expect(data.rows).toEqual([['a', 'b'], ['1', '2'], ['', ''], ['3', '4']]);
  });
  it('segnala le virgolette non chiuse', async () => {
    await expect(readCsv('a,b\n"x,1\n', 'auto')).rejects.toThrow('quote');
  });
});

describe('tipi', () => {
  it('interi, bigint e oltre il bigint', () => {
    expect(kind(['1', '-2', '0', ''])).toBe('integer');
    expect(kind(['2147483647', '-2147483648'])).toBe('integer');
    expect(kind(['2147483648'])).toBe('bigint');
    expect(kind(['9223372036854775807', '-9223372036854775808'])).toBe('bigint');
    expect(kind(['9223372036854775808'])).toBe('decimal');
    expect(kind(['1'.repeat(39)])).toBe('text');
  });
  it('zeri iniziali, spazi, esponenti e più sono testo', () => {
    for (const v of ['007', '00', '01.5', ' 1', '1 ', '+1', '1e3', '.5', '1.', '1,000.5']) expect(kind([v])).toBe('text');
    expect(kind(['12', '007'])).toBe('text');
  });
  it('decimali con precisione e scala, virgola solo se permessa e non mescolata', () => {
    expect(analyzeColumn(['1.5', '100', '-2.125'], { infer: true, dates: 'dmy', commaAllowed: false })).toMatchObject({ kind: 'decimal', precision: 6, scale: 3 });
    expect(kind(['1,5'], true)).toBe('decimal');
    expect(kind(['1,5'], false)).toBe('text');
    expect(kind(['1,5', '1.5'], true)).toBe('text');
  });
  it('booleani, date e date-ore', () => {
    expect(kind(['true', 'FALSE'])).toBe('boolean');
    expect(kind(['sì', 'no'])).toBe('text');
    expect(kind(['2026-01-31', '01/02/2026'])).toBe('date');
    expect(kind(['2026-01-31 10:20', '2026-02-01'])).toBe('datetime');
    expect(kind(['2026-01-31T10:20:00Z'])).toBe('text');
    expect(kind(['', ''])).toBe('text');
    expect(analyzeColumn(['1'], { infer: false, dates: 'dmy', commaAllowed: false }).kind).toBe('text');
  });
  it('date inesistenti e ordine giorno/mese', () => {
    expect(parseDate('2024-02-29', 'iso')).toBe('2024-02-29');
    expect(parseDate('2026-02-29', 'iso')).toBeNull();
    expect(parseDate('03/04/2026', 'dmy')).toBe('2026-04-03');
    expect(parseDate('03/04/2026', 'mdy')).toBe('2026-03-04');
    expect(parseDate('03/04/2026', 'iso')).toBeNull();
    expect(parseDate('12/25/2026', 'dmy')).toBeNull();
    expect(parseDateTime('2026-01-31T23:59:59.5')).toBe('2026-01-31 23:59:59.5');
    expect(parseDateTime('2026-01-31 24:00')).toBeNull();
  });
});

describe('quoting', () => {
  it('identificatori per dialetto', () => {
    expect(quoteIdentifier('a"b', 'postgresql')).toBe('"a""b"');
    expect(quoteIdentifier('a"b', 'sqlite')).toBe('"a""b"');
    expect(quoteIdentifier('a`b', 'mysql')).toBe('`a``b`');
    expect(quoteIdentifier('a]b', 'sqlserver')).toBe('[a]]b]');
    expect(quoteTable('sales.orders', 'postgresql')).toBe('"sales"."orders"');
    expect(quoteTable(' . ', 'mysql')).toBe('`data`');
  });
  it('testi: apice raddoppiato; la barra rovesciata si raddoppia solo in MySQL', () => {
    const v = "l'a\\b";
    expect(quoteString(v, 'postgresql')).toBe("'l''a\\b'");
    expect(quoteString(v, 'sqlite')).toBe("'l''a\\b'");
    expect(quoteString(v, 'sqlserver')).toBe("N'l''a\\b'");
    expect(quoteString(v, 'mysql')).toBe("'l''a\\\\b'");
    expect(quoteString("x\\' OR 1=1 --", 'mysql')).toBe("'x\\\\'' OR 1=1 --'");
    expect(quoteString('a\u0000b\u001a\r\n', 'mysql')).toBe("'a\\0b\\Z\\r\n'");
    expect(quoteString('a\u0000b', 'postgresql')).toBe("'ab'");
  });
  it('SQL Server: barra rovesciata a fine riga non unisce le righe', () => {
    expect(quoteString('a\\\nb', 'sqlserver')).toBe("N'a\\' + N'\nb'");
    expect(quoteString('a\\\r\n' + 'x'.repeat(4000), 'sqlserver').startsWith("CAST(N'a\\' AS NVARCHAR(MAX)) + N'")).toBe(true);
  });
  it('nomi di colonna vuoti, doppi, lunghi e snake_case', () => {
    expect(columnNames(['a', 'A', '', 'a\nb'], 'postgresql', 'keep')).toEqual(['a', 'A_2', 'col3', 'a b']);
    expect(columnNames(['Città di Nascita', 'firstName', '!!!'], 'mysql', 'snake')).toEqual(['citta_di_nascita', 'first_name', 'col3']);
    const long = columnNames(['è'.repeat(80), 'è'.repeat(80)], 'postgresql', 'keep');
    expect(long.map((n) => new TextEncoder().encode(n).length)).toEqual([62, 62]);
    expect(long[0]).not.toBe(long[1]);
    expect(snakeCase('  Order ID ')).toBe('order_id');
  });
});

describe('script', () => {
  const csv = 'id,name,price,active,born,cap\n1,"O\'Hara, Ann",9.50,true,31/01/1990,00100\n2,,10,false,,20100\n';

  it('PostgreSQL completo', async () => {
    const r = await build(csv);
    expect(r.rows).toBe(2);
    expect(r.sql).toBe(
      'CREATE TABLE "people" (\n  "id" INTEGER,\n  "name" TEXT,\n  "price" NUMERIC(4, 2),\n  "active" BOOLEAN,\n  "born" DATE,\n  "cap" TEXT\n);\n\n' +
        'INSERT INTO "people" ("id", "name", "price", "active", "born", "cap") VALUES\n' +
        "  (1, 'O''Hara, Ann', 9.50, TRUE, '1990-01-31', '00100'),\n  (2, NULL, 10, FALSE, NULL, '20100');\n",
    );
  });
  it('tipi e booleani negli altri dialetti', async () => {
    const types = async (dialect: Options['dialect']) => (await build(csv, { dialect })).columns.map((c) => c.sqlType);
    expect(await types('mysql')).toEqual(['INT', 'VARCHAR(255)', 'DECIMAL(4, 2)', 'BOOLEAN', 'DATE', 'VARCHAR(255)']);
    expect(await types('sqlite')).toEqual(['INTEGER', 'TEXT', 'NUMERIC', 'INTEGER', 'TEXT', 'TEXT']);
    expect(await types('sqlserver')).toEqual(['INT', 'NVARCHAR(255)', 'DECIMAL(4, 2)', 'BIT', 'DATE', 'NVARCHAR(255)']);
    expect((await build(csv, { dialect: 'sqlserver' })).sql).toContain("(2, NULL, 10, 0, NULL, N'20100')");
  });
  it('righe per INSERT, senza CREATE, senza intestazione', async () => {
    const r = await build('1\n2\n3\n', { header: false, create: false, batch: 2 });
    expect(r.sql.match(/INSERT INTO/g)).toHaveLength(2);
    expect(r.sql).not.toContain('CREATE');
    expect(r.columns[0].name).toBe('col1');
    const big = await build(['n', ...Array.from({ length: 1500 }, (_, i) => i)].join('\n'), { batch: 5000 });
    expect(big.sql.match(/INSERT INTO/g)).toHaveLength(2);
  });
  it('vuoti come testo vuoto se richiesto, ma NULL nelle colonne non testuali', () => {
    const o = { dialect: 'postgresql', dates: 'dmy', emptyAsNull: false } as const;
    expect(literal('', 'text', o)).toBe("''");
    expect(literal('', 'integer', o)).toBe('NULL');
    expect(literal('2026-01-02', 'datetime', o)).toBe("'2026-01-02 00:00:00'");
  });
  it('righe irregolari, solo intestazione, SQLite con molte cifre', async () => {
    const r = await build('a,b\n1\n1,2,3\n');
    expect(r.ragged).toBe(2);
    expect(r.columns.map((c) => c.name)).toEqual(['a', 'b', 'col3']);
    expect((await build('a,b\n')).sql).toBe('CREATE TABLE "people" (\n  "a" TEXT,\n  "b" TEXT\n);\n');
    expect((await build('v\n1234567890.1234567\n', { dialect: 'sqlite' })).columns[0].kind).toBe('text');
  });
  it('errori: vuoto e troppe righe', async () => {
    await expect(build('')).rejects.toThrow(CsvSqlError);
    expect(() => buildSql({ rows: Array.from({ length: MAX_ROWS + 2 }, () => ['1']), delimiter: ',' }, base)).toThrow('rows');
  });
  it('nome del file', () => {
    expect(sqlFileName('Sales.Orders 2026')).toBe('sales_orders_2026.sql');
    expect(sqlFileName('  ')).toBe('data.sql');
  });
});
