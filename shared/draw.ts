/** กระดานวาดใช้พิกัดจำนวนเต็ม 1000 × 750 ทุกจอจึงเห็นเส้นตรงกัน */
export const BOARD_W = 1000, BOARD_H = 750;
export const INKS = ['#1B1650', '#FFFFFF', '#8A93B8', '#F0384A', '#FF8A1F', '#FFD02E', '#23B45D', '#12BFD6', '#2F7BFF', '#8B4BFF', '#FF6FB5', '#8A5230', '#FFCFA8', 'rainbow'];
export const BRUSHES = [6, 14, 30, 64];
export const MAX_NUMBERS = 24_000;

export interface Stroke { c: number; w: number; p: number[] }
export type DrawOp = { t: 'begin'; c: number; w: number; x: number; y: number } | { t: 'move'; p: number[] } | { t: 'undo' } | { t: 'clear' };
/** ใช้ทั้งฝั่งเซิร์ฟเวอร์และจอ เพื่อให้ได้ภาพเดียวกัน */
export function applyOp(strokes: Stroke[], op: DrawOp) {
  if (op.t === 'begin') strokes.push({ c: op.c, w: op.w, p: [op.x, op.y] });
  else if (op.t === 'move') strokes.at(-1)?.p.push(...op.p);
  else if (op.t === 'undo') strokes.pop();
  else strokes.length = 0;
}

export interface DrawPlayer { id: string; score: number; gained: number; guessed: boolean; absent: boolean; left: boolean }
export interface Guess { id: number; by: string; text: string; kind: 'wrong' | 'right' | 'close' }
export interface DrawView {
  players: DrawPlayer[];
  drawer: string;
  turn: number; turns: number;
  round: number; rounds: number;
  phase: 'pick' | 'draw' | 'reveal' | 'done';
  deadline: number; phaseMs: number;
  /** คำให้เลือก เห็นเฉพาะคนวาด */
  choices: string[] | null;
  /** เห็นเฉพาะคนวาด คนที่ทายถูกแล้ว และตอนเฉลย */
  word: string | null;
  /** ทีละตัวอักษร null คือยังไม่ใบ้ */
  mask: (string | null)[];
  feed: Guess[];
  /** ส่งมาเฉพาะตอนเข้าหรือกลับเข้าเกม ระหว่างเล่นส่งทีละเส้น */
  strokes?: Stroke[];
}
