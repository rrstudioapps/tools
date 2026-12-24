// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Matrice decisionale pesata. Voti da 0 a 10; nei criteri «meno è meglio» il voto v conta 10 − v. Il punteggio di
 * un'opzione è la media dei voti pesata, quindi ancora fra 0 e 10.
 */

export const LIMITS = { options: [2, 12], criteria: [1, 20], name: 60, weight: 100, score: 10, file: 100_000 } as const;
const EPS = 1e-9;

export interface Criterion {
  name: string;
  weight: string;
  lower: boolean;
}

/** I campi restano testo, come digitati; `scores[criterio][opzione]`. */
export interface Matrix {
  options: string[];
  criteria: Criterion[];
  scores: string[][];
}

export const emptyMatrix = (): Matrix => ({
  options: ['', ''],
  criteria: [
    { name: '', weight: '5', lower: false },
    { name: '', weight: '5', lower: false },
  ],
  scores: [['', ''], ['', '']],
});

export function addOption(m: Matrix): Matrix {
  if (m.options.length >= LIMITS.options[1]) return m;
  return { ...m, options: [...m.options, ''], scores: m.scores.map((r) => [...r, '']) };
}

export function removeOption(m: Matrix, i: number): Matrix {
  if (m.options.length <= LIMITS.options[0]) return m;
  const drop = <T>(list: T[]) => list.filter((_, k) => k !== i);
  return { ...m, options: drop(m.options), scores: m.scores.map(drop) };
}

export function addCriterion(m: Matrix): Matrix {
  if (m.criteria.length >= LIMITS.criteria[1]) return m;
  return { ...m, criteria: [...m.criteria, { name: '', weight: '5', lower: false }], scores: [...m.scores, m.options.map(() => '')] };
}

export function removeCriterion(m: Matrix, j: number): Matrix {
  if (m.criteria.length <= LIMITS.criteria[0]) return m;
  return { ...m, criteria: m.criteria.filter((_, k) => k !== j), scores: m.scores.filter((_, k) => k !== j) };
}

export interface Ranked {
  option: number;
  total: number;
  /** Punti portati da ogni criterio: la somma è il totale. */
  parts: number[];
  rank: number;
}

/** Quanto deve cambiare il peso di un criterio perché cambi il primo posto. */
export interface Sensitivity {
  criterion: number;
  /** null: nessun peso di questo criterio, da solo, cambia il primo posto. */
  change: { from: number; to: number; option: number } | null;
}

export interface Analysis {
  ranking: Ranked[];
  /** null se il primo posto è a pari merito. */
  sensitivity: Sensitivity[] | null;
}

export type AnalysisResult =
  | ({ ok: true } & Analysis)
  | { ok: false; error: 'missing'; missing: number }
  | { ok: false; error: 'weight'; criterion: number }
  | { ok: false; error: 'score'; criterion: number; option: number }
  | { ok: false; error: 'zero' };

export function analyze(m: Matrix, parse: (s: string) => number | null): AnalysisResult {
  const weights: number[] = [];
  const values: number[][] = [];
  let missing = 0;
  for (let j = 0; j < m.criteria.length; j++) {
    const w = parse(m.criteria[j].weight);
    if (w === null || w < 0 || w > LIMITS.weight) return { ok: false, error: 'weight', criterion: j };
    weights.push(w);
    const row: number[] = [];
    for (let i = 0; i < m.options.length; i++) {
      const text = m.scores[j][i].trim();
      if (!text) {
        missing++;
        continue;
      }
      const v = parse(text);
      if (v === null || v < 0 || v > LIMITS.score) return { ok: false, error: 'score', criterion: j, option: i };
      row[i] = m.criteria[j].lower ? LIMITS.score - v : v;
    }
    values.push(row);
  }
  if (missing) return { ok: false, error: 'missing', missing };
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return { ok: false, error: 'zero' };
  const ranking: Ranked[] = m.options.map((_, option) => {
    const parts = weights.map((w, j) => (w * values[j][option]) / sum);
    return { option, parts, total: parts.reduce((a, b) => a + b, 0), rank: 0 };
  });
  ranking.sort((a, b) => (Math.abs(a.total - b.total) < EPS ? a.option - b.option : b.total - a.total));
  ranking.forEach((r, i) => (r.rank = i > 0 && Math.abs(r.total - ranking[i - 1].total) < EPS ? ranking[i - 1].rank : i + 1));
  const tie = ranking[1].rank === 1;
  return { ok: true, ranking, sensitivity: tie ? null : sensitivity(weights, values, ranking[0].option) };
}

