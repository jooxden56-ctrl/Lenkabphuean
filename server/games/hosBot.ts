import type { HosCell, HosMove, Side } from '../../shared/hos.ts';
import type { BotLevel } from '../../shared/types.ts';

/** ค้นหาตาเดินแบบ alpha-beta บนกระดานที่แก้แล้วย้อนกลับได้ เร็วกว่ากติกากลางที่คัดลอกกระดานทุกตา */
const DIRS = [-9, -7, 7, 9];
const WIN = 100_000;
const THINK_MS = 60;
const inside = (from: number, to: number) => to >= 0 && to < 64 && Math.abs((from & 7) - (to & 7)) === 1;
const sideOf = (c: number): number => (c === 0 ? -1 : (c - 1) & 1);
const isKing = (c: number) => c > 2;
const forward = (side: number) => (side === 0 ? [-9, -7] : [7, 9]);

/** ตาเดินเก็บเป็นตัวเลขเดียว: from | to << 6 | (captured + 1) << 12 */
const pack = (from: number, to: number, cap: number) => from | (to << 6) | ((cap + 1) << 12);

function capturesOf(b: Int8Array, from: number, out: number[]) {
  const c = b[from], side = sideOf(c), king = isKing(c);
  for (const d of king ? DIRS : forward(side)) {
    let at = from, next = from + d;
    if (king) while (inside(at, next) && b[next] === 0) { at = next; next += d; }
    if (!inside(at, next) || b[next] === 0 || sideOf(b[next]) === side) continue;
    const land = next + d;
    if (inside(next, land) && b[land] === 0) out.push(pack(from, land, next));
  }
}
export function generate(b: Int8Array, side: number, chain: number): number[] {
  const out: number[] = [];
  if (chain >= 0) { capturesOf(b, chain, out); return out; }
  for (let i = 0; i < 64; i++) if (b[i] && sideOf(b[i]) === side) capturesOf(b, i, out);
  if (out.length) return out;
  for (let i = 0; i < 64; i++) {
    if (!b[i] || sideOf(b[i]) !== side) continue;
    const king = isKing(b[i]);
    for (const d of king ? DIRS : forward(side)) for (let at = i, to = i + d; inside(at, to) && b[to] === 0; at = to, to += d) { out.push(pack(i, to, -1)); if (!king) break; }
  }
  return out;
}
function evaluate(b: Int8Array, side: number) {
  let sum = 0;
  for (let i = 0; i < 64; i++) {
    const c = b[i];
    if (!c) continue;
    const s = sideOf(c), row = i >> 3, col = i & 7, mid = Math.min(col, 7 - col);
    const gone = s === 0 ? 7 - row : row;
    const v = isKing(c) ? 330 + mid * 3 + Math.min(row, 7 - row) * 3 : 100 + gone * gone * 1.4 + mid * 2 + (gone === 0 ? 9 : 0);
    sum += s === side ? v : -v;
  }
  return sum;
}

class Search {
  private b: Int8Array; private end: number; private nodes = 0; stopped = false;
  constructor(board: HosCell[], ms: number) { this.b = Int8Array.from(board); this.end = performance.now() + ms; }

  /** เดินแล้วคืนข้อมูลสำหรับย้อนกลับ และตัวที่ต้องกินต่อ */
  play(m: number) {
    const b = this.b, from = m & 63, to = (m >> 6) & 63, cap = (m >> 12) - 1, piece = b[from], taken = cap >= 0 ? b[cap] : 0;
    b[from] = 0;
    if (cap >= 0) b[cap] = 0;
    const crown = !isKing(piece) && (to >> 3) === (sideOf(piece) === 0 ? 0 : 7);
    b[to] = crown ? piece + 2 : piece;
    let chain = -1;
    if (cap >= 0 && !crown) { const more: number[] = []; capturesOf(b, to, more); if (more.length) chain = to; }
    return { piece, taken, chain };
  }
  undo(m: number, u: { piece: number; taken: number }) {
    const cap = (m >> 12) - 1;
    this.b[(m >> 6) & 63] = 0;
    this.b[m & 63] = u.piece;
    if (cap >= 0) this.b[cap] = u.taken;
  }
  value(side: number, chain: number, depth: number, alpha: number, beta: number, ply: number): number {
    if ((++this.nodes & 511) === 0 && performance.now() > this.end) this.stopped = true;
    if (this.stopped) return 0;
    const moves = generate(this.b, side, chain);
    if (!moves.length) return -WIN + ply;
    // ไม่หยุดกลางการกินแลก
    if (depth <= 0 && moves[0] >> 12 === 0) return evaluate(this.b, side);
    for (const m of moves) {
      const u = this.play(m), v = u.chain >= 0 ? this.value(side, u.chain, depth, alpha, beta, ply + 1) : -this.value(1 - side, -1, depth - 1, -beta, -alpha, ply + 1);
      this.undo(m, u);
      if (this.stopped) return 0;
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }
  root(side: number, chain: number, moves: number[], depth: number) {
    return moves.map((m) => {
      const u = this.play(m), v = u.chain >= 0 ? this.value(side, u.chain, depth, -WIN * 2, WIN * 2, 1) : -this.value(1 - side, -1, depth - 1, -WIN * 2, WIN * 2, 1);
      this.undo(m, u);
      return { m, v };
    });
  }
}

/** avoid บอกว่าตานี้พากลับไปตำแหน่งเดิมที่เคยเดินแล้วหรือไม่ ฝ่ายที่นำอยู่จะเลี่ยง */
export function hosBot(board: HosCell[], side: Side, chain: number | null, level: BotLevel, random: (max: number) => number, avoid: (m: HosMove) => boolean): HosMove {
  const moves = generate(Int8Array.from(board), side, chain ?? -1);
  const open = (m: number): HosMove => ({ from: m & 63, to: (m >> 6) & 63, captured: m >> 12 ? (m >> 12) - 1 : null });
  if (moves.length === 1) return open(moves[0]);
  if (level === 'easy' && random(100) < 45) return open(moves[random(moves.length)]);
  let best: { m: number; v: number }[] = moves.map((m) => ({ m, v: 0 }));
  const search = new Search(board, level === 'hard' ? THINK_MS : 400), deepest = level === 'easy' ? 1 : level === 'medium' ? 3 : 20;
  for (let depth = 1; depth <= deepest; depth++) {
    const found = search.root(side, chain ?? -1, best.map((x) => x.m), depth);
    if (search.stopped) break;
    best = found.sort((a, b) => b.v - a.v);
    if (best[0].v > WIN - 200) break;
  }
  const noise = level === 'easy' ? 40 : level === 'medium' ? 18 : 3;
  const scored = best.map((x) => ({ m: open(x.m), v: x.v + random(noise) - (best[0].v > 60 && avoid(open(x.m)) ? 80 : 0) }));
  return scored.reduce((a, b) => (b.v > a.v ? b : a)).m;
}
