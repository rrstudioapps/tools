// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Lettura di stack trace JavaScript (V8 e Firefox), Java, Python, .NET, PHP e Go. Logica pura.
 * Il testo arriva fino a 1 MB: le espressioni regolari sono ancorate e senza ripetizioni annidate.
 */

export const MAX_INPUT = 1_000_000;
/** Le righe più lunghe vengono troncate prima dell'analisi. */
export const MAX_LINE = 2000;
export const MAX_FRAMES = 5000;
export const MAX_BLOCKS = 100;
const MAX_MESSAGE_LINES = 20;

export type Lang = 'v8' | 'firefox' | 'java' | 'python' | 'dotnet' | 'php' | 'go';

export const LANG_NAMES: Record<Lang, string> = {
  v8: 'JavaScript (V8: Node, Chrome)', firefox: 'JavaScript (Firefox, Safari)', java: 'Java / Kotlin', python: 'Python',
  dotnet: '.NET', php: 'PHP', go: 'Go',
};

/**
 * Rapporto con il blocco stampato prima: `cause` = è la causa di quello sopra; `wrap` = sollevato a causa di quello sopra;
 * `during` = sollevato mentre si gestiva quello sopra; `suppressed` e `other` = a parte.
 */
export type Relation = 'main' | 'cause' | 'wrap' | 'during' | 'suppressed' | 'other';

export interface Frame {
  fn: string;
  file: string;
  line: number | null;
  column: number | null;
  /** Riga di codice riportata dalla trace (Python). */
  code: string;
  /** Riga originale, senza rientro. */
  raw: string;
  library: boolean;
}

export interface Block {
  type: string;
  message: string;
  relation: Relation;
  frames: Frame[];
  /** Righe che la trace stessa dichiara di aver omesso («... 3 more»). */
  omitted: number;
}

export interface Report {
  lang: Lang;
  blocks: Block[];
  /** Indice del blocco con l'errore originario. */
  root: number;
  /** Prima riga del proprio codice nell'errore originario (la più vicina al punto in cui è nato). */
  focus: Frame | null;
  truncated: boolean;
}

export interface Prefixes {
  /** Se non è vuoto, è «mio» solo ciò che corrisponde. */
  own: string[];
  /** Librerie in più rispetto a quelle riconosciute. */
  library: string[];
}

type Raw = Omit<Frame, 'library'>;

const frame = (raw: string, fn: string, file = '', line: number | null = null, column: number | null = null): Raw =>
  ({ raw, fn, file, line, column, code: '' });

const LOCATION = /:(\d+):(\d+)$/;

function located(raw: string, fn: string, location: string): Raw {
  const m = LOCATION.exec(location);
  return m ? frame(raw, fn, location.slice(0, m.index), Number(m[1]), Number(m[2])) : frame(raw, fn, location);
}

function javaFrame(t: string): Raw | null {
  if (!t.startsWith('at ')) return null;
  const open = t.indexOf('(');
  const close = t.indexOf(')', open + 1);
  if (open < 0 || close < 0) return null;
  const fn = t.slice(3, open);
  if (!fn || fn.includes(' ')) return null;
  // dopo la parentesi solo l'eventuale «~[libreria.jar:1.2]» dei log
  const tail = t.slice(close + 1).trim();
  if (tail && !tail.startsWith('[') && !tail.startsWith('~[')) return null;
  const inside = t.slice(open + 1, close);
  if (inside === 'Native Method' || inside === 'Unknown Source') return frame(t, fn);
  const m = /^([^:]+\.(?:java|kt|kts|scala|groovy|clj))(?::(\d+))?$/.exec(inside);
  return m ? frame(t, fn, m[1], m[2] ? Number(m[2]) : null) : null;
}

const DOTNET_LINE = /:(?:line|riga|Zeile|ligne|línea) (\d+)$/;

function dotnetFrame(t: string): Raw | null {
  if (!t.startsWith('at ') && !t.startsWith('in ')) return null;
  const open = t.indexOf('(');
  const close = t.indexOf(')', open + 1);
  if (open < 0 || close < 0) return null;
  const fn = t.slice(3, open);
  if (!fn.includes('.') || (fn.includes(' ') && !fn.includes('['))) return null;
  const tail = t.slice(close + 1);
  if (!tail) return frame(t, fn);
  // «at X.Y() in C:\src\Y.cs:line 12» (in italiano «in X.Y() in …:riga 12»)
  if (!tail.startsWith(' in ')) return null;
  const location = tail.slice(4);
  const m = DOTNET_LINE.exec(location);
  return m ? frame(t, fn, location.slice(0, m.index), Number(m[1])) : null;
}

