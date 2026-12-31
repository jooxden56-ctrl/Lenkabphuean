import type { BotLevel, GameMeta, GameOptions, Standing } from '../../shared/types.ts';
import type { Tx } from '../db.ts';

export interface EngineContext {
  now: number;
  /** จำนวนเต็มสุ่ม 0 … max-1 */
  random(max: number): number;
}

export type Presence = 'here' | 'away' | 'left';

/**
 * สัญญาของเกมหนึ่งเกม แพลตฟอร์มดูแลห้อง ผู้เล่น เวลา การส่งข้อมูล และการบันทึกผลให้ทั้งหมด
 * ตัวเกมมีหน้าที่แค่เปลี่ยน state ตามกติกา และ state ต้องแปลงเป็น JSON ได้
 *
 * เกมผลัดตา: ใช้ wakeAt บอกเวลาที่ต้องเรียก advance ครั้งถัดไป (หมดเวลาตา, เปิดเฉลย ฯลฯ)
 * เกมเรียลไทม์: ตั้ง tickMs แล้ว advance จะถูกเรียกตามจังหวะคงที่
 */
export interface GameModule<State = any, Prepared = any> {
  meta: GameMeta;
  tickMs?: number;
  /** ส่งภาพรวมให้ผู้เล่นทุก ๆ กี่ tick */
  broadcastEvery?: number;
  /** true ถ้าทุกคนเห็นข้อมูลเหมือนกัน จะได้สร้าง view ครั้งเดียว */
  sharedView?: boolean;
  /** true ถ้ากู้เกมที่ค้างอยู่ได้หลังเซิร์ฟเวอร์รีสตาร์ต */
  resumable: boolean;

  prepare?(db: Tx, options: GameOptions): Promise<Prepared>;
  create(playerIds: string[], options: GameOptions, prepared: Prepared, ctx: EngineContext): State;
  /** โยน UserError ถ้าการกระทำผิดกติกา */
  /** คืน { relay } เพื่อส่งเฉพาะสิ่งที่เพิ่มขึ้นให้ทุกคนในห้อง แทนการส่งภาพรวมใหม่ทั้งหมด */
  action(state: State, playerId: string, action: unknown, ctx: EngineContext): void | { relay: unknown };
  advance(state: State, ctx: EngineContext): void;
  wakeAt?(state: State): number | null;
  setPresence(state: State, playerId: string, presence: Presence, ctx: EngineContext): void;
  /** สิ่งที่บอทจะทำ ณ ตอนนี้ หรือ null ถ้ายังไม่ถึงตา */
  bot?(state: State, playerId: string, level: BotLevel, ctx: EngineContext): unknown;
  /** โยน UserError ถ้าข้อความในแชตห้องจะทำให้เกมเสีย */
  checkChat?(state: State, playerId: string, text: string): void;
  /** full คือภาพรวมทั้งหมดสำหรับคนที่เพิ่งเข้ามา เกมที่ใช้ relay จะละส่วนที่ส่งไปแล้วได้เมื่อ full เป็น false */
  view(state: State, viewerId: string | null, full?: boolean): unknown;
  isOver(state: State): boolean;
  /** อันดับ ณ ตอนนี้ แพลตฟอร์มอาจเรียกก่อนเกมจบถ้าเหลือผู้เล่นคนเดียว */
  standings(state: State): Standing[];
}

/** แปลงคะแนนเป็นอันดับ ผู้ที่เท่ากันได้อันดับเดียวกัน */
export function rank<T extends { score: number; left: boolean }>(
  items: T[], compare: (a: T, b: T) => number,
): (T & { placement: number })[] {
  const sorted = [...items].sort((a, b) => Number(a.left) - Number(b.left) || compare(a, b));
  const out: (T & { placement: number })[] = [];
  sorted.forEach((item, i) => {
    const prev = sorted[i - 1];
    const tie = prev && prev.left === item.left && compare(prev, item) === 0;
    out.push({ ...item, placement: tie ? out[i - 1].placement : i + 1 });
  });
  return out;
}
