import type { PublicUser } from '../types.ts';
import type { RewardNews } from '../rewards.ts';
import type { SoloGame } from './core.ts';
import { runner } from './runner.ts';
import { tower } from './tower.ts';
import { fruit } from './fruit.ts';

export interface SoloMeta { id: string; name: string; tagline: string; howTo: string[]; keys: string }
export const SOLO: SoloMeta[] = [
  { id: 'runner', name: 'วิ่งหนียักษ์', tagline: 'วิ่งผ่านตลาดน้ำ วัด และป่าหิมพานต์ อย่าให้ยักษ์ตามทัน',
    howTo: ['ปัดซ้าย ขวา เปลี่ยนเลน', 'ปัดขึ้นกระโดด ปัดลงสไลด์', 'ชนข้างครั้งแรกแค่สะดุด ครั้งที่สองยักษ์จับได้'], keys: 'ใช้ปุ่มลูกศรหรือ W A S D' },
  { id: 'tower', name: 'ตึกเสียดฟ้า', tagline: 'วางชั้นให้ตรงจังหวะ สร้างจากพื้นดินขึ้นไปถึงอวกาศ',
    howTo: ['แตะเพื่อวางชั้นที่กำลังเลื่อน', 'ส่วนที่เกินจะถูกตัดทิ้ง', 'วางตรงเป๊ะติดกัน 3 ชั้น ตึกจะกว้างขึ้น'], keys: 'กด Space เพื่อวาง' },
  { id: 'fruit', name: 'ผลไม้รวมร่าง', tagline: 'หย่อนผลไม้ไทยลงโถ ลูกเหมือนกันรวมร่างจนเป็นทุเรียน',
    howTo: ['ลากเพื่อเล็ง ปล่อยเพื่อหย่อน', 'ลูกเหมือนกันแตะกันจะรวมเป็นลูกที่ใหญ่กว่า', 'อย่าให้กองล้นเส้นแดง'], keys: 'ลูกศรเพื่อเล็ง กด Space เพื่อหย่อน' },
];
export const SOLO_GAMES: Record<string, SoloGame<any>> = { runner, tower, fruit };

export interface SoloRow { rank: number; user: PublicUser; score: number; detail: string; at: string }
export type SoloScope = 'all' | 'week' | 'friends' | 'daily';
export interface Challenge { code: string; gameId: string; score: number; detail: string; at: string; user: PublicUser; top: SoloRow[] }
export interface SoloStart { token: string; seed: number; best: number; /** คะแนนของคนอื่น เรียงจากน้อยไปมาก ใช้เป็นเป้าให้แซง */ rivals: { name: string; score: number }[]; /** รอบที่เหลือของด่านประจำวัน */ triesLeft?: number }
export interface SoloResult { runId: string; news: RewardNews; score: number; detail: string; best: number; isBest: boolean; rank: number }