function v8Frame(t: string): Raw | null {
  if (!t.startsWith('at ')) return null;
  let rest = t.slice(3);
  if (rest.endsWith(' {')) rest = rest.slice(0, -2);
  else if (rest.endsWith(',')) rest = rest.slice(0, -1);
  if (rest.startsWith('async ')) rest = rest.slice(6);
  const open = rest.indexOf(' (');
  if (open >= 0 && rest.endsWith(')')) {
    const location = rest.slice(open + 2, -1);
    if (!LOCATION.test(location) && !/^(?:native|<anonymous>|index \d+)$/.test(location)) return null;
    return located(t, rest.slice(0, open), location);
  }
  return LOCATION.test(rest) ? located(t, '', rest) : null;
}

function firefoxFrame(t: string): Raw | null {
  const at = t.indexOf('@');
  if (at < 0) return null;
  const location = t.slice(at + 1);
  if (!LOCATION.test(location)) return null;
  return located(t, t.slice(0, at), location);
}

const PY_FILE = /^File "([^"]*)", line (\d+)(?:, in (.*))?$/;
const PHP_FRAME = /^#\d+ (.*)$/;
const GO_FILE = /^(.+\.go):(\d+)(?: \+0x[0-9a-f]+)?(?: fp=0x.*)?$/;

/** Toglie il riquadro «  | » degli ExceptionGroup di Python. */
const pyLine = (l: string): string => l.replace(/^ *(?:\| |\|$|\+ |\+-[-+ \d]*)/, '');

export function detectLang(lines: string[]): Lang | null {
  const count: Record<Lang, number> = { python: 0, java: 0, dotnet: 0, v8: 0, firefox: 0, php: 0, go: 0 };
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (PY_FILE.test(pyLine(line).trim())) count.python++;
    else if (javaFrame(t)) count.java++;
    else if (dotnetFrame(t)) count.dotnet++;
    else if (v8Frame(t)) count.v8++;
    else if (firefoxFrame(t)) count.firefox++;
    else if (PHP_FRAME.test(t) && (t.endsWith('{main}') || t.includes('): ') || t.includes('[internal function]'))) count.php++;
    else if (/^\s/.test(line) && GO_FILE.test(t)) count.go++;
  }
  let best: Lang | null = null;
  for (const lang of Object.keys(count) as Lang[]) if (count[lang] > (best ? count[best] : 0)) best = lang;
  return best;
}

class Builder {
  readonly blocks: Block[] = [];
  truncated = false;
  private frames = 0;

  add(header: string, relation: Relation, exact = false): Block {
    const block: Block = { ...splitHeader(header, exact), relation, frames: [], omitted: 0 };
    if (this.blocks.length < MAX_BLOCKS) this.blocks.push(block);
    else this.truncated = true;
    return block;
  }

  push(block: Block, raw: Raw): void {
    if (this.frames >= MAX_FRAMES) {
      this.truncated = true;
      return;
    }
    this.frames++;
    block.frames.push({ ...raw, library: false });
  }
}

const EXCEPTION_NAME = /^[\w$.+`\\]*(?:Error|Exception|Throwable|Exit|Interrupt|Warning)$/;

const IDENTIFIER = /^[A-Za-z_$][\w$.+`\\]*$/;

/**
 * Divide «prefisso Tipo: messaggio» in tipo e messaggio; senza un tipo riconoscibile è tutto messaggio.
 * Con `exact` la riga è di sicuro l'intestazione di un errore: vale come tipo qualunque nome, anche senza «Error».
 */
function splitHeader(header: string, exact = false): { type: string; message: string } {
  const text = header.trim();
  const colon = text.indexOf(': ');
  const head = colon < 0 ? (text.endsWith(':') ? text.slice(0, -1) : text) : text.slice(0, colon);
  // Node aggiunge codice e proprietà: «TypeError [ERR_X]: …», «Error: … {»
  const bracket = head.indexOf(' [');
  const name = (bracket < 0 ? head : head.slice(0, bracket)).split(' ').pop() ?? '';
  if (!EXCEPTION_NAME.test(name) && !(exact && IDENTIFIER.test(head))) return { type: '', message: text };
  return { type: name, message: colon < 0 ? '' : text.slice(colon + 2) };
}

const MARKERS: [string, Relation][] = [['Caused by: ', 'cause'], ['[cause]: ', 'cause'], ['Suppressed: ', 'suppressed']];

