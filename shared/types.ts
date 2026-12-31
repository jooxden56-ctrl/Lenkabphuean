import type { Look } from './rewards.ts';

export type GameMode = 'turn-based' | 'real-time';

export interface Avatar { face: number; color: number }

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatar: Avatar;
  xp: number;
  /** ของแต่งที่ใส่อยู่ */
  look: Look;
  bot?: BotLevel;
}
export type BotLevel = 'easy' | 'medium' | 'hard';
export const BOT_LEVELS: { value: BotLevel; label: string; name: string }[] = [
  { value: 'easy', label: 'ง่าย', name: 'บอทมือใหม่' }, { value: 'medium', label: 'กลาง', name: 'บอทขาประจำ' }, { value: 'hard', label: 'โหด', name: 'บอทเซียน' },
];
/** ข้อมูลของตัวเอง */
export interface MeUser extends PublicUser { coins: number; hasRecovery: boolean; /** ส่งมาครั้งเดียวตอนสมัครหรือกู้บัญชี */ recoveryCode?: string }

export const REPORT_REASONS = [
  { value: 'rude', label: 'พูดจาหยาบคายหรือคุกคาม' }, { value: 'sexual', label: 'เนื้อหาทางเพศ' },
  { value: 'cheat', label: 'โกงหรือก่อกวนเกม' }, { value: 'spam', label: 'สแปมหรือหลอกลวง' }, { value: 'other', label: 'อื่น ๆ' },
];
export interface AdminReport { id: string; reason: string; note: string; evidence: string[]; at: string; reporter: string; target: PublicUser; suspended: boolean; total: number }

export type OptionValue = string | number;
export interface OptionDef {
  key: string;
  label: string;
  default: OptionValue;
  choices: { value: OptionValue; label: string }[];
}
export type GameOptions = Record<string, OptionValue>;

export interface GameMeta {
  id: string;
  name: string;
  tagline: string;
  howTo: string[];
  mode: GameMode;
  minPlayers: number;
  /** มีบอทให้เล่นด้วย luck คือเกมดวง ไม่มีระดับให้เลือก */
  bots?: 'skill' | 'luck';
  maxPlayers: number;
  options: OptionDef[];
}

export interface Standing {
  playerId: string;
  /** 1 คืออันดับแรก ผู้เล่นที่เสมอกันได้อันดับเดียวกัน */
  placement: number;
  score: number;
  detail?: string;
}

export interface MatchResult extends Standing {
  ratingBefore: number;
  ratingAfter: number;
  xpGained: number;
  coinsGained?: number;
}

export interface RoomPlayer {
  user: PublicUser;
  color: number;
  ready: boolean;
  connected: boolean;
  /** ออกจากห้องระหว่างแข่ง (นับเป็นยอมแพ้) */
  left: boolean;
}

export interface ChatMessage {
  id: string;
  /** null คือข้อความจากระบบ */
  userId: string | null;
  name: string;
  text: string;
  at: number;
}

export type RoomStatus = 'lobby' | 'playing' | 'finished';

export interface RoomView {
  code: string;
  gameId: string;
  hostId: string;
  isPublic: boolean;
  maxPlayers: number;
  status: RoomStatus;
  options: GameOptions;
  players: RoomPlayer[];
  chat: ChatMessage[];
  results: MatchResult[] | null;
  /** ทุกคนที่แข่งรอบล่าสุด รวมคนที่ออกจากห้องไปแล้ว */
  resultPlayers: RoomPlayer[];
  /** true ถ้าบันทึกผลลงฐานข้อมูลไม่สำเร็จ */
  resultsUnsaved: boolean;
  /** ห้องสู้บอท ไม่นับเรตติ้ง */
  bot: BotLevel | null;
}

export interface LobbyRoom {
  code: string;
  gameId: string;
  hostName: string;
  players: number;
  maxPlayers: number;
}

export interface GameUpdate<V = unknown> { gameId: string; now: number; view: V }

export interface Friend {
  user: PublicUser;
  status: 'accepted' | 'incoming' | 'outgoing';
  online: boolean;
  /** เปิดแจ้งเตือนไว้ ชวนได้แม้ไม่ได้เปิดเว็บ */
  reachable: boolean;
  room: { code: string; gameId: string; joinable: boolean } | null;
  unread: number;
}

export interface DirectMessage {
  id: string;
  senderId: string;
  recipientId: string;
  body: string;
  createdAt: string;
}

export interface LeaderboardRow {
  rank: number;
  user: PublicUser;
  value: number;
  played: number;
  wins: number;
}

export interface MatchSummary {
  id: string;
  gameId: string;
  endedAt: string;
  durationSec: number;
  players: (MatchResult & { user: PublicUser })[];
}

export interface PlayerStats {
  gameId: string;
  rating: number;
  played: number;
  wins: number;
}

export interface Invite { code: string; gameId: string; from: PublicUser }

export type Ack<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export const FACE_COUNT = 6;
export const COLOR_COUNT = 8;
export const MAX_PLAYERS = 8;
export const levelOf = (xp: number) => Math.floor(Math.sqrt(xp / 50)) + 1;
export const xpForLevel = (level: number) => (level - 1) ** 2 * 50;
