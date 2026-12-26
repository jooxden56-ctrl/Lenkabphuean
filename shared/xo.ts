export const XO_THEMES = [
  { value: 'space', label: 'ขอบหลุมดำ' },
  { value: 'sea', label: 'วิหารใต้ทะเล' },
  { value: 'lava', label: 'บัลลังก์ลาวา' },
  { value: 'loy', label: 'คืนลอยกระทง' },
] as const;
export type XoTheme = (typeof XO_THEMES)[number]['value'];
export const XO_MODES = [
  { value: 'cube', label: 'คิวบ์ 3 ชั้น' },
  { value: 'vanish', label: 'หมากสลาย' },
  { value: 'classic', label: 'คลาสสิก 3×3' },
] as const;
export type XoMode = (typeof XO_MODES)[number]['value'];

/** โหมดหมากสลาย: มีหมากบนกระดานได้คนละเท่านี้ */
export const VANISH_KEEP = 3;
export const layersOf = (mode: XoMode) => (mode === 'cube' ? 3 : 1);

/** ช่อง = ชั้น × 9 + แถว × 3 + หลัก */
export const cellAt = (layer: number, row: number, col: number) => layer * 9 + row * 3 + col;
export const cellPosition = (cell: number) => ({ layer: Math.floor(cell / 9), row: Math.floor(cell / 3) % 3, col: cell % 3 });

/** ทุกแนวที่ชนะได้: 8 แนวในกระดานชั้นเดียว และ 49 แนวในคิวบ์ */
function buildLines(layers: number): number[][] {
  const lines: number[][] = [];
  const steps = [-1, 0, 1];
  for (let l = 0; l < layers; l++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    for (const dl of layers > 1 ? steps : [0]) for (const dr of steps) for (const dc of steps) {
      // เก็บทิศเดียวของแต่ละแนว
      if (dl * 9 + dr * 3 + dc <= 0) continue;
      const end = [l + dl * 2, r + dr * 2, c + dc * 2];
      if (end[0] < 0 || end[0] >= layers || end[1] < 0 || end[1] > 2 || end[2] < 0 || end[2] > 2) continue;
      lines.push([0, 1, 2].map((k) => cellAt(l + dl * k, r + dr * k, c + dc * k)));
    }
  }
  return lines;
}
const LINES = { 1: buildLines(1), 3: buildLines(3) };
export const linesFor = (mode: XoMode) => LINES[layersOf(mode) as 1 | 3];

export interface XoPlayer { id: string; score: number; meteor: boolean; absent: boolean; left: boolean }
export interface XoEvent { seq: number; type: 'place' | 'meteor'; by: 0 | 1; cell: number; vanished: number | null }
export interface XoView {
  mode: XoMode;
  theme: XoTheme;
  target: number;
  meteors: boolean;
  /** คนแรกเล่น X คนที่สองเล่น O */
  players: XoPlayer[];
  cells: (0 | 1 | null)[];
  /** ช่องที่ลงไว้ เรียงจากเก่าไปใหม่ */
  order: number[];
  turn: 0 | 1;
  round: number;
  phase: 'play' | 'roundEnd' | 'done';
  deadline: number;
  line: number[] | null;
  winner: 0 | 1 | null;
  last: XoEvent | null;
}

/** หมากที่จะหายไปเมื่อผู้เล่นคนนี้ลงตัวถัดไป */
export function nextToVanish(view: Pick<XoView, 'mode' | 'cells' | 'order'>, player: 0 | 1): number | null {
  if (view.mode !== 'vanish') return null;
  const mine = view.order.filter((c) => view.cells[c] === player);
  return mine.length >= VANISH_KEEP ? mine[0] : null;
}