/** Formati «at …»: JavaScript, Java e .NET. */
function parseAt(lines: string[], lang: 'v8' | 'firefox' | 'java' | 'dotnet', out: Builder): void {
  const parseFrame = { v8: v8Frame, firefox: firefoxFrame, java: javaFrame, dotnet: dotnetFrame }[lang];
  let block: Block | null = null;
  /** .NET: blocchi esterni in attesa della fine delle eccezioni interne. */
  const outer: Block[] = [];
  let lastText = '';
  let messageLines = 0;
  const open = (header: string, relation: Relation, exact = false): Block => {
    messageLines = 0;
    return (block = out.add(header, relation, exact));
  };
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    const found = parseFrame(t);
    if (found) {
      out.push(block ?? open(lastText, 'main'), found);
      continue;
    }
    const more = /^\.\.\. (\d+) (?:more|common frames omitted|lines matching)/.exec(t);
    if (more) {
      if (block) (block as Block).omitted += Number(more[1]);
      continue;
    }
    if (lang === 'dotnet') {
      if (t.startsWith('--- End of inner exception') || t.startsWith('--- Fine della traccia')) {
        block = outer.pop() ?? block;
        continue;
      }
      if (t.startsWith('---> ') || t.includes(' ---> ')) {
        const parts = t.split('---> ');
        if (parts[0].trim()) open(parts[0], 'main');
        for (const part of parts.slice(1)) {
          if (block) outer.push(block);
          open(part, 'cause', true);
        }
        continue;
      }
      if (t.startsWith('--- ')) continue;
    }
    const marker = MARKERS.find(([m]) => t.startsWith(m));
    if (marker) {
      // in Java la causa rientrata di un'eccezione soppressa fa parte di quella, non della catena principale
      const nested = lang === 'java' && /^\s/.test(line) && (block as Block | null)?.relation === 'suppressed';
      open(t.slice(marker[0].length).replace(/ \{$/, ''), nested ? 'suppressed' : marker[1], true);
      continue;
    }
    let text = t.replace(/^Uncaught (?:\(in promise\) )?/, '').replace(/ \{$/, '');
    // Node, errore senza righe proprie (AggregateError): «[Nome: messaggio] {»
    if (lang === 'v8' && text.startsWith('[') && text.endsWith(']') && splitHeader(text.slice(1, -1)).type) text = text.slice(1, -1);
    // le righe rientrate sono codice o proprietà, tranne gli errori di AggregateError stampati da Node
    if ((lang === 'v8' || !/^\s/.test(line)) && splitHeader(text).type) {
      // rientrato e senza «cause»: un errore dell'elenco di AggregateError
      open(text, /^\s/.test(line) && out.blocks.length ? 'other' : 'main');
    } else if (block && !(block as Block).frames.length && messageLines < MAX_MESSAGE_LINES) {
      (block as Block).message += `\n${t}`;
      messageLines++;
    }
    lastText = text;
  }
}

function parsePython(lines: string[], out: Builder): void {
  let block: Block | null = null;
  let relation: Relation = 'main';
  let last: Frame | null = null;
  let inMessage = false;
  let messageLines = 0;
  /** Dopo un separatore «+---- n ----» di ExceptionGroup la prossima riga può essere un altro errore. */
  let member = false;
  for (const original of lines) {
    if (/^ *\+-/.test(original)) {
      member = true;
      block = null;
      relation = 'other';
      inMessage = false;
      continue;
    }
    const line = pyLine(original);
    const t = line.trim();
    if (!t) {
      inMessage = false;
      continue;
    }
    if (t.startsWith('The above exception was the direct cause') || t.startsWith('During handling of the above exception')) {
      relation = t.startsWith('The') ? 'wrap' : 'during';
      block = null;
      inMessage = false;
      continue;
    }
    if (t === 'Traceback (most recent call last):' || t === 'Exception Group Traceback (most recent call last):') {
      block = out.add('', relation);
      relation = 'other';
      last = null;
      inMessage = false;
      continue;
    }
    const m = PY_FILE.exec(t);
    if (m) {
      // una riga File dopo il messaggio apre un errore nuovo (es. SyntaxError senza «Traceback»)
      if (!block || block.type || block.message) {
        block = out.add('', relation);
        relation = 'other';
      }
      const size: number = block.frames.length;
      out.push(block, frame(t, m[3] ?? '', m[1], Number(m[2])));
      last = block.frames.length > size ? block.frames[size] : null;
      inMessage = false;
      continue;
    }
    if (!block && member && !/^\s/.test(line)) block = out.add('', 'other');
    member = false;
    if (!block) continue;
    const repeated = /^\[Previous line repeated (\d+) more times?\]$/.exec(t);
    if (repeated) block.omitted += Number(repeated[1]);
    else if (/^\s/.test(line) && !inMessage) {
      // riga di codice; quelle di soli segni (^ e ~) si scartano
      if (last && !last.code && !/^[\^~ ]+$/.test(t)) last.code = t;
    } else if (inMessage) {
      if (messageLines++ < MAX_MESSAGE_LINES) block.message += `\n${t}`;
    } else if (!block.type && !block.message) {
      Object.assign(block, splitHeader(t, true));
      inMessage = true;
      messageLines = 0;
    }
  }
}

function parsePhp(lines: string[], out: Builder): void {
  let block: Block | null = null;
  let pending: string[] = [];
  const start = (): Block => {
    let i = pending.length - 1;
    while (i > 0 && !/Uncaught |Fatal error|^Next /.test(pending[i])) i--;
    let header = pending.slice(Math.max(i, 0), i + MAX_MESSAGE_LINES).join('\n');
    const relation: Relation = header.startsWith('Next ') ? 'wrap' : out.blocks.length ? 'other' : 'main';
    header = header.replace(/^Next /, '');
    const uncaught = header.indexOf('Uncaught ');
    if (uncaught >= 0) header = header.slice(uncaught + 9);
    let thrown: Raw | null = null;
    const at = header.lastIndexOf(' in ');
    if (at >= 0) {
      const location = header.slice(at + 4);
      const m = /(?::| on line )(\d+)$/.exec(location);
      if (m) {
        thrown = frame(`${location}`, '', location.slice(0, m.index), Number(m[1]));
        header = header.slice(0, at);
      }
    }
    const created = out.add(header, relation);
    if (thrown) out.push(created, thrown);
    pending = [];
    return created;
  };
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (t === 'Stack trace:') {
      block = start();
      continue;
    }
    const m = PHP_FRAME.exec(t);
    if (m) {
      block ??= start();
      const rest = m[1];
      if (rest === '{main}') {
        block = null;
        continue;
      }
      const colon = rest.indexOf(': ');
      const where = colon < 0 ? '' : rest.slice(0, colon);
      const fn = colon < 0 ? rest : rest.slice(colon + 2);
      const open = where.lastIndexOf('(');
      if (open >= 0 && where.endsWith(')')) out.push(block, frame(t, fn, where.slice(0, open), Number(where.slice(open + 1, -1)) || null));
      else out.push(block, frame(t, fn, where));
      continue;
    }
    if (!t.startsWith('thrown in ')) pending.push(t);
  }
}

