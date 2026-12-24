// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { seededRandom } from '../sudoku-generator/sudoku-generator';

/**
 * Labirinti «perfetti» (albero ricoprente: un solo percorso tra due caselle qualsiasi), rettangolari e circolari.
 * La griglia è un elenco di pareti, ognuna tra due caselle (o tra una casella e l'esterno): generazione,
 * soluzione e disegno sono gli stessi per le due forme. L'unità di misura è il lato di una casella.
 */

export type Shape = 'rect' | 'circle';
export type Difficulty = 'easy' | 'medium' | 'hard';

export const LIMITS = { cols: [5, 60], rows: [5, 80], rings: [3, 30], seed: [0, 999_999_999], sheets: [1, 20] } as const;

/**
 * Quante volte si prosegue dall'ultima casella aperta invece che da una a caso («growing tree»): più è alto,
 * più i corridoi (anche quelli ciechi) sono lunghi e tortuosi.
 */
const NEWEST: Record<Difficulty, number> = { easy: 0, medium: 0.6, hard: 0.95 };

export interface MazeOptions {
  shape: Shape;
  cols: number;
  rows: number;
  rings: number;
  difficulty: Difficulty;
  seed: number;
}

/** Segmento retto oppure arco di raggio r tra due angoli (radianti), intorno al centro del disegno. */
export type Side = { line: [number, number, number, number] } | { arc: [number, number, number] };

export interface Wall {
  a: number;
  /** Casella dall'altra parte, -1 se è il bordo esterno. */
  b: number;
  side: Side;
}

/** Centro di una casella: coordinate cartesiane (rettangolo) o raggio e angolo (cerchio). */
export interface Cell {
  u: number;
  v: number;
}

export interface Maze {
  shape: Shape;
  /** Lato del disegno senza margini. */
  width: number;
  height: number;
  cells: Cell[];
  walls: Wall[];
  /** Indici delle pareti abbattute tra due caselle. */
  passages: Set<number>;
  /** Indici delle pareti del bordo aperte (entrate e uscite). */
  gaps: number[];
  start: number;
  goal: number;
  /** Caselle della soluzione, da `start` a `goal`. */
  path: number[];
}

interface Grid {
  width: number;
  height: number;
  cells: Cell[];
  walls: Wall[];
}

function rectGrid(cols: number, rows: number): Grid {
  const cells: Cell[] = [];
  const walls: Wall[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      cells.push({ u: x + 0.5, v: y + 0.5 });
      if (y === 0) walls.push({ a: i, b: -1, side: { line: [x, 0, x + 1, 0] } });
      if (x === 0) walls.push({ a: i, b: -1, side: { line: [0, y, 0, y + 1] } });
      walls.push({ a: i, b: x + 1 < cols ? i + 1 : -1, side: { line: [x + 1, y, x + 1, y + 1] } });
      walls.push({ a: i, b: y + 1 < rows ? i + cols : -1, side: { line: [x, y + 1, x + 1, y + 1] } });
    }
  }
  return { width: cols, height: rows, cells, walls };
}

/** Numero di caselle di ogni anello: raddoppia (o più) quando diventerebbero troppo larghe. */
export function ringSizes(rings: number): number[] {
  const sizes = [1];
  for (let r = 1; r < rings; r++) {
    const prev = sizes[r - 1];
    sizes.push(prev * Math.max(1, Math.round((2 * Math.PI * r) / prev)));
  }
  return sizes;
}

function circleGrid(rings: number): Grid {
  const sizes = ringSizes(rings);
  const cells: Cell[] = [{ u: 0, v: 0 }];
  const walls: Wall[] = [];
  let parentFirst = 0;
  for (let r = 1; r < rings; r++) {
    const n = sizes[r];
    const first = cells.length;
    const step = (2 * Math.PI) / n;
    for (let k = 0; k < n; k++) {
      const i = first + k;
      const [a0, a1] = [k * step, (k + 1) * step];
      cells.push({ u: r + 0.5, v: a0 + step / 2 });
      walls.push({ a: i, b: parentFirst + Math.floor(k / (n / sizes[r - 1])), side: { arc: [r, a0, a1] } });
      walls.push({ a: i, b: first + ((k + 1) % n), side: { line: [r * Math.cos(a1), r * Math.sin(a1), (r + 1) * Math.cos(a1), (r + 1) * Math.sin(a1)] } });
      if (r === rings - 1) walls.push({ a: i, b: -1, side: { arc: [rings, a0, a1] } });
    }
    parentFirst = first;
  }
  return { width: rings * 2, height: rings * 2, cells, walls };
}

