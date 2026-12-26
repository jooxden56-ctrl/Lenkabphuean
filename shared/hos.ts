/** หมากฮอสไทย: กระดาน 8×8 ฝ่ายละ 8 ตัว เบี้ยเดินและกินไปข้างหน้าเท่านั้น บังคับกิน ฮอสกินแล้วต้องหยุดหลังตัวที่กินทันที */
export const HOS_THEMES = [
  { value: 'royal', label: 'ท้องพระโรงทอง' },
  { value: 'cafe', label: 'สภากาแฟยามเช้า' },
  { value: 'himmapan', label: 'ป่าหิมพานต์' },
] as const;
export type HosTheme = (typeof HOS_THEMES)[number]['value'];

/** 0 ว่าง, 1 เบี้ยฝ่ายแรก, 2 เบี้ยฝ่ายหลัง, 3 ฮอสฝ่ายแรก, 4 ฮอสฝ่ายหลัง */
export type HosCell = 0 | 1 | 2 | 3 | 4;
export type Side = 0 | 1;
export interface HosMove { from: number; to: number; captured: number | null }
export interface HosPlayer { id: string; taken: number; absent: boolean; left: boolean }
export interface HosEvent extends HosMove { seq: number; by: Side; promoted: boolean }
export interface HosView {
  theme: HosTheme;
  turnMs: number;
  players: HosPlayer[];
  board: HosCell[];
  turn: Side;
  /** ตัวที่ต้องกินต่อในตาเดิม */
  chain: number | null;
  phase: 'play' | 'over' | 'done';
  deadline: number;
  winner: Side | null;
  /** เหตุที่จบ */
  reason: 'taken' | 'stuck' | 'agreed' | 'repeat' | 'quiet' | null;
  drawOffer: Side | null;
  last: HosEvent | null;
}

export const sideOf = (c: HosCell): Side | null => (c === 0 ? null : (c - 1) % 2 as Side);
export const isKing = (c: HosCell) => c > 2;
/** ฝ่ายแรกอยู่แถวล่าง (แถว 6–7) เดินขึ้น ฝ่ายหลังอยู่แถวบนเดินลง */
export const forwardOf = (side: Side) => (side === 0 ? -1 : 1);
export const promotionRow = (side: Side) => (side === 0 ? 0 : 7);
export const isDark = (row: number, col: number) => (row + col) % 2 === 1;

export function startBoard(): HosCell[] {
  return Array.from({ length: 64 }, (_, i) => {
    const row = i >> 3, col = i & 7;
    return !isDark(row, col) ? 0 : row < 2 ? 2 : row > 5 ? 1 : 0;
  });
}

function rays(board: HosCell[], from: number): [number, number][] {
  const piece = board[from], side = sideOf(piece)!;
  const rows = isKing(piece) ? [1, -1] : [forwardOf(side)];
  return rows.flatMap((r): [number, number][] => [[r, 1], [r, -1]]);
}
const at = (row: number, col: number) => (row < 0 || row > 7 || col < 0 || col > 7 ? -1 : row * 8 + col);

export function capturesFrom(board: HosCell[], from: number): HosMove[] {
  const piece = board[from], side = sideOf(piece);
  if (side === null) return [];
  const row = from >> 3, col = from & 7, out: HosMove[] = [];
  for (const [dr, dc] of rays(board, from)) {
    for (let k = 1; k < (isKing(piece) ? 8 : 2); k++) {
      const cell = at(row + dr * k, col + dc * k);
      if (cell < 0) break;
      if (board[cell] === 0) continue;
      const land = at(row + dr * (k + 1), col + dc * (k + 1));
      if (sideOf(board[cell]) !== side && land >= 0 && board[land] === 0) out.push({ from, to: land, captured: cell });
      break;
    }
  }
  return out;
}
function stepsFrom(board: HosCell[], from: number): HosMove[] {
  const piece = board[from], row = from >> 3, col = from & 7, out: HosMove[] = [];
  if (!piece) return out;
  for (const [dr, dc] of rays(board, from)) {
    for (let k = 1; k < (isKing(piece) ? 8 : 2); k++) {
      const to = at(row + dr * k, col + dc * k);
      if (to < 0 || board[to] !== 0) break;
      out.push({ from, to, captured: null });
    }
  }
  return out;
}
/** ตาเดินที่ถูกกติกาทั้งหมด ถ้ากินได้จะเหลือแต่ตากิน */
export function legalMoves(board: HosCell[], side: Side, chain: number | null = null): HosMove[] {
  if (chain !== null) return capturesFrom(board, chain);
  const mine = board.flatMap((c, i) => (sideOf(c) === side ? [i] : []));
  const captures = mine.flatMap((i) => capturesFrom(board, i));
  return captures.length ? captures : mine.flatMap((i) => stepsFrom(board, i));
}
/** เดินบนสำเนาของกระดาน */
export function applyMove(board: HosCell[], move: HosMove): { board: HosCell[]; promoted: boolean; chain: number | null } {
  const next = [...board], piece = board[move.from], side = sideOf(piece)!;
  next[move.from] = 0;
  if (move.captured !== null) next[move.captured] = 0;
  const promoted = !isKing(piece) && move.to >> 3 === promotionRow(side);
  next[move.to] = promoted ? (piece + 2) as HosCell : piece;
  // เบี้ยที่เพิ่งได้เป็นฮอสจบตาทันที
  const chain = move.captured !== null && !promoted && capturesFrom(next, move.to).length ? move.to : null;
  return { board: next, promoted, chain };
}
