// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { normalizeNewlines, parseXml } from '../xml-formatter/xml';
import type { XmlError, XmlNode } from '../xml-formatter/xml';
import { inferValue } from '../xml-json-converter/xml-json';
import type { Json } from '../xml-json-converter/xml-json';
import { unescapeXml } from '../xml-viewer/xml-tree';

/**
 * Da `app.config` / `web.config` di .NET Framework a `appsettings.json` di .NET (Core / 5+). Si convertono `appSettings`,
 * `connectionStrings`, `applicationSettings`/`userSettings`, il CORS di IIS (`system.webServer/cors`), la posta
 * (`system.net/mailSettings/smtp`) e le sezioni personalizzate dichiarate in `configSections`. Funzionano anche i file
 * che contengono un solo frammento (`connections.config`, `appSettings.config`…); il resto (WCF, `system.web`, binding redirect…) non ha un equivalente diretto e viene
 * solo elencato, con un suggerimento su dove va a finire in .NET moderno.
 */

export interface ConfigOptions {
  /** Separatore che crea oggetti annidati nelle chiavi di appSettings (`A:B` → `{ A: { B } }`). */
  nest: 'colon' | 'dot' | 'none';
  /** Dove vanno le chiavi di appSettings: in cima al file o dentro `AppSettings`. */
  wrap: 'root' | 'section';
  /** «true», «false» e i numeri canonici diventano booleani e numeri (le stringhe di connessione restano testo). */
  infer: boolean;
  /** Converte anche le sezioni personalizzate in modo generico. */
  custom: boolean;
  /** Sostituisce con `***` password e chiavi segrete. */
  maskSecrets: boolean;
  /** Rientro (0 = una riga sola). */
  indent: number;
}

export const DEFAULT_OPTIONS: ConfigOptions = {
  nest: 'colon',
  wrap: 'root',
  infer: true,
  custom: true,
  maskSecrets: false,
  indent: 2,
};

export const MAX_CONFIG_CHARS = 5 * 1024 * 1024;
export const MASK = '***';

export type ManualHint = 'startup' | 'runtime' | 'web' | 'iis' | 'wcf' | 'ef' | 'diag' | 'net' | 'log' | 'location' | 'custom' | 'generic';

export interface ManualItem {
  /** Nome dell'elemento nel file. */
  name: string;
  hint: ManualHint;
}

export type ConfigWarning =
  | { code: 'duplicate'; key: string }
  | { code: 'conflict'; key: string }
  | { code: 'external'; attr: string; section: string }
  | { code: 'removeClear'; section: string }
  | { code: 'skipped'; n: number }
  | { code: 'transform' }
  | { code: 'secret'; n: number; names: string };

export interface ConfigStats {
  appSettings: number;
  connectionStrings: number;
  settings: number;
  custom: number;
  /** Origini CORS convertite. */
  cors: number;
  /** Impostazioni SMTP convertite (0 o più sezioni `smtp`). */
  mail: number;
}

export type ConfigError = { code: 'xml'; error: XmlError } | { code: 'notConfig'; name: string };

export type ConfigResult =
  | { ok: true; json: Json; text: string; warnings: ConfigWarning[]; manual: ManualItem[]; stats: ConfigStats }
  | { ok: false; error: ConfigError };

type El = Extract<XmlNode, { t: 'el' }>;
type Obj = { [k: string]: Json };

const newObj = (): Obj => Object.create(null) as Obj;
const isObj = (x: Json | undefined): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const kids = (el: El): El[] => el.children.filter((c): c is El => c.t === 'el');

function attr(el: El, name: string): string | undefined {
  const a = el.attrs.find((x) => x.name === name);
  return a ? unescapeXml(a.value) : undefined;
}

function textOf(el: El): string {
  return el.children
    .map((c) => (c.t === 'text' ? unescapeXml(c.value) : c.t === 'cdata' ? c.raw.slice(9, -3) : ''))
    .join('');
}

/** Sezioni che il framework gestisce da sé: si elencano a parte con un suggerimento. */
const MANUAL_HINTS: Record<string, ManualHint> = {
  startup: 'startup',
  supportedRuntime: 'startup',
  runtime: 'runtime',
  'system.web': 'web',
  'system.web.extensions': 'web',
  'system.serviceModel': 'wcf',
  entityFramework: 'ef',
  'system.diagnostics': 'diag',
  location: 'location',
  log4net: 'log',
  nlog: 'log',
};
const HANDLED = new Set(['configSections', 'appSettings', 'connectionStrings', 'applicationSettings', 'userSettings']);
/** Elementi che, da soli in un file (connections.config, appSettings.config, cors.config…), si convertono come se stessero in <configuration>. */
const FRAGMENT_ROOTS = new Set(['appSettings', 'connectionStrings', 'applicationSettings', 'userSettings', 'system.net', 'system.webServer', 'cors', 'mailSettings', 'smtp']);

