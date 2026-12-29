// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * JSON senza perdite. JSON.parse arrotonda i numeri oltre la precisione dei double (gli ID a 19 cifre) e tiene solo
 * l'ultima di due chiavi uguali: qui si lavora sul testo. Tutte le funzioni vogliono un JSON già valido.
 */

const TOKEN = /"[^"\\]*(?:\\[\s\S][^"\\]*)*"|[{}[\]:,]|[^\s{}[\]:,"]+/g;
const NUMBER = /^-?(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/;

/** Cifre significative ed esponente, per confrontare il valore e non la scrittura ("1.0" = "1", "1e2" = "100"). */
function canonical(text: string): string {
  const m = NUMBER.exec(text);
  if (!m) return text; // Infinity
  const frac = m[2] ?? '';
  const digits = (m[1] + frac).replace(/^0+/, '');
  const trimmed = digits.replace(/0+$/, '');
  return trimmed === '' ? '0' : `${trimmed}e${Number(m[3] ?? 0) - frac.length + digits.length - trimmed.length}`;
}

export interface JsonRisks {
  /** Numeri (come sono scritti) che diventando numeri JavaScript cambiano valore. */
  numbers: string[];
  /** Chiavi ripetute nello stesso oggetto. */
  keys: string[];
}

export function jsonRisks(text: string): JsonRisks {
  const numbers = new Set<string>();
  const keys = new Set<string>();
  const open: (Set<string> | null)[] = [];
  let previous = '';
  for (const [t] of text.matchAll(TOKEN)) {
    if (t === '{') open.push(new Set());
    else if (t === '[') open.push(null);
    else if (t === '}' || t === ']') open.pop();
    else if (t === ':') {
      const seen = open[open.length - 1];
      const key = JSON.parse(previous) as string;
      if (seen?.has(key)) keys.add(key);
      seen?.add(key);
    } else if (/^[-\d]/.test(t) && canonical(t) !== canonical(String(Number(t)))) numbers.add(t);
    previous = t;
  }
  return { numbers: [...numbers], keys: [...keys] };
}

/** Primi elementi di un elenco, per gli avvisi. */
export function riskList(items: readonly string[]): string {
  const shown = items.slice(0, 3).map((s) => (s.length > 30 ? s.slice(0, 29) + '…' : s));
  return shown.join(', ') + (items.length > shown.length ? ', …' : '');
}

/**
 * Reimpagina il testo come JSON.stringify(…, null, indent), ma ricopiando numeri e stringhe come sono scritti e
 * senza perdere chiavi ripetute. Con `indent` vuoto minifica.
 */
export function reformatJson(text: string, indent: string, sortKeys = false): string {
  const tokens = text.match(TOKEN) ?? [];
  let i = 0;
  const print = (pad: string): string => {
    const t = tokens[i++];
    if (t !== '{' && t !== '[') return t;
    const close = t === '{' ? '}' : ']';
    if (tokens[i] === close) {
      i++;
      return t + close;
    }
    const inner = pad + indent;
    const items: { key: string; text: string }[] = [];
    do {
      if (t === '{') {
        const raw = tokens[i];
        i += 2; // chiave e «:»
        items.push({ key: sortKeys ? (JSON.parse(raw) as string) : '', text: raw + (indent ? ': ' : ':') + print(inner) });
      } else items.push({ key: '', text: print(inner) });
    } while (tokens[i++] === ',');
    if (sortKeys && t === '{') items.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const list = items.map((x) => x.text);
    return indent ? `${t}\n${inner}${list.join(',\n' + inner)}\n${pad}${close}` : t + list.join(',') + close;
  };
  return print('');
}

/** Come jsonRisks, per un testo che può non essere JSON (YAML, errore di sintassi): in quel caso niente da segnalare. */
export function jsonRisksIfValid(text: string): JsonRisks {
  try {
    JSON.parse(text);
  } catch {
    return { numbers: [], keys: [] };
  }
  return jsonRisks(text);
}

/** Avvisi già tradotti, per chi lavora sui valori (e quindi arrotonda e perde le chiavi ripetute). */
export function riskWarnings(risks: JsonRisks, t: (key: string, params: { list: string }) => string): string[] {
  return [
    ...(risks.numbers.length ? [t('json.risk.numbers', { list: riskList(risks.numbers) })] : []),
    ...(risks.keys.length ? [t('json.risk.keys', { list: riskList(risks.keys) })] : []),
  ];
}
