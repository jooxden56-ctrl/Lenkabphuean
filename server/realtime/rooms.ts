import { randomInt, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import type { Db } from '../db.ts';
import type { Cache } from '../redis.ts';
import { UserError } from '../errors.ts';
import type { RewardNews } from '../../shared/rewards.ts';
import { cleanOptions, getGame } from '../games/registry.ts';
import type { EngineContext, GameModule, Presence } from '../games/module.ts';
import {
  BOT_LEVELS, MAX_PLAYERS,
  type BotLevel,
  type ChatMessage, type GameOptions, type GameUpdate, type LobbyRoom, type MatchResult,
  type PublicUser, type RoomPlayer, type RoomStatus, type RoomView, type Standing,
} from '../../shared/types.ts';
import { saveBotMatch, saveMatch } from './results.ts';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROOM_TTL_SECONDS = 6 * 60 * 60;
const CHAT_KEEP = 60;
const MAX_CATCH_UP_TICKS = 5;

/** ส่วนที่บันทึกลง Redis */
interface RoomData {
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
  resultPlayers: RoomPlayer[];
  resultsUnsaved: boolean;
  match: { id: string; startedAt: number; state: unknown } | null;
  bot: BotLevel | null;
}

interface Room extends RoomData {
  timer?: NodeJS.Timeout;
  loop?: NodeJS.Timeout;
  botTimer?: NodeJS.Timeout;
  saveTimer?: NodeJS.Timeout;
  starting?: boolean;
  graceTimers: Map<string, NodeJS.Timeout>;
}

export interface RoomTimings { lobbyGraceMs: number; gameGraceMs: number; botThinkMs?: number }

const context = (): EngineContext => ({ now: Date.now(), random: (max) => randomInt(max) });

export class RoomManager {
  private rooms = new Map<string, Room>();
  private roomOf = new Map<string, string>();
  private io: Server;
  private db: Db;
  private redis: Cache;
  private timings: RoomTimings;
  /** ปิดเซิร์ฟเวอร์อยู่ สถานะล่าสุดถูกบันทึกแล้วและต้องไม่เปลี่ยนอีก */
  closed = false;
  /** เรียกเมื่อห้องของผู้ใช้เปลี่ยน เพื่ออัปเดตรายชื่อเพื่อน */
  onUserRoomChange: (userId: string) => void = () => {};

  constructor(io: Server, db: Db, redis: Cache, timings: RoomTimings = { lobbyGraceMs: 45_000, gameGraceMs: 120_000 }) {
    this.io = io;
    this.db = db;
    this.redis = redis;
    this.timings = timings;
  }

  // ── ข้อมูลสำหรับแสดงผล ────────────────────────────────────────────

  private view(room: Room): RoomView {
    const { code, gameId, hostId, isPublic, maxPlayers, status, options, players, chat, results, resultPlayers, resultsUnsaved, bot } = room;
    return { bot, code, gameId, hostId, isPublic, maxPlayers, status, options, players, chat, results, resultPlayers, resultsUnsaved };
  }

  publicRooms(): LobbyRoom[] {
    return [...this.rooms.values()].filter((r) => this.isOpen(r) && r.isPublic).map((r) => ({
      code: r.code, gameId: r.gameId, players: r.players.length, maxPlayers: r.maxPlayers,
      hostName: r.players.find((p) => p.user.id === r.hostId)?.user.displayName ?? '',
    }));
  }

  whereIs(userId: string) {
    const room = this.rooms.get(this.roomOf.get(userId) ?? '');
    return room ? { code: room.code, gameId: room.gameId, joinable: this.isOpen(room) } : null;
  }

  private isOpen(room: Room) {
    return room.status !== 'playing' && !room.starting && room.players.length < room.maxPlayers;
  }

  private roomFor(userId: string): Room {
    const room = this.rooms.get(this.roomOf.get(userId) ?? '');
    if (!room) throw new UserError('คุณไม่ได้อยู่ในห้อง');
    return room;
  }

  private hosted(userId: string): Room {
    const room = this.roomFor(userId);
    if (room.hostId !== userId) throw new UserError('เฉพาะหัวหน้าห้องเท่านั้น');
    if (room.status === 'playing' || room.starting) throw new UserError('เกมกำลังดำเนินอยู่');
    return room;
  }

  // ── สร้าง เข้า ออก ────────────────────────────────────────────────

  create(user: PublicUser, input: { gameId?: unknown; isPublic?: unknown; maxPlayers?: unknown; options?: unknown }): RoomView {
    const game = getGame(input.gameId);
    this.assertFree(user.id);
    let code = '';
    do code = Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
    while (this.rooms.has(code));
    const room: Room = {
      code, gameId: game.meta.id, hostId: user.id, isPublic: input.isPublic === true,
      maxPlayers: this.cleanMax(game, input.maxPlayers), status: 'lobby',
      options: cleanOptions(game, input.options), players: [], chat: [], results: null, resultPlayers: [], resultsUnsaved: false, bot: null,
      match: null, graceTimers: new Map(),
    };
    this.rooms.set(code, room);
    this.addPlayer(room, user);
    return this.view(room);
  }

  /** เปิดห้องส่วนตัวกับบอทแล้วเริ่มทันที */
  async createWithBot(user: PublicUser, input: { gameId?: unknown; level?: unknown; options?: unknown }): Promise<RoomView> {
    const game = getGame(input.gameId), level = game.meta.bots === 'luck' ? BOT_LEVELS[0] : BOT_LEVELS.find((b) => b.value === input.level);
    if (!game.bot || !level) throw new UserError('เกมนี้ยังไม่มีบอท');
    const { code } = this.create(user, { gameId: input.gameId, options: input.options, maxPlayers: 2 }), room = this.rooms.get(code)!;
    this.addBot(room, level.value);
    await this.start(user.id);
    return this.view(room);
  }

  private addBot(room: Room, level: BotLevel) {
    room.bot = level;
    const color = room.players[0].color === 1 ? 5 : 1, name = BOT_LEVELS.find((b) => b.value === level)!.name;
    room.players = room.players.filter((p) => !p.user.bot);
    room.players.push({ user: { id: 'bot', username: 'bot', displayName: name, avatar: { face: 5, color }, xp: 0, look: {}, bot: level }, color, ready: true, connected: true, left: false });
  }

  /** ข้อความล่าสุดของอีกฝ่ายในห้องที่อยู่ด้วยกัน ใช้ประกอบการรายงาน */
  linesOf(viewerId: string, targetId: string): string[] {
    const room = this.rooms.get(this.roomOf.get(viewerId) ?? '');
    return room ? room.chat.filter((c) => c.userId === targetId).slice(-20).map((c) => c.text) : [];
  }

  join(user: PublicUser, code: unknown, avoid: Set<string> = new Set()): RoomView {
    const room = this.rooms.get(String(code ?? '').trim().toUpperCase());
    if (!room) throw new UserError('ไม่พบห้องนี้ ตรวจรหัสอีกครั้ง หรือห้องอาจปิดไปแล้ว', 404);
    if (this.roomOf.get(user.id) === room.code) {
      this.connected(user.id);
      return this.view(room);
    }
    this.assertFree(user.id);
    if (room.status === 'playing' || room.starting) throw new UserError('ห้องนี้เริ่มเกมไปแล้ว รอรอบถัดไป');
    if (room.players.length >= room.maxPlayers) throw new UserError('ห้องเต็มแล้ว');
    if (room.players.some((p) => avoid.has(p.user.id))) throw new UserError('เข้าห้องนี้ไม่ได้');
    this.addPlayer(room, user);
    return this.view(room);
  }

  quickPlay(user: PublicUser, gameId: unknown, avoid: Set<string> = new Set()): RoomView {
    const game = getGame(gameId);
    this.assertFree(user.id);
    const open = [...this.rooms.values()]
      .filter((r) => r.isPublic && r.gameId === game.meta.id && this.isOpen(r) && !r.players.some((p) => avoid.has(p.user.id)))
      .sort((a, b) => b.players.length - a.players.length)[0];
    return open ? this.join(user, open.code) : this.create(user, { gameId, isPublic: true });
  }

  leave(userId: string) {
    const room = this.roomFor(userId);
    this.removePlayer(room, userId, 'ออกจากห้อง');
  }

  kick(hostId: string, targetId: unknown) {
    const room = this.hosted(hostId);
    if (targetId === hostId || !room.players.some((p) => p.user.id === targetId)) throw new UserError('ไม่พบผู้เล่นคนนี้ในห้อง');
    this.removePlayer(room, targetId as string, 'ถูกนำออกจากห้อง');
    this.io.to(`user:${targetId}`).emit('room:kicked');
  }

  private assertFree(userId: string) {
    if (this.roomOf.has(userId)) throw new UserError('คุณอยู่ในห้องอื่นอยู่แล้ว ออกจากห้องนั้นก่อน');
  }

  private cleanMax(game: GameModule, value: unknown) {
    const n = Number.isInteger(value) ? value as number : game.meta.maxPlayers;
    return Math.max(game.meta.minPlayers, Math.min(game.meta.maxPlayers, MAX_PLAYERS, n));
  }

  private addPlayer(room: Room, user: PublicUser) {
    const used = new Set(room.players.map((p) => p.color));
    const wanted = user.avatar.color;
    const color = used.has(wanted) ? [0, 1, 2, 3, 4, 5, 6, 7].find((c) => !used.has(c))! : wanted;
    room.players.push({ user, color, ready: false, connected: true, left: false });
    this.roomOf.set(user.id, room.code);
    this.io.in(`user:${user.id}`).socketsJoin(`room:${room.code}`);
    this.system(room, `${user.displayName} เข้าห้อง`);
    this.changed(room);
    this.onUserRoomChange(user.id);
  }

  private removePlayer(room: Room, userId: string, reason: string) {
    const player = room.players.find((p) => p.user.id === userId);
    if (!player) return;
    clearTimeout(room.graceTimers.get(userId));
    room.graceTimers.delete(userId);
    this.roomOf.delete(userId);
    if (player.user.bot) room.bot = null;
    this.io.in(`user:${userId}`).socketsLeave(`room:${room.code}`);
    this.io.to(`user:${userId}`).emit('room:state', null);
    this.system(room, `${player.user.displayName} ${reason}`);

    if (room.status === 'playing') {
      player.left = true;
      player.connected = false;
      this.presence(room, userId, 'left');
    } else {
      room.players = room.players.filter((p) => p !== player);
    }
    const remaining = room.players.filter((p) => !p.left && !p.user.bot);
    if (!remaining.length) {
      // ห้องที่กำลังบันทึกผลอยู่จะบันทึกต่อจนเสร็จ
      this.close(room);
    } else {
      if (room.hostId === userId) {
        room.hostId = (remaining.find((p) => p.connected) ?? remaining[0]).user.id;
        this.system(room, `${remaining.find((p) => p.user.id === room.hostId)!.user.displayName} เป็นหัวหน้าห้องแทน`);
      }
      this.changed(room);
    }
    this.onUserRoomChange(userId);
  }

  private close(room: Room) {
    this.stopEngine(room);
    clearTimeout(room.saveTimer);
    room.graceTimers.forEach((t) => clearTimeout(t));
    this.rooms.delete(room.code);
    this.redis.del(`room:${room.code}`).catch(() => {});
    this.redis.srem('rooms', room.code).catch(() => {});
    this.broadcastLobby();
  }

  // ── การเชื่อมต่อ ──────────────────────────────────────────────────

  /** ผู้ใช้เชื่อมต่อ (หรือกลับมา) คืนห้องที่ค้างอยู่ให้ */
  connected(userId: string) {
    const room = this.rooms.get(this.roomOf.get(userId) ?? '');
    if (!room) return;
    clearTimeout(room.graceTimers.get(userId));
    room.graceTimers.delete(userId);
    this.io.in(`user:${userId}`).socketsJoin(`room:${room.code}`);
    const player = room.players.find((p) => p.user.id === userId)!;
    player.connected = true;
    if (room.status === 'playing') this.presence(room, userId, 'here');
    this.changed(room);
    if (room.match) this.sendGame(room, userId);
  }

  /** ผู้ใช้หลุดทุกอุปกรณ์แล้ว */
  disconnected(userId: string) {
    if (this.closed) return;
    const room = this.rooms.get(this.roomOf.get(userId) ?? '');
    if (!room) return;
    const player = room.players.find((p) => p.user.id === userId)!;
    player.connected = false;
    if (room.status !== 'playing') player.ready = false;
    else this.presence(room, userId, 'away');
    this.armGrace(room, userId);
    this.changed(room);
  }

  private armGrace(room: Room, userId: string) {
    clearTimeout(room.graceTimers.get(userId));
    const ms = room.status === 'playing' ? this.timings.gameGraceMs : this.timings.lobbyGraceMs;
    room.graceTimers.set(userId, setTimeout(() => this.removePlayer(room, userId, 'หลุดการเชื่อมต่อ'), ms));
  }

  updateUser(user: PublicUser) {
    const room = this.rooms.get(this.roomOf.get(user.id) ?? '');
    const player = room?.players.find((p) => p.user.id === user.id);
    if (!room || !player) return;
    player.user = user;
    this.changed(room);
  }

  // ── ในห้อง ────────────────────────────────────────────────────────

  setReady(userId: string, ready: unknown) {
    const room = this.roomFor(userId);
    if (room.status === 'playing') throw new UserError('เกมกำลังดำเนินอยู่');
    room.players.find((p) => p.user.id === userId)!.ready = ready === true;
    this.changed(room);
  }

  configure(hostId: string, input: { bot?: unknown; gameId?: unknown; isPublic?: unknown; maxPlayers?: unknown; options?: unknown }) {
    const room = this.hosted(hostId);
    const game = getGame(input.gameId ?? room.gameId);
    const changedGame = game.meta.id !== room.gameId;
    if (game.meta.maxPlayers < room.players.length) throw new UserError(`${game.meta.name} เล่นได้ไม่เกิน ${game.meta.maxPlayers} คน แต่ในห้องมี ${room.players.length} คน`);
    if (room.bot && !game.bot) throw new UserError('เกมนี้ยังไม่มีบอท นำบอทออกจากห้องก่อน');
    const level = BOT_LEVELS.find((b) => b.value === input.bot);
    if (room.bot && level && game.meta.bots === 'skill') this.addBot(room, level.value);
    const max = this.cleanMax(game, input.maxPlayers ?? (changedGame ? undefined : room.maxPlayers));
    if (max < room.players.length) throw new UserError('ในห้องมีผู้เล่นมากกว่าจำนวนที่ตั้ง');
    room.options = cleanOptions(game, input.options ?? (changedGame ? {} : room.options));
    room.gameId = game.meta.id;
    room.maxPlayers = max;
    if (typeof input.isPublic === 'boolean') room.isPublic = input.isPublic;
    if (changedGame) {
      room.status = 'lobby';
      room.results = null;
      room.match = null;
      this.system(room, `เปลี่ยนเป็นเกม ${game.meta.name}`);
    }
    // เงื่อนไขเปลี่ยน ให้ทุกคนยืนยันใหม่
    room.players.forEach((p) => { p.ready = false; });
    this.changed(room);
  }

  chat(user: PublicUser, text: unknown) {
    const room = this.roomFor(user.id);
    const clean = String(text ?? '').trim().slice(0, 300);
    if (!clean) throw new UserError('พิมพ์ข้อความก่อนส่ง');
    if (room.status === 'playing' && room.match) getGame(room.gameId).checkChat?.(room.match.state, user.id, clean);
    this.pushChat(room, { id: randomUUID(), userId: user.id, name: user.displayName, text: clean, at: Date.now() });
  }

  private system(room: Room, text: string) {
    this.pushChat(room, { id: randomUUID(), userId: null, name: '', text, at: Date.now() });
  }

  private pushChat(room: Room, message: ChatMessage) {
    room.chat = [...room.chat, message].slice(-CHAT_KEEP);
    this.io.to(`room:${room.code}`).emit('room:chat', message);
    this.save(room);
  }

  // ── วงจรของเกม ────────────────────────────────────────────────────

  async start(hostId: string) {
    const room = this.hosted(hostId);
    const game = getGame(room.gameId);
    if (room.players.length < game.meta.minPlayers) throw new UserError(`ต้องมีผู้เล่นอย่างน้อย ${game.meta.minPlayers} คน`);
    const waiting = room.players.filter((p) => p.user.id !== hostId && !p.ready && !p.user.bot);
    if (waiting.length) throw new UserError(`รอ ${waiting.map((p) => p.user.displayName).join(', ')} กดพร้อม`);

    room.starting = true;
    try {
      const prepared = await game.prepare?.(this.db, room.options);
      // ระหว่างเตรียมข้อมูลอาจมีคนออกไป
      if (!this.rooms.has(room.code) || room.players.length < game.meta.minPlayers) throw new UserError('ผู้เล่นไม่พอ');
      const state = game.create(room.players.map((p) => p.user.id), room.options, prepared, context());
      room.match = { id: randomUUID(), startedAt: Date.now(), state };
      room.status = 'playing';
      room.results = null;
      room.resultsUnsaved = false;
    } finally {
      room.starting = false;
    }
    for (const p of room.players) {
      p.ready = false;
      if (!p.connected) {
        game.setPresence(room.match.state, p.user.id, 'away', context());
        this.armGrace(room, p.user.id);
      }
    }
    this.system(room, 'เริ่มเกมแล้ว');
    this.changed(room);
    this.runEngine(room);
    this.sendGame(room);
    this.scheduleBot(room);
  }

  /** บอทคิดหลังเว้นจังหวะเหมือนคน และให้ภาพเคลื่อนไหวของตาก่อนเล่นจบ */
  private scheduleBot(room: Room) {
    clearTimeout(room.botTimer);
    const game = getGame(room.gameId), match = room.match;
    if (!room.bot || !game.bot || room.status !== 'playing' || !match) return;
    room.botTimer = setTimeout(() => {
      if (room.match !== match || room.status !== 'playing' || !room.bot) return;
      const action = game.bot!(match.state, 'bot', room.bot, context());
      if (action == null) return;
      game.action(match.state, 'bot', action, context());
      this.afterChange(room);
    }, this.timings.botThinkMs ?? 900 + randomInt(700));
  }

  action(userId: string, action: unknown) {
    const room = this.roomFor(userId);
    if (room.status !== 'playing' || !room.match) throw new UserError('ยังไม่ได้เริ่มเกม');
    const game = getGame(room.gameId);
    const out = game.action(room.match.state, userId, action, context());
    if (out?.relay !== undefined) {
      this.io.to(`room:${room.code}`).emit('game:relay', out.relay);
      return this.save(room);
    }
    if (!game.tickMs) this.afterChange(room);
  }

  private presence(room: Room, userId: string, presence: Presence) {
    if (!room.match) return;
    getGame(room.gameId).setPresence(room.match.state, userId, presence, context());
    this.afterChange(room);
  }

  private runEngine(room: Room) {
    const game = getGame(room.gameId);
    if (!game.tickMs) return this.scheduleWake(room);
    let last = performance.now();
    let ticks = 0;
    room.loop = setInterval(() => {
      const due = Math.floor((performance.now() - last) / game.tickMs!);
      if (due <= 0 || !room.match) return;
      // ถ้าเซิร์ฟเวอร์สะดุดนาน ให้ข้ามเวลาแทนการคำนวณรวดเดียว
      last = due > MAX_CATCH_UP_TICKS ? performance.now() : last + due * game.tickMs!;
      let send = false;
      for (let i = 0; i < Math.min(due, MAX_CATCH_UP_TICKS); i++) {
        game.advance(room.match.state, context());
        send ||= ++ticks % (game.broadcastEvery ?? 1) === 0;
      }
      if (game.isOver(room.match.state)) return this.finish(room);
      if (send) this.sendGame(room);
    }, game.tickMs / 3);
  }

  private stopEngine(room: Room) {
    clearInterval(room.loop);
    clearTimeout(room.timer);
    clearTimeout(room.botTimer);
    room.loop = room.timer = undefined;
  }

  private scheduleWake(room: Room) {
    clearTimeout(room.timer);
    const game = getGame(room.gameId);
    const at = room.match && room.status === 'playing' ? game.wakeAt?.(room.match.state) : null;
    if (at == null) return;
    room.timer = setTimeout(() => {
      if (!room.match || room.status !== 'playing') return;
      game.advance(room.match.state, context());
      this.afterChange(room);
    }, Math.max(0, at - Date.now()) + 1);
  }

  private afterChange(room: Room) {
    if (room.status !== 'playing' || !room.match) return;
    const game = getGame(room.gameId);
    this.sendGame(room);
    const active = room.players.filter((p) => !p.left);
    if (game.isOver(room.match.state) || active.length === 1) return this.finish(room);
    if (!game.tickMs) {
      this.scheduleWake(room);
      this.scheduleBot(room);
      this.save(room);
    }
  }

  private sendGame(room: Room, onlyUser?: string) {
    if (!room.match) return;
    const game = getGame(room.gameId);
    const send = (target: string, viewer: string | null) => {
      const update: GameUpdate = { gameId: room.gameId, now: Date.now(), view: game.view(room.match!.state, viewer, !!onlyUser) };
      const to = this.io.to(target);
      (game.tickMs && !onlyUser && room.status === 'playing' ? to.volatile : to).emit('game:state', update);
    };
    if (onlyUser) send(`user:${onlyUser}`, onlyUser);
    else if (game.sharedView) send(`room:${room.code}`, null);
    else for (const p of room.players) if (!p.left && p.connected) send(`user:${p.user.id}`, p.user.id);
  }

  private finish(room: Room) {
    this.stopEngine(room);
    const match = room.match!;
    const standings = getGame(room.gameId).standings(match.state);
    room.status = 'finished';
    room.results = standings.map((s) => ({ ...s, ratingBefore: 0, ratingAfter: 0, xpGained: 0 }));
    this.sendGame(room);
    room.resultPlayers = room.players;
    const everyone = room.players.filter((p) => !p.left).map((p) => p.user.id);
    room.players = room.players.filter((p) => !p.left);
    for (const p of room.players) if (!p.connected) this.armGrace(room, p.user.id);
    this.system(room, 'จบเกม');
    void this.record(room, match, standings, everyone);
  }

  private async record(room: Room, match: NonNullable<RoomData['match']>, standings: Standing[], players: string[]) {
    const tell = (id: string, news: RewardNews) => this.io.to(`user:${id}`).emit('rewards', news);
    if (room.bot) {
      const human = players.find((id) => id !== 'bot'), level = room.bot;
      try {
        if (human) {
          const won = standings.find((s) => s.playerId === human)!.placement === 1 && standings.filter((s) => s.placement === 1).length === 1;
          const news = await saveBotMatch(this.db, human, room.gameId, level, won);
          if (room.match === match) room.results = room.results!.map((r) => (r.playerId === human ? { ...r, coinsGained: news.coins } : r));
          tell(human, news);
        }
      } catch (err) { console.error('[match] บันทึกรางวัลไม่สำเร็จ', err); }
      return this.changed(room);
    }
    const job = {
      stayed: players,
      id: match.id, gameId: room.gameId, roomCode: room.code, options: room.options, startedAt: match.startedAt, standings,
    };
    for (let attempt = 0; ; attempt++) {
      try {
        const { results, news } = await saveMatch(this.db, job);
        // เจ้าของห้องอาจเริ่มเกมใหม่ไปแล้วระหว่างรอ
        if (room.match === match) {
          room.results = results;
          for (const p of room.players) {
            const gained = results.find((r) => r.playerId === p.user.id)?.xpGained ?? 0;
            p.user = { ...p.user, xp: p.user.xp + gained };
          }
        }
        players.forEach((id) => { this.io.to(`user:${id}`).emit('me:changed'); if (news.has(id)) tell(id, news.get(id)!); });
        break;
      } catch (err) {
        console.error('[match] บันทึกผลไม่สำเร็จ', match.id, err);
        if (attempt === 3) {
          if (room.match === match) room.resultsUnsaved = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      }
    }
    this.changed(room);
  }

  // ── ส่งสถานะและบันทึกลง Redis ─────────────────────────────────────

  private changed(room: Room) {
    if (!this.rooms.has(room.code)) return;
    this.io.to(`room:${room.code}`).emit('room:state', this.view(room));
    this.save(room);
    this.broadcastLobby();
  }

  private lobbyTimer?: NodeJS.Timeout;
  private broadcastLobby() {
    this.lobbyTimer ??= setTimeout(() => {
      this.lobbyTimer = undefined;
      this.io.to('lobby').emit('lobby:rooms', this.publicRooms());
    }, 100);
  }

  private save(room: Room) {
    room.saveTimer ??= setTimeout(() => {
      room.saveTimer = undefined;
      this.saveNow(room).catch((err) => console.error('[room] บันทึกห้องไม่สำเร็จ', room.code, err.message));
    }, 200);
  }

  private async saveNow(room: Room) {
    if (!this.rooms.has(room.code)) return;
    const data: RoomData = { ...this.view(room), match: room.match, bot: room.bot };
    await this.redis.set(`room:${room.code}`, JSON.stringify(data), 'EX', ROOM_TTL_SECONDS);
    await this.redis.sadd('rooms', room.code);
  }

  /** กู้ห้องหลังเซิร์ฟเวอร์รีสตาร์ต ผู้เล่นมีเวลาตามปกติในการเชื่อมต่อกลับ */
  async restore() {
    for (const code of await this.redis.smembers('rooms')) {
      const raw = await this.redis.get(`room:${code}`);
      if (!raw) {
        await this.redis.srem('rooms', code);
        continue;
      }
      const room: Room = { bot: null, ...(JSON.parse(raw) as Omit<RoomData, 'bot'>), graceTimers: new Map() };
      const game = getGame(room.gameId);
      this.rooms.set(code, room);
      if (room.status === 'playing' && !game.resumable) {
        room.status = 'lobby';
        room.match = null;
        room.players = room.players.filter((p) => !p.left);
        this.system(room, 'เซิร์ฟเวอร์รีสตาร์ต เริ่มการแข่งใหม่ได้เลย');
      }
      for (const p of room.players) {
        if (p.left || p.user.bot) continue;
        this.roomOf.set(p.user.id, code);
        p.connected = false;
        if (room.status === 'playing') game.setPresence(room.match!.state, p.user.id, 'away', context());
        this.armGrace(room, p.user.id);
      }
      if (room.status === 'playing') { this.runEngine(room); this.scheduleBot(room); }
    }
  }

  async shutdown() {
    this.closed = true;
    clearTimeout(this.lobbyTimer);
    for (const room of this.rooms.values()) {
      this.stopEngine(room);
      clearTimeout(room.saveTimer);
      room.graceTimers.forEach((t) => clearTimeout(t));
      await this.saveNow(room).catch(() => {});
    }
  }
}