/** Per ogni casella i vicini raggiungibili, con l'indice della parete che li separa. */
export function neighbours(count: number, walls: Wall[], only?: Set<number>): [number, number][][] {
  const out: [number, number][][] = Array.from({ length: count }, () => []);
  walls.forEach((w, i) => {
    if (w.b < 0 || (only && !only.has(i))) return;
    out[w.a].push([w.b, i]);
    out[w.b].push([w.a, i]);
  });
  return out;
}

/** Visita in ampiezza: la casella da cui si è arrivati e la distanza dalla partenza. */
function explore(adj: [number, number][][], from: number): { prev: number[]; dist: number[] } {
  const prev = new Array<number>(adj.length).fill(-1);
  const dist = new Array<number>(adj.length).fill(-1);
  dist[from] = 0;
  const queue = [from];
  for (let q = 0; q < queue.length; q++) {
    for (const [next] of adj[queue[q]]) {
      if (dist[next] >= 0) continue;
      dist[next] = dist[queue[q]] + 1;
      prev[next] = queue[q];
      queue.push(next);
    }
  }
  return { prev, dist };
}

export function generateMaze(o: MazeOptions): Maze {
  const size = o.shape === 'rect' ? `${o.cols}x${o.rows}` : `${o.rings}`;
  const random = seededRandom(`${o.shape}:${size}:${o.difficulty}:${o.seed}`);
  const pick = (n: number) => Math.floor(random() * n);
  const grid = o.shape === 'rect' ? rectGrid(o.cols, o.rows) : circleGrid(o.rings);
  const adj = neighbours(grid.cells.length, grid.walls);

  const passages = new Set<number>();
  const seen = new Array<boolean>(grid.cells.length).fill(false);
  const first = pick(grid.cells.length);
  seen[first] = true;
  const active = [first];
  while (active.length > 0) {
    const at = random() < NEWEST[o.difficulty] ? active.length - 1 : pick(active.length);
    const free = adj[active[at]].filter(([n]) => !seen[n]);
    if (free.length === 0) {
      active.splice(at, 1);
      continue;
    }
    const [next, wall] = free[pick(free.length)];
    seen[next] = true;
    passages.add(wall);
    active.push(next);
  }

  const open = neighbours(grid.cells.length, grid.walls, passages);
  const border = grid.walls.flatMap((w, i) => (w.b < 0 ? [i] : []));
  let gaps: number[];
  let start: number;
  let goal: number;
  if (o.shape === 'rect') {
    // entrata in alto a sinistra, uscita in basso a destra
    start = 0;
    goal = grid.cells.length - 1;
    const horizontalAt = (cell: number, y: number) =>
      border.find((i) => {
        const s = grid.walls[i].side;
        return grid.walls[i].a === cell && 'line' in s && s.line[1] === y && s.line[3] === y;
      })!;
    gaps = [horizontalAt(start, 0), horizontalAt(goal, o.rows)];
  } else {
    // si arriva al centro, partendo dal punto del bordo più lontano da percorrere
    goal = 0;
    const { dist } = explore(open, goal);
    const far = border.reduce((best, i) => (dist[grid.walls[i].a] > dist[grid.walls[best].a] ? i : best), border[0]);
    start = grid.walls[far].a;
    gaps = [far];
  }

  const { prev } = explore(open, start);
  const path = [goal];
  while (path[path.length - 1] !== start) path.push(prev[path[path.length - 1]]);
  path.reverse();
  return { shape: o.shape, ...grid, passages, gaps, start, goal, path };
}

// ---- disegno ----------------------------------------------------------------------------------------

/** Margine intorno al labirinto, in caselle: ci stanno le frecce della soluzione. */
export const MARGIN = 1;

const n = (v: number) => String(Math.round(v * 1000) / 1000);

