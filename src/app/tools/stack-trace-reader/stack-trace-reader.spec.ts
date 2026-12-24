// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { cleanTrace, groupFrames, place, readTrace, splitPrefixes, MAX_INPUT } from './stack-trace-reader';

// Node 24, uscita vera di un errore con causa non gestito
const NODE = `/app/a.js:4
  catch (e) { throw new Error('Request failed', { cause: e }); }
              ^

Error: Request failed
    at load (/app/a.js:4:21)
    at Object.<anonymous> (/app/a.js:6:1)
    ... 5 lines matching cause stack trace ...
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
    at node:internal/main/run_main_module:33:47 {
  [cause]: SyntaxError: Expected property name or '}' in JSON at position 1 (line 1 column 2)
      at JSON.parse (<anonymous>)
      at parse (/app/a.js:1:33)
      at load (/app/a.js:3:9)
      at Module._compile (node:internal/modules/cjs/loader:1929:14)
}

Node.js v24.22.0`;

// Python 3.12, uscita vera
const PYTHON = `Traceback (most recent call last):
  File "/app/a.py", line 6, in main
    read({})
  File "/app/a.py", line 2, in read
    return d["port"]
           ~^^^^^^^^
KeyError: 'port'

The above exception was the direct cause of the following exception:

Traceback (most recent call last):
  File "/app/a.py", line 10, in <module>
    main()
  File "/app/a.py", line 8, in main
    raise RuntimeError("configuration not valid") from e
RuntimeError: configuration not valid`;

const JAVA = `Exception in thread "main" java.lang.IllegalStateException: cannot start
\tat com.example.App.start(App.java:12)
\tat com.example.App.main(App.java:5)
Caused by: java.io.UncheckedIOException: config
\tat com.example.Config.load(Config.java:30)
\tat java.base/java.util.ArrayList.forEach(ArrayList.java:1511)
\tat com.example.App.start(App.java:10)
\t... 1 more
Caused by: java.nio.file.NoSuchFileException: /etc/app.yml
\tat java.base/sun.nio.fs.UnixException.translateToIOException(UnixException.java:92)
\tat java.base/sun.nio.fs.UnixFileSystemProvider.newByteChannel(UnixFileSystemProvider.java:261)
\tat com.example.Config.read(Config.java:41) ~[app.jar:1.0]
\t... 3 more`;

const DOTNET = `Unhandled exception. System.InvalidOperationException: Cannot load the order
 ---> System.NullReferenceException: Object reference not set to an instance of an object.
   at Shop.Repo.Load(Int32 id) in /src/Repo.cs:line 12
   --- End of inner exception stack trace ---
   at System.Threading.Tasks.Task.Run()
   at Shop.Service.Get(Int32 id) in C:\\src\\Service.cs:line 30
   at Program.<Main>$(String[] args) in /src/Program.cs:line 3`;

const PHP = `PHP Fatal error:  Uncaught InvalidArgumentException: bad id in /srv/app/Repo.php:14
Stack trace:
#0 /srv/app/vendor/lib/Container.php(52): App\\Repo->find()
#1 /srv/app/index.php(9): App\\Service->get()
#2 [internal function]: App\\boot()
#3 {main}

Next RuntimeException: cannot load in /srv/app/Service.php:22
Stack trace:
#0 /srv/app/index.php(9): App\\Service->get()
#1 {main}
  thrown in /srv/app/Service.php on line 22`;

const GO = `panic: runtime error: index out of range [5] with length 0
[signal SIGSEGV: segmentation violation code=0x1 addr=0x0 pc=0x45]

goroutine 1 [running]:
panic({0x45a0e0?, 0xc000012000?})
\t/usr/local/go/src/runtime/panic.go:770 +0x132
main.load(...)
\t/home/u/app/main.go:7
main.main()
\t/home/u/app/main.go:12 +0x1d
created by main.start in goroutine 1
\t/home/u/app/main.go:20 +0x5a
exit status 2`;

const FIREFOX = `Uncaught TypeError: can't access property "name", user is undefined
getName@http://localhost:3000/src/user.js:3:15
async*load/<@http://localhost:3000/node_modules/@acme/core/index.js:10:5
@http://localhost:3000/src/main.js:1:1`;

