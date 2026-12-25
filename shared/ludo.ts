/**
 * กระดาน Ludo แบบ N แขน (N = 4 คือกระดานกากบาทคลาสสิก, 5–8 คือกระดานรูปดาว)
 * แต่ละแขนกว้าง 3 ช่อง ยาว 6 ช่อง จึงมีช่องวิ่งรอบนอก 13 ช่องต่อแขน
 *
 * ตำแหน่งหมาก ("step") ของผู้เล่นแต่ละคน:
 *   -1                อยู่ในบ้าน
 *   0 … ringEnd       ช่องวิ่งรอบนอก นับจากช่องออกตัวของตัวเอง
 *   ringEnd+1 … +5    ทางเข้าเส้นชัยสีของตัวเอง
 *   goal              ถึงเส้นชัย
 */
export const CELLS_PER_ARM = 13;
export const HOME_CELLS = 5;
export const START_CELL = 8;
export const STAR_CELL = 3;

export const armsFor = (players: number) => Math.max(4, players);
export const ringSize = (arms: number) => arms * CELLS_PER_ARM;
export const ringEnd = (arms: number) => ringSize(arms) - 2;
export const goalStep = (arms: number) => ringEnd(arms) + HOME_CELLS + 1;

/** ช่องบนวงรอบนอกของหมาก หรือ null ถ้าไม่ได้อยู่บนวง */
export function ringCell(arms: number, arm: number, step: number): number | null {
  if (step < 0 || step > ringEnd(arms)) return null;
  return (arm * CELLS_PER_ARM + START_CELL + step) % ringSize(arms);
}

export const isSafeCell = (cell: number) => {
  const local = cell % CELLS_PER_ARM;
  return local === START_CELL || local === STAR_CELL;
};

/** จัดที่นั่งให้ห่างกันที่สุดเมื่อผู้เล่นน้อยกว่าจำนวนแขน */
export function seatArms(players: number): number[] {
  if (players === 2) return [0, 2];
  return Array.from({ length: players }, (_, i) => i);
}

export interface LudoPlayer { id: string; arm: number; tokens: number[]; absent: boolean; left: boolean }
export interface LudoMove {
  seq: number;
  playerId: string;
  token: number;
  from: number;
  to: number;
  captured: { playerId: string; token: number; from: number }[];
}
export type LudoPhase = 'roll' | 'move' | 'pass' | 'done';
export interface LudoView {
  arms: number;
  players: LudoPlayer[];
  turn: number;
  phase: LudoPhase;
  dice: number | null;
  /** เพิ่มขึ้นทุกครั้งที่ทอย ใช้สั่งแอนิเมชันลูกเต๋า */
  rollSeq: number;
  movable: number[];
  deadline: number;
  lastMove: LudoMove | null;
}

export interface Point { x: number; y: number }

/** พิกัดกลางช่อง หน่วยเป็น "ช่อง" โดยจุดกลางกระดานคือ (0,0) */
export function boardGeometry(arms: number) {
  const apothem = 3 / (2 * Math.tan(Math.PI / arms));
  const angleOf = (arm: number) => (arm / arms) * Math.PI * 2 - Math.PI / 2;
  const place = (arm: number, along: number, side: number): Point => {
    const a = angleOf(arm);
    return {
      x: Math.cos(a) * along - Math.sin(a) * side,
      y: Math.sin(a) * along + Math.cos(a) * side,
    };
  };
  const ringPoint = (cell: number): Point => {
    const arm = Math.floor(cell / CELLS_PER_ARM);
    const i = cell % CELLS_PER_ARM;
    if (i < 6) return place(arm, apothem + i + 0.5, -1);
    if (i === 6) return place(arm, apothem + 5.5, 0);
    return place(arm, apothem + 12 - i + 0.5, 1);
  };
  const homePoint = (arm: number, i: number) => place(arm, apothem + 4.5 - i, 0);
  const half = Math.PI / arms;
  const yardDistance = arms === 4 ? 4.5 * Math.SQRT2 : apothem + 5.4;
  const yardRadius = Math.min(2.7, yardDistance * Math.sin(half) - 1.75);
  const yardCenter = (arm: number): Point => {
    const a = angleOf(arm) + half;
    return { x: Math.cos(a) * yardDistance, y: Math.sin(a) * yardDistance };
  };
  const yardPoint = (arm: number, token: number, count: number): Point => {
    const c = yardCenter(arm);
    const a = angleOf(arm) + half + (token / count) * Math.PI * 2 + Math.PI / 4;
    const r = count === 1 ? 0 : yardRadius * 0.48;
    return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
  };
  const goalPoint = (arm: number, token: number, count: number): Point =>
    place(arm, apothem * 0.62, (token - (count - 1) / 2) * 0.42);
  return {
    apothem,
    radius: Math.max(Math.hypot(apothem + 6, 1.5), yardDistance + yardRadius + 0.25) + 0.1,
    angleOf,
    ringPoint,
    homePoint,
    yardCenter,
    yardRadius,
    tokenPoint(arm: number, step: number, token: number, count: number): Point {
      if (step < 0) return yardPoint(arm, token, count);
      const cell = ringCell(arms, arm, step);
      if (cell !== null) return ringPoint(cell);
      if (step >= goalStep(arms)) return goalPoint(arm, token, count);
      return homePoint(arm, step - ringEnd(arms) - 1);
    },
    yardPoint,
  };
}