function parseGo(lines: string[], out: Builder): void {
  let block: Block | null = null;
  let panic = '';
  let previous = '';
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (/^(?:panic|fatal error): /.test(t)) {
      panic = panic ? `${panic}\n${t}` : t;
    } else if (t.startsWith('[signal ')) panic += `\n${t}`;
    else if (/^goroutine \d+ .*:$/.test(t)) {
      const first: boolean = !out.blocks.length;
      block = out.add('', first ? 'main' : 'other');
      block.type = t.slice(0, -1);
      block.message = first ? panic : '';
    } else {
      const m = /^\s/.test(line) ? GO_FILE.exec(t) : null;
      if (!m) {
        previous = t;
        continue;
      }
      if (!block) {
        block = out.add('', 'main');
        block.message = panic;
      }
      let fn = previous;
      if (fn.startsWith('created by ')) fn = fn.slice(11).split(' in goroutine ')[0];
      else if (fn.endsWith(')')) fn = fn.slice(0, fn.lastIndexOf('('));
      out.push(block, frame(`${previous} ${t}`, fn, m[1], Number(m[2])));
    }
  }
}

const JAVA_LIBRARIES = [
  'java.', 'javax.', 'jakarta.', 'jdk.', 'sun.', 'com.sun.', 'kotlin.', 'kotlinx.', 'scala.', 'android.', 'androidx.', 'org.springframework.',
  'org.apache.', 'org.hibernate.', 'org.junit.', 'org.eclipse.', 'org.slf4j.', 'ch.qos.', 'io.netty.', 'com.fasterxml.', 'reactor.',
];

function builtInLibrary(lang: Lang, f: Raw): boolean {
  const file = f.file.replaceAll('\\', '/');
  switch (lang) {
    case 'v8':
    case 'firefox':
      return file.includes('node_modules/') || /^(?:node:|internal\/|chrome-extension:|moz-extension:|native$|<anonymous>$|index \d)/.test(file);
    case 'java': {
      const fn = f.fn.slice(f.fn.lastIndexOf('/') + 1);
      return JAVA_LIBRARIES.some((p) => fn.startsWith(p));
    }
    case 'python':
      return /site-packages|dist-packages|\/lib\/python|\/Python\d*\/Lib\/|^<frozen /.test(file);
    case 'dotnet':
      return /^(?:System|Microsoft|Newtonsoft)\./.test(f.fn);
    case 'php':
      return file.includes('/vendor/') || file === '[internal function]';
    case 'go':
      return /^(?:runtime|testing|net\/http)\.|^panic$/.test(f.fn) || /\/go\/src\/|\/go[\d.]*\/src\/|\/pkg\/mod\//.test(file);
  }
}