describe('riconoscimento e causa originaria', () => {
  it('Node con causa', () => {
    const r = readTrace(NODE)!;
    expect(r.lang).toBe('v8');
    expect(r.blocks.map((b) => [b.type, b.relation, b.frames.length])).toEqual([['Error', 'main', 4], ['SyntaxError', 'cause', 4]]);
    expect(r.blocks[0].omitted).toBe(5);
    expect(r.root).toBe(1);
    expect(place(r.focus!)).toBe('/app/a.js:1:33');
    expect(r.blocks[0].frames.map((f) => f.library)).toEqual([false, false, true, true]);
  });
  it('Node: AggregateError, uscita vera', () => {
    const r = readTrace(`[AggregateError: All promises were rejected] {
  [errors]: [
    TypeError: uno
        at f (/app/b.js:1:27)
        at node:internal/main/run_main_module:33:47,
    RangeError: due
        at g (/app/b.js:2:27)
  ]
}`)!;
    expect(r.blocks.map((b) => [b.type, b.relation, b.frames.length])).toEqual([['AggregateError', 'main', 0], ['TypeError', 'other', 2], ['RangeError', 'other', 1]]);
    expect(r.root).toBe(0);
  });
  it('Python: ExceptionGroup, uscita vera', () => {
    const r = readTrace(`  + Exception Group Traceback (most recent call last):
  |   File "/app/c.py", line 9, in <module>
  |     b()
  | ExceptionGroup: gruppo (2 sub-exceptions)
  +-+---------------- 1 ----------------
    | OSError: x
    +---------------- 2 ----------------
    | KeyError: 'y'
    +------------------------------------`)!;
    expect(r.blocks.map((b) => [b.type, b.message])).toEqual([['ExceptionGroup', 'gruppo (2 sub-exceptions)'], ['OSError', 'x'], ['KeyError', "'y'"]]);
  });
  it('tipi senza «Error» nel nome', () => {
    expect(readTrace('Traceback (most recent call last):\n  File "a.py", line 1, in f\nStopIteration')!.blocks[0].type).toBe('StopIteration');
    expect(readTrace('a.Boom: x\n\tat a.B.c(B.java:1)\nCaused by: a.Fault: y\n\tat a.B.d(B.java:2)')!.blocks[1].type).toBe('a.Fault');
  });
  it('Firefox', () => {
    const r = readTrace(FIREFOX)!;
    expect(r.lang).toBe('firefox');
    expect(r.blocks[0].type).toBe('TypeError');
    expect(r.blocks[0].frames.map((f) => [f.fn, f.line, f.library])).toEqual([['getName', 3, false], ['async*load/<', 10, true], ['', 1, false]]);
  });
  it('Java con più Caused by', () => {
    const r = readTrace(JAVA)!;
    expect(r.lang).toBe('java');
    expect(r.blocks.map((b) => b.relation)).toEqual(['main', 'cause', 'cause']);
    expect(r.blocks[r.root]).toMatchObject({ type: 'java.nio.file.NoSuchFileException', message: '/etc/app.yml', omitted: 3 });
    expect(place(r.focus!)).toBe('Config.java:41');
  });
  it('Java: la causa di un’eccezione soppressa non diventa l’origine', () => {
    const r = readTrace('a.AException: x\n\tat a.B.c(B.java:1)\n\tSuppressed: a.BException: y\n\t\tat a.B.d(B.java:2)\n\tCaused by: a.CException: z\n\t\tat a.B.e(B.java:3)')!;
    expect(r.root).toBe(0);
  });
  it('Python: la causa è il primo blocco e la riga utile è l’ultima', () => {
    const r = readTrace(PYTHON)!;
    expect(r.lang).toBe('python');
    expect(r.blocks.map((b) => [b.type, b.message, b.relation])).toEqual([
      ['KeyError', "'port'", 'main'],
      ['RuntimeError', 'configuration not valid', 'wrap'],
    ]);
    expect(r.root).toBe(0);
    expect(r.focus).toMatchObject({ fn: 'read', line: 2, code: 'return d["port"]' });
  });
  it('Python: SyntaxError e ricorsione', () => {
    const s = readTrace('  File "/app/x.py", line 1\n    def (:\n        ^\nSyntaxError: invalid syntax')!;
    expect(s.blocks[0]).toMatchObject({ type: 'SyntaxError', message: 'invalid syntax' });
    const r = readTrace('Traceback (most recent call last):\n  File "a.py", line 2, in f\n    f()\n  [Previous line repeated 996 more times]\nRecursionError: maximum recursion depth exceeded')!;
    expect(r.blocks[0].omitted).toBe(996);
  });
  it('.NET: eccezione interna', () => {
    const r = readTrace(DOTNET)!;
    expect(r.lang).toBe('dotnet');
    expect(r.blocks.map((b) => [b.type, b.relation, b.frames.length])).toEqual([
      ['System.InvalidOperationException', 'main', 3],
      ['System.NullReferenceException', 'cause', 1],
    ]);
    expect(r.root).toBe(1);
    expect(place(r.focus!)).toBe('/src/Repo.cs:12');
    expect(r.blocks[0].frames[1].file).toBe('C:\\src\\Service.cs');
  });
  it('PHP con eccezioni concatenate', () => {
    const r = readTrace(PHP)!;
    expect(r.lang).toBe('php');
    expect(r.blocks.map((b) => [b.type, b.message, b.relation])).toEqual([
      ['InvalidArgumentException', 'bad id', 'main'],
      ['RuntimeException', 'cannot load', 'wrap'],
    ]);
    expect(r.blocks[0].frames.map((f) => [place(f), f.library])).toEqual([
      ['/srv/app/Repo.php:14', false], ['/srv/app/vendor/lib/Container.php:52', true], ['/srv/app/index.php:9', false], ['[internal function]', true],
    ]);
    expect(r.root).toBe(0);
  });
  it('Go', () => {
    const r = readTrace(GO)!;
    expect(r.lang).toBe('go');
    expect(r.blocks[0].type).toBe('goroutine 1 [running]');
    expect(r.blocks[0].message).toContain('index out of range');
    expect(r.blocks[0].frames.map((f) => [f.fn, f.library])).toEqual([['panic', true], ['main.load', false], ['main.main', false], ['main.start', false]]);
    expect(place(r.focus!)).toBe('/home/u/app/main.go:7');
  });
  it('testo che non è una stack trace, prefissi di log e colori', () => {
    expect(readTrace('solo del testo\ncon due righe')).toBeNull();
    expect(readTrace('')).toBeNull();
    const r = readTrace('2026-01-01 10:00:00 ERROR something failed\n\u001b[31m    at run (/app/x.js:1:2)\u001b[0m')!;
    expect(r.blocks[0].message).toContain('something failed');
    expect(r.blocks[0].frames).toHaveLength(1);
  });
});

