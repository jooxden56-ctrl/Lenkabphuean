export const LAST = 100;
export const BOARDS = [
  { value: 'river', label: 'ลำน้ำพญานาค', jumps: { 3: 22, 8: 30, 28: 77, 40: 59, 51: 67, 63: 81, 71: 92, 17: 4, 47: 26, 54: 34, 62: 19, 87: 36, 93: 73, 98: 79 } },
  { value: 'temple', label: 'บันไดสวรรค์', jumps: { 2: 38, 7: 14, 21: 42, 36: 57, 50: 72, 66: 85, 78: 97, 16: 6, 32: 10, 48: 29, 64: 43, 74: 53, 89: 68, 95: 56 } },
  { value: 'cave', label: 'ถ้ำงูยักษ์', jumps: { 5: 26, 13: 34, 20: 41, 45: 65, 58: 76, 70: 91, 24: 3, 39: 18, 52: 11, 61: 37, 84: 46, 88: 67, 96: 55, 99: 80 } },
] as const;
export type SnakeBoard = (typeof BOARDS)[number]['value'];
export const jumpsOf = (b: SnakeBoard): Record<number, number> => BOARDS.find((x) => x.value === b)!.jumps as Record<number, number>;

/** ช่อง 1–100 วางแบบคดเคี้ยว แถวล่างสุดคือ 1–10 คืนหลักและแถว 0–9 ช่อง 0 คือจุดเริ่มนอกกระดาน */
export function squareAt(n: number) {
  if (n < 1) return { col: -1, row: 0 };
  const row = Math.floor((n - 1) / 10), k = (n - 1) % 10;
  return { col: row & 1 ? 9 - k : k, row };
}
/** ช่องที่เดินผ่านทีละก้าว เกิน 100 ให้ถอยกลับ */
export function walk(from: number, steps: number): number[] {
  const out: number[] = [];
  let at = from, dir = 1;
  for (let i = 0; i < steps; i++) { if (at === LAST) dir = -1; at += dir; out.push(at); }
  return out;
}
export const ROLL_MS = 950, STEP_MS = 230, JUMP_MS = 1500;

export interface SnakePlayer { id: string; pos: number; absent: boolean; left: boolean }
export interface SnakeMove { seq: number; by: string; dice: number[]; path: number[]; jump: { from: number; to: number } | null; again: boolean }
export interface SnakesView {
  board: SnakeBoard; diceCount: number; players: SnakePlayer[]; turn: number; phase: 'roll' | 'move' | 'over' | 'done';
  deadline: number; last: SnakeMove | null; winner: string | null;
}