const SECRET_KEY_RE = /(password|passwd|pwd|secret|token$|api[-_. ]?key|account[-_. ]?key|access[-_. ]?key|private[-_. ]?key)/i;
const SECRET_CONN_RE = /\b(password|pwd|account\s*key|shared\s*access\s*key|access\s*key|secret|client\s*secret)\s*=\s*("[^"]*"|'[^']*'|[^;]*)/gi;

class Ctx {
  readonly warnings: ConfigWarning[] = [];
  readonly secrets: string[] = [];
  readonly stats: ConfigStats = { appSettings: 0, connectionStrings: 0, settings: 0, custom: 0, cors: 0, mail: 0 };
  constructor(readonly o: ConfigOptions) {}
  val(s: string): Json {
    return this.o.infer ? inferValue(s) : s;
  }
}

function setPath(root: Obj, parts: string[], value: Json, ctx: Ctx, label: string): void {
  let cur = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const next = cur[parts[i]];
    if (next === undefined) {
      const o = newObj();
      cur[parts[i]] = o;
      cur = o;
    } else if (isObj(next)) {
      cur = next;
    } else {
      ctx.warnings.push({ code: 'conflict', key: label });
      return;
    }
  }
  const last = parts[parts.length - 1];
  const prev = cur[last];
  if (prev !== undefined) {
    ctx.warnings.push({ code: isObj(prev) ? 'conflict' : 'duplicate', key: label });
    if (isObj(prev)) return;
  }
  cur[last] = value;
}

function splitKey(key: string, nest: ConfigOptions['nest']): string[] {
  if (nest === 'none') return [key];
  const parts = key.split(nest === 'colon' ? ':' : '.');
  return parts.some((p) => p === '') ? [key] : parts;
}

function externalWarning(el: El, ctx: Ctx): void {
  for (const a of ['file', 'configSource']) {
    if (attr(el, a) !== undefined) ctx.warnings.push({ code: 'external', attr: a, section: el.name });
  }
}

function addEntries(section: El, ctx: Ctx, onAdd: (el: El) => void): void {
  externalWarning(section, ctx);
  let removed = false;
  for (const k of kids(section)) {
    if (k.name === 'add') onAdd(k);
    else if (k.name === 'remove' || k.name === 'clear') removed = true;
  }
  if (removed) ctx.warnings.push({ code: 'removeClear', section: section.name });
}

function convertAppSettings(section: El, target: Obj, ctx: Ctx): void {
  let skipped = 0;
  addEntries(section, ctx, (el) => {
    const key = attr(el, 'key');
    if (key === undefined || key === '') {
      skipped++;
      return;
    }
    let value = attr(el, 'value') ?? '';
    if (SECRET_KEY_RE.test(key)) {
      ctx.secrets.push(key);
      if (ctx.o.maskSecrets) value = MASK;
    }
    ctx.stats.appSettings++;
    const parts = splitKey(key, ctx.o.nest);
    // «***» resta testo, anche con la conversione dei tipi
    setPath(target, parts, value === MASK ? value : ctx.val(value), ctx, key);
  });
  if (skipped) ctx.warnings.push({ code: 'skipped', n: skipped });
}

function maskConnection(cs: string, name: string, ctx: Ctx): string {
  let found = false;
  const out = cs.replace(SECRET_CONN_RE, (m, k: string) => {
    found = true;
    return ctx.o.maskSecrets ? `${k}=${MASK}` : m;
  });
  if (found) ctx.secrets.push(name);
  return out;
}

function convertConnectionStrings(section: El, target: Obj, ctx: Ctx): void {
  let skipped = 0;
  addEntries(section, ctx, (el) => {
    const name = attr(el, 'name');
    const cs = attr(el, 'connectionString');
    if (!name || cs === undefined) {
      skipped++;
      return;
    }
    ctx.stats.connectionStrings++;
    // il nome non si spezza: «Db:Main» resta una chiave sola
    setPath(target, [name], maskConnection(cs, name, ctx), ctx, name);
  });
  if (skipped) ctx.warnings.push({ code: 'skipped', n: skipped });
}

