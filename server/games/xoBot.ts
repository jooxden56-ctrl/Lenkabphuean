import { linesFor, nextToVanish, type XoView } from '../../shared/xo.ts';
import type { BotLevel } from '../../shared/types.ts';

type Cell = 0 | 1 | null;
interface Sim { mode: XoView['mode']; cells: Cell[]; order: number[]; meteor: [boolean, boolean] }
export interface XoAction { type: 'place' | 'meteor'; cell: number }
const WIN = 10_000;
const THINK_MS = 60;

const actions = (s: Sim, turn: 0 | 1): XoAction[] => {
  const out: XoAction[] = [];
  s.cells.forEach((c, cell) => { if (c === null) out.push({ type: 'place', cell }); });
  if (s.meteor[turn]) s.cells.forEach((c, cell) => { if (c === 1 - turn) out.push({ type: 'meteor', cell }); });
  return out;
};
function apply(s: Sim, turn: 0 | 1, a: XoAction): Sim {
  const cells = s.cells.slice(), meteor: [boolean, boolean] = [...s.meteor];
  if (a.type === 'meteor') { cells[a.cell] = null; meteor[turn] = false; return { ...s, cells, meteor, order: s.order.filter((c) => c !== a.cell) }; }
  const gone = nextToVanish(s, turn);
  let order = s.order;
  if (gone !== null) { cells[gone] = null; order = order.filter((c) => c !== gone); }
  cells[a.cell] = turn;
  return { ...s, cells, order: [...order, a.cell] };
}
/** ชนะแล้วคืน WIN ไม่อย่างนั้นนับแนวที่ยังเป็นไปได้ */
function score(s: Sim, turn: 0 | 1) {
  let sum = 0;
  for (const [a, b, c] of linesFor(s.mode)) {
    let mine = 0, theirs = 0;
    for (const x of [s.cells[a], s.cells[b], s.cells[c]]) if (x === turn) mine++; else if (x !== null) theirs++;
    if (mine === 3) return WIN;
    if (theirs === 3) return -WIN;
    if (!theirs) sum += mine === 2 ? 14 : mine;
    if (!mine) sum -= theirs === 2 ? 14 : theirs;
  }
  return sum;
}

export function xoBot(view: Pick<XoView, 'mode' | 'cells' | 'order' | 'players' | 'turn'>, level: BotLevel, random: (max: number) => number): XoAction {
  const turn = view.turn, start: Sim = { mode: view.mode, cells: view.cells, order: view.order, meteor: [view.players[0].meteor, view.players[1].meteor] };
  const all = actions(start, turn);
  if (level === 'easy' && random(100) < 40) { const places = all.filter((a) => a.type === 'place'); return places[random(places.length)]; }
  const end = performance.now() + (level === 'hard' ? THINK_MS : 400);
  let stopped = false, nodes = 0;
  const value = (s: Sim, side: 0 | 1, depth: number, alpha: number, beta: number, ply: number): number => {
    if ((++nodes & 127) === 0 && performance.now() > end) stopped = true;
    if (stopped) return 0;
    const now = score(s, side);
    if (Math.abs(now) === WIN) return now > 0 ? WIN - ply : ply - WIN;
    const list = depth > 0 ? actions(s, side) : [];
    if (!s.cells.includes(null)) return 0;
    if (!list.length) return now;
    for (const a of list) {
      const v = -value(apply(s, side, a), (1 - side) as 0 | 1, depth - 1, -beta, -alpha, ply + 1);
      if (stopped) return 0;
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  };
  let best = all.map((a) => ({ a, v: 0 }));
  const deepest = level === 'easy' ? 1 : level === 'medium' ? 2 : 12;
  for (let depth = 1; depth <= deepest; depth++) {
    const found = best.map(({ a }) => ({ a, v: -value(apply(start, turn, a), (1 - turn) as 0 | 1, depth - 1, -WIN * 2, WIN * 2, 1) }));
    if (stopped) break;
    best = found.sort((x, y) => y.v - x.v);
    if (Math.abs(best[0].v) > WIN - 50) break;
  }
  const noise = level === 'easy' ? 10 : 3;
  return best.map((x) => ({ ...x, v: x.v + random(noise) })).reduce((x, y) => (y.v > x.v ? y : x)).a;
}