/**
 * Con gli altri pesi fermi, il vantaggio del primo su B è D = Σ w·(a − b): cambiando il solo peso w_c si annulla in
 * w_c − D/(a_c − b_c). Si prende il cambiamento più piccolo fra tutti gli avversari, senza pesi negativi.
 */
function sensitivity(weights: readonly number[], values: readonly number[][], winner: number): Sensitivity[] {
  const options = values[0].length;
  return weights.map((w, criterion) => {
    let change: Sensitivity['change'] = null;
    for (let b = 0; b < options; b++) {
      if (b === winner) continue;
      const lead = weights.reduce((s, x, j) => s + x * (values[j][winner] - values[j][b]), 0);
      const d = values[criterion][winner] - values[criterion][b];
      if (Math.abs(d) < EPS) continue;
      const to = w - lead / d;
      // il sorpasso avviene oltre `to`: se to è 0 e servirebbe scendere ancora, non c'è
      if (d > 0 && to <= EPS) continue;
      if (!change || Math.abs(to - w) < Math.abs(change.to - change.from)) change = { from: w, to, option: b };
    }
    return { criterion, change };
  });
}

/** Stato per il link: solo liste di testi. */
export function toShare(m: Matrix): { options: string[]; names: string[]; weights: string[]; lower: string[]; scores: string[] } {
  return {
    options: m.options,
    names: m.criteria.map((c) => c.name),
    weights: m.criteria.map((c) => c.weight),
    lower: m.criteria.map((c) => (c.lower ? '1' : '0')),
    scores: m.scores.flat(),
  };
}

const isStrings = (v: unknown, max: number): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length <= max);

/** Ricostruisce la matrice dai dati di un link o di un file; null se non sono coerenti. */
export function fromShare(data: unknown): Matrix | null {
  if (typeof data !== 'object' || data === null) return null;
  const { options, names, weights, lower, scores } = data as Record<string, unknown>;
  if (!isStrings(options, LIMITS.name) || !isStrings(names, LIMITS.name) || !isStrings(weights, 10) || !isStrings(lower, 1) || !isStrings(scores, 10)) return null;
  const [o, c] = [options.length, names.length];
  if (o < LIMITS.options[0] || o > LIMITS.options[1] || c < LIMITS.criteria[0] || c > LIMITS.criteria[1]) return null;
  if (weights.length !== c || lower.length !== c || scores.length !== o * c) return null;
  return {
    options: [...options],
    criteria: names.map((name, j) => ({ name, weight: weights[j], lower: lower[j] === '1' })),
    scores: names.map((_, j) => scores.slice(j * o, (j + 1) * o)),
  };
}

export function parseFile(text: string): Matrix | null {
  if (text.length > LIMITS.file) return null;
  try {
    return fromShare(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Cella CSV; un testo che un foglio di calcolo leggerebbe come formula è neutralizzato. */
function cell(value: string, separator: string): string {
  const safe = /^[=+\-@\t]/.test(value) ? `'${value}` : value;
  return safe.includes(separator) || /["\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: string[][], separator: ',' | ';'): string {
  return rows.map((r) => r.map((c) => cell(c, separator)).join(separator)).join('\r\n') + '\r\n';
}