/** `applicationSettings` e `userSettings` di Visual Studio: gruppo → `<setting name><value>`. */
function convertSettings(section: El, ctx: Ctx): Obj {
  const out = newObj();
  externalWarning(section, ctx);
  for (const group of kids(section)) {
    const g = newObj();
    for (const s of kids(group)) {
      if (s.name !== 'setting') continue;
      const name = attr(s, 'name');
      const v = kids(s).find((x) => x.name === 'value');
      if (!name || !v) continue;
      ctx.stats.settings++;
      let value = textOf(v).trim();
      if (SECRET_KEY_RE.test(name)) {
        ctx.secrets.push(name);
        if (ctx.o.maskSecrets) value = MASK;
      }
      g[name] = value === MASK ? value : ctx.val(value);
    }
    // «App.Properties.Settings» → «Settings»; se due gruppi finiscono con lo stesso nome vince il nome intero
    const short = group.name.split('.').pop() || group.name;
    out[short in out ? group.name : short] = g;
  }
  return out;
}

/** Sezione personalizzata: attributi → proprietà, `<add key|name …>` → dizionario, altri figli → oggetti (array se ripetuti). */
function genericToJson(el: El, ctx: Ctx): Json {
  const children = kids(el);
  const text = textOf(el).trim();
  if (!children.length && !el.attrs.length) return text === '' ? null : ctx.val(text);
  const obj = newObj();
  for (const a of el.attrs) {
    if (a.name.startsWith('xmlns')) continue;
    obj[a.name] = secretValue(a.name, unescapeXml(a.value), ctx);
  }
  const groups = new Map<string, Json[]>();
  for (const c of children) {
    if (c.name === 'remove' || c.name === 'clear') continue;
    if (c.name === 'add') {
      const k = attr(c, 'key') ?? attr(c, 'name');
      if (k) {
        const rest = c.attrs.filter((a) => a.name !== 'key' && a.name !== 'name');
        if (rest.length === 1 && rest[0].name === 'value') obj[k] = secretValue(k, unescapeXml(rest[0].value), ctx);
        else {
          const o = newObj();
          for (const a of rest) o[a.name] = secretValue(a.name, unescapeXml(a.value), ctx);
          obj[k] = o;
        }
        continue;
      }
    }
    const list = groups.get(c.name) ?? [];
    list.push(genericToJson(c, ctx));
    groups.set(c.name, list);
  }
  for (const [name, list] of groups) obj[name] = list.length > 1 ? list : list[0];
  if (text !== '' && !children.length) obj['#text'] = ctx.val(text);
  return obj;
}

function secretValue(name: string, value: string, ctx: Ctx): Json {
  if (SECRET_KEY_RE.test(name)) {
    ctx.secrets.push(name);
    if (ctx.o.maskSecrets) return MASK;
  }
  return ctx.val(value);
}

const pascal = (s: string): string => (s === '' ? s : s[0].toUpperCase() + s.slice(1));

/** Attributi di un elemento come proprietà in PascalCase (`userName` → `UserName`). I segreti si segnalano come altrove. */
function attrsInto(el: El, into: Obj, ctx: Ctx, noInfer: readonly string[] = []): void {
  for (const a of el.attrs) {
    if (a.name.startsWith('xmlns')) continue;
    const raw = unescapeXml(a.value);
    const key = pascal(a.name);
    if (noInfer.includes(a.name)) into[key] = raw;
    else into[key] = secretValue(a.name, raw, ctx);
  }
}

/** `<cors>` del modulo CORS di IIS → `Cors`: `Enabled`, `FailUnlistedOrigins` e `Origins` (origine, credenziali, header e metodi). */
function convertCors(el: El, json: Obj, ctx: Ctx): void {
  const out = newObj();
  attrsInto(el, out, ctx);
  const origins: Json[] = [];
  let removed = false;
  for (const add of kids(el)) {
    if (add.name === 'remove' || add.name === 'clear') {
      removed = true;
      continue;
    }
    if (add.name !== 'add') continue;
    const o = newObj();
    attrsInto(add, o, ctx, ['origin']);
    for (const group of kids(add)) {
      const names: Record<string, [string, string]> = {
        allowHeaders: ['AllowedHeaders', 'header'],
        allowMethods: ['AllowedMethods', 'method'],
        exposeHeaders: ['ExposedHeaders', 'header'],
      };
      const spec = names[group.name];
      if (!spec) continue;
      // allowAnyHeader / allowAnyMethod diventano proprietà dell'origine
      for (const a of group.attrs) if (a.name.startsWith('allowAny')) o[pascal(a.name)] = ctx.val(unescapeXml(a.value));
      const list = kids(group)
        .filter((x) => x.name === 'add')
        .map((x) => attr(x, spec[1]))
        .filter((x): x is string => !!x);
      if (list.length) o[spec[0]] = list;
    }
    origins.push(o);
  }
  if (removed) ctx.warnings.push({ code: 'removeClear', section: el.name });
  out['Origins'] = origins;
  ctx.stats.cors += origins.length;
  setPath(json, ['Cors'], out, ctx, 'Cors');
}