export function viewBox(m: Maze): string {
  return `0 0 ${m.width + MARGIN * 2} ${m.height + MARGIN * 2}`;
}

function origin(m: Maze): [number, number] {
  return m.shape === 'rect' ? [MARGIN, MARGIN] : [MARGIN + m.width / 2, MARGIN + m.height / 2];
}

/** Attributo `d` delle pareti rimaste in piedi. */
export function wallsPath(m: Maze): string {
  const [ox, oy] = origin(m);
  const at = (x: number, y: number) => `${n(ox + x)} ${n(oy + y)}`;
  const gaps = new Set(m.gaps);
  const out: string[] = [];
  m.walls.forEach((w, i) => {
    if (m.passages.has(i) || gaps.has(i)) return;
    if ('line' in w.side) {
      const [x1, y1, x2, y2] = w.side.line;
      out.push(`M${at(x1, y1)}L${at(x2, y2)}`);
    } else {
      const [r, a0, a1] = w.side.arc;
      out.push(`M${at(r * Math.cos(a0), r * Math.sin(a0))}A${r} ${r} 0 0 1 ${at(r * Math.cos(a1), r * Math.sin(a1))}`);
    }
  });
  return out.join('');
}

/** Attributo `d` della soluzione: passa per il centro delle caselle senza attraversare pareti. */
export function solutionPath(m: Maze): string {
  const [ox, oy] = origin(m);
  const at = (x: number, y: number) => `${n(ox + x)} ${n(oy + y)}`;
  const cells = m.path.map((i) => m.cells[i]);
  if (m.shape === 'rect') {
    const points = [{ u: cells[0].u, v: -0.7 }, ...cells, { u: cells[cells.length - 1].u, v: m.height + 0.7 }];
    return 'M' + points.map((c) => at(c.u, c.v)).join('L');
  }
  const polar = (r: number, a: number) => at(r * Math.cos(a), r * Math.sin(a));
  /** Arco di raggio r dall'angolo a al b, per la via più breve. */
  const arc = (r: number, a: number, b: number) => {
    let delta = b - a;
    delta -= 2 * Math.PI * Math.round(delta / (2 * Math.PI));
    return r === 0 || Math.abs(delta) < 1e-9 ? '' : `A${n(r)} ${n(r)} 0 0 ${delta > 0 ? 1 : 0} ${polar(r, b)}`;
  };
  let d = `M${polar(m.width / 2 + 0.7, cells[0].v)}L${polar(cells[0].u, cells[0].v)}`;
  for (let i = 1; i < cells.length; i++) {
    const [from, to] = [cells[i - 1], cells[i]];
    if (from.u === to.u) d += arc(to.u, from.v, to.v);
    // tra anelli diversi: si cambia raggio all'angolo della casella più esterna, che sta dentro entrambe
    else if (from.u > to.u) d += `L${polar(to.u, from.v)}${arc(to.u, from.v, to.v)}`;
    else d += `${arc(from.u, from.v, to.v)}L${polar(to.u, to.v)}`;
  }
  return d;
}

/** Punto d'arrivo da segnare (solo nel cerchio, dove l'uscita è il centro). */
export function goalPoint(m: Maze): { x: number; y: number } | null {
  if (m.shape === 'rect') return null;
  const [x, y] = origin(m);
  return { x, y };
}

/** File SVG completo, nero su bianco. */
export function mazeSvg(m: Maze, solution: boolean): string {
  const [w, h] = [m.width + MARGIN * 2, m.height + MARGIN * 2];
  const goal = goalPoint(m);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 20}" height="${h * 20}" viewBox="${viewBox(m)}">`,
    `<rect width="${w}" height="${h}" fill="#fff"/>`,
    `<path d="${wallsPath(m)}" fill="none" stroke="#000" stroke-width="0.12" stroke-linecap="round"/>`,
    goal ? `<circle cx="${n(goal.x)}" cy="${n(goal.y)}" r="0.3" fill="#000"/>` : '',
    solution ? `<path d="${solutionPath(m)}" fill="none" stroke="#c00" stroke-width="0.14" stroke-dasharray="0.3 0.2"/>` : '',
    '</svg>',
  ].join('');
}
