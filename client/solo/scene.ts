import type { SoloState } from '../../shared/solo/core.ts';

export type Phase = 'ready' | 'play' | 'pause' | 'over';
export interface SoloFrame<S extends SoloState> {
  s: S;
  /** เศษของก้าวที่ยังไม่ถึงรอบคำนวณ 0–1 ใช้วาดให้ลื่นบนจอที่เร็วกว่า 60 ภาพต่อวินาที */
  extra: number;
  /** มิลลิวินาทีจากภาพก่อน เป็น 0 ตอนหยุดพัก */
  dt: number;
  phase: Phase;
  /** จุดเล็ง 0–1000 */
  aim: number;
}
export interface SoloScene<S extends SoloState> { render(f: SoloFrame<S>): void; dispose(): void }