/** `<smtp>` di `system.net/mailSettings` → `Smtp` con gli attributi di `smtp`, di `network` e della cartella di ritiro in un solo livello. */
function convertSmtp(el: El, json: Obj, ctx: Ctx): void {
  const out = newObj();
  attrsInto(el, out, ctx);
  for (const c of kids(el)) {
    if (c.name === 'network') attrsInto(c, out, ctx);
    else if (c.name === 'specifiedPickupDirectory') {
      const loc = attr(c, 'pickupDirectoryLocation');
      if (loc !== undefined) out['PickupDirectoryLocation'] = loc;
    }
  }
  ctx.stats.mail++;
  for (const [k, v] of Object.entries(out)) setPath(json, ['Smtp', k], v, ctx, `Smtp:${k}`);
}

function convertMailSettings(el: El, json: Obj, ctx: Ctx): void {
  for (const smtp of kids(el)) if (smtp.name === 'smtp') convertSmtp(smtp, json, ctx);
}

function customNames(root: El): Set<string> {
  const out = new Set<string>();
  const cs = kids(root).find((k) => k.name === 'configSections');
  if (!cs) return out;
  for (const k of kids(cs)) {
    const n = attr(k, 'name');
    if ((k.name === 'section' || k.name === 'sectionGroup') && n) out.add(n);
  }
  return out;
}

export function convertConfig(src: string, o: ConfigOptions): ConfigResult {
  const parsed = parseXml(normalizeNewlines(src));
  if (!parsed.ok) return { ok: false, error: { code: 'xml', error: parsed.error } };
  const root = parsed.nodes.find((n): n is El => n.t === 'el');
  const whole = root?.name === 'configuration';
  if (!root || (!whole && !FRAGMENT_ROOTS.has(root.name))) return { ok: false, error: { code: 'notConfig', name: root?.name ?? '' } };

  const ctx = new Ctx(o);
  const manual: ManualItem[] = [];
  const json = newObj();
  const custom = whole ? customNames(root) : new Set<string>();
  if (/xdt:(Transform|Locator)/.test(src)) ctx.warnings.push({ code: 'transform' });

  const handle = (el: El): void => {
    switch (el.name) {
      case 'appSettings': {
        let target = json;
        if (o.wrap === 'section') {
          const prev = json['AppSettings'];
          target = isObj(prev) ? prev : newObj();
          json['AppSettings'] = target;
        }
        convertAppSettings(el, target, ctx);
        break;
      }
      case 'connectionStrings': {
        const prev = json['ConnectionStrings'];
        const target = isObj(prev) ? prev : newObj();
        json['ConnectionStrings'] = target;
        convertConnectionStrings(el, target, ctx);
        break;
      }
      case 'applicationSettings':
      case 'userSettings':
        json[el.name === 'applicationSettings' ? 'ApplicationSettings' : 'UserSettings'] = convertSettings(el, ctx);
        break;
      case 'cors':
        convertCors(el, json, ctx);
        break;
      case 'smtp':
        convertSmtp(el, json, ctx);
        break;
      case 'mailSettings':
        convertMailSettings(el, json, ctx);
        break;
      case 'system.webServer':
      case 'system.net': {
        // si convertono solo CORS e posta; il resto di questi due contenitori resta da migrare a mano
        const net = el.name === 'system.net';
        let rest = 0;
        for (const c of kids(el)) {
          if (!net && c.name === 'cors') convertCors(c, json, ctx);
          else if (net && c.name === 'mailSettings') convertMailSettings(c, json, ctx);
          else rest++;
        }
        if (rest) manual.push({ name: el.name, hint: net ? 'net' : 'iis' });
        break;
      }
      default: {
        if (HANDLED.has(el.name)) break;
        const hint = MANUAL_HINTS[el.name];
        if (hint) manual.push({ name: el.name, hint });
        else if (custom.has(el.name)) {
          if (o.custom) {
            json[el.name] = genericToJson(el, ctx);
            ctx.stats.custom++;
          } else manual.push({ name: el.name, hint: 'custom' });
        } else manual.push({ name: el.name, hint: 'generic' });
      }
    }
  };
  if (whole) for (const el of kids(root)) handle(el);
  else handle(root);

  if (ctx.secrets.length) {
    const names = [...new Set(ctx.secrets)];
    ctx.warnings.push({ code: 'secret', n: names.length, names: names.slice(0, 6).join(', ') + (names.length > 6 ? '…' : '') });
  }
  return { ok: true, json, text: JSON.stringify(json, null, o.indent === 0 ? undefined : o.indent), warnings: ctx.warnings, manual, stats: ctx.stats };
}