/** Prefissi scritti dall'utente, separati da spazi, virgole o righe. */
export function splitPrefixes(text: string): string[] {
  return text.split(/[\s,;]+/).filter(Boolean).slice(0, 50);
}

/** Un prefisso vale per l'inizio del nome della funzione o per una parte del percorso del file. */
const matches = (f: Raw, prefixes: string[]): boolean => prefixes.some((p) => f.fn.startsWith(p) || f.file.includes(p));

export function readTrace(input: string, prefixes: Prefixes = { own: [], library: [] }): Report | null {
  const cut = input.length > MAX_INPUT;
  const lines = input
    .slice(0, MAX_INPUT)
    // colori del terminale
    .replace(/\u001b\[[\d;]*m/g, '')
    .split(/\r\n|\r|\n/)
    .map((l) => (l.length > MAX_LINE ? l.slice(0, MAX_LINE) : l).trimEnd());
  const lang = detectLang(lines);
  if (!lang) return null;
  const out = new Builder();
  if (lang === 'python') parsePython(lines, out);
  else if (lang === 'php') parsePhp(lines, out);
  else if (lang === 'go') parseGo(lines, out);
  else parseAt(lines, lang, out);

  const { blocks } = out;
  for (const b of blocks) {
    for (const f of b.frames) {
      f.library = prefixes.own.length
        ? !matches(f, prefixes.own) || matches(f, prefixes.library)
        : matches(f, prefixes.library) || builtInLibrary(lang, f);
    }
  }
  // in Java, JavaScript e .NET la causa originaria è l'ultima della prima catena; negli altri formati è il primo blocco
  let root = 0;
  for (let i = 1; i < blocks.length && blocks[i].relation !== 'main' && blocks[i].relation !== 'other'; i++) {
    if (blocks[i].relation === 'cause') root = i;
  }
  const frames = blocks[root]?.frames ?? [];
  const nearest = lang === 'python' ? [...frames].reverse() : frames;
  return { lang, blocks, root, focus: nearest.find((f) => !f.library) ?? null, truncated: cut || out.truncated };
}

export interface Group {
  library: boolean;
  frames: { frame: Frame; times: number }[];
  /** Righe originali comprese nel gruppo (contando le ripetizioni). */
  total: number;
}

/** Riunisce le righe vicine dello stesso genere e le ripetizioni identiche (ricorsione). */
export function groupFrames(frames: Frame[]): Group[] {
  const groups: Group[] = [];
  for (const f of frames) {
    let group = groups[groups.length - 1];
    if (!group || group.library !== f.library) groups.push((group = { library: f.library, frames: [], total: 0 }));
    const last = group.frames[group.frames.length - 1];
    if (last && last.frame.raw === f.raw && last.frame.code === f.code) last.times++;
    else group.frames.push({ frame: f, times: 1 });
    group.total++;
  }
  return groups;
}

export interface CleanLabels {
  libraries: (count: number) => string;
  omitted: (count: number) => string;
  relation: (relation: Relation) => string;
}

/** Testo ripulito da copiare, nello stesso ordine dell'originale. */
export function cleanTrace(report: Report, hideLibraries: boolean, labels: CleanLabels): string {
  const out: string[] = [];
  for (const b of report.blocks) {
    if (out.length) out.push('', `# ${labels.relation(b.relation)}`);
    out.push([b.type, b.message].filter(Boolean).join(': '));
    for (const g of groupFrames(b.frames)) {
      if (g.library && hideLibraries) out.push(`    … ${labels.libraries(g.total)}`);
      else {
        for (const { frame: f, times } of g.frames) {
          out.push(`    ${f.raw}${times > 1 ? ` (×${times})` : ''}`);
          if (f.code) out.push(`        ${f.code}`);
        }
      }
    }
    if (b.omitted) out.push(`    … ${labels.omitted(b.omitted)}`);
  }
  return out.join('\n');
}

/** «file:riga:colonna», come si incolla in un editor. */
export function place(f: Frame): string {
  return [f.file, f.line, f.line === null ? null : f.column].filter((x) => x !== null && x !== '').join(':');
}
