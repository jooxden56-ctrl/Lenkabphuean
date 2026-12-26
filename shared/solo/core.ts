/**
 * สัญญาของเกมเล่นคนเดียว
 * กติกาเดินเป็นก้าวคงที่ 60 ครั้งต่อวินาที และใช้แค่ + - * / กับ sqrt ซึ่งทุกเครื่องคิดได้ค่าเท่ากันเป๊ะ
 * เบราว์เซอร์ส่งเฉพาะจังหวะที่กด แล้วเซิร์ฟเวอร์เล่นซ้ำเพื่อคิดคะแนนเอง
 */
export const HZ = 60;
export const DT = 1 / HZ;
/** ยาวสุดต่อรอบ 1 ชั่วโมงครึ่ง */
export const MAX_TICKS = HZ * 60 * 90;
export const MAX_INPUTS = 20_000;

export interface SoloState { t: number; rng: number; score: number; over: string | null; /** สิ่งที่เกิดขึ้นตั้งแต่วาดครั้งก่อน ผู้เรียกเป็นคนล้าง */ events: SoloEvent[] }
export interface SoloEvent { type: string; x?: number; y?: number; z?: number; n?: number }
export interface SoloGame<S extends SoloState = SoloState> {
  create(seed: number): S;
  /** รับการกดก่อนเดินก้าวถัดไป */
  act(s: S, code: number): void;
  step(s: S): void;
  /** ข้อความสรุปสั้น ๆ ใต้คะแนน */
  detail(s: S): string;
}

/** สุ่มแบบทำซ้ำได้ (mulberry32) คืนค่า 0 ถึงน้อยกว่า 1 */
export function random(s: { rng: number }) {
  s.rng = (s.rng + 0x6D2B79F5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** เล่นซ้ำจาก [ก้าวที่ผ่านไปตั้งแต่ครั้งก่อน, รหัสการกด, ...] แบ่งทำทีละนิดให้เซิร์ฟเวอร์ตอบคนอื่นได้ระหว่างทาง */
export async function replay<S extends SoloState>(game: SoloGame<S>, seed: number, ticks: number, inputs: number[], breathe: () => Promise<unknown>): Promise<S> {
  const s = game.create(seed);
  let i = 0, next = inputs.length ? inputs[0] : Infinity, since = Date.now();
  while (s.t < ticks && !s.over) {
    while (s.t === next && !s.over) {
      game.act(s, inputs[i + 1]);
      i += 2;
      next = i < inputs.length ? next + inputs[i] : Infinity;
    }
    game.step(s);
    s.events.length = 0;
    if ((s.t & 63) === 0 && Date.now() - since > 6) { await breathe(); since = Date.now(); }
  }
  return s;
}