describe('prefissi, gruppi e copia', () => {
  it('prefissi del proprio codice e delle librerie', () => {
    expect(splitPrefixes(' com.example, /src/\nx ')).toEqual(['com.example', '/src/', 'x']);
    const own = readTrace(JAVA, { own: ['com.example.Config'], library: [] })!;
    expect(own.blocks[0].frames.every((f) => f.library)).toBe(true);
    expect(own.focus?.fn).toBe('com.example.Config.read');
    const lib = readTrace(JAVA, { own: [], library: ['com.example.Config'] })!;
    expect(lib.focus).toBeNull();
  });
  it('raggruppa librerie e ripetizioni', () => {
    const line = '    at loop (/app/x.js:1:2)\n';
    const r = readTrace(`Error: x\n${line}${line}${line}    at a (node:fs:1:1)`)!;
    const g = groupFrames(r.blocks[0].frames);
    expect(g.map((x) => [x.library, x.total, x.frames.length])).toEqual([[false, 3, 1], [true, 1, 1]]);
  });
  it('testo ripulito', () => {
    const text = cleanTrace(readTrace(PYTHON)!, true, { libraries: (n) => `${n} lib`, omitted: (n) => `${n} om`, relation: (x) => x });
    expect(text).toContain("KeyError: 'port'\n    File \"/app/a.py\", line 6, in main\n        read({})");
    expect(text).toContain('# wrap\nRuntimeError');
    const node = cleanTrace(readTrace(NODE)!, true, { libraries: (n) => `${n} lib`, omitted: (n) => `${n} om`, relation: (x) => x });
    expect(node).toContain('… 2 lib\n    … 5 om');
  });
});

describe('input grandi o ostili', () => {
  const fast = (text: string): void => {
    const start = performance.now();
    readTrace(text);
    expect(performance.now() - start).toBeLessThan(3000);
  };
  const fill = (unit: string): string => unit.repeat(Math.ceil(MAX_INPUT / unit.length)).slice(0, MAX_INPUT);
  it('righe lunghissime e ripetitive restano veloci', () => {
    fast(fill(' '));
    fast(fill(':1'));
    fast(fill('at a (') + ':1:1');
    fast(fill(`at ${'('.repeat(1990)}\n`));
    fast(fill(`${':1'.repeat(995)}x\n`));
    fast(fill(`File "${'a'.repeat(1990)}\n`));
    fast(fill(`\t${'.go:1 +0x'.repeat(200)}\n`));
    fast(fill(`Error${'.Error'.repeat(300)}x\n`));
    fast(fill(`${' '.repeat(1990)}x\n`));
    fast(fill(`#1 ${'): '.repeat(600)}\n`));
  });
  it('limita le righe lette', () => {
    const r = readTrace('    at a (/x.js:1:1)\n'.repeat(20_000))!;
    expect(r.blocks[0].frames).toHaveLength(5000);
    expect(r.truncated).toBe(true);
  });
});
