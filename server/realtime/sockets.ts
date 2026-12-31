import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import type { Db } from '../db.ts';
import { rateLimit, type Cache } from '../redis.ts';
import { UserError } from '../errors.ts';
import { readToken, sessionKey, type Sessions } from '../auth.ts';
import { areFriends, blockedWith, findUser, friendIds, isUuid } from '../users.ts';
import type { Ack, DirectMessage, Invite, PublicUser } from '../../shared/types.ts';
import type { RoomManager } from './rooms.ts';
import type { Push } from '../push.ts';
import { getGame } from '../games/registry.ts';

const PRESENCE_SECONDS = 70;

export function attachSockets(io: Server, deps: { db: Db; redis: Cache; sessions: Sessions; rooms: RoomManager; push: Push }) {
  const { db, redis, sessions, rooms, push } = deps;
  const socketCount = new Map<string, number>();

  const tellFriends = async (userId: string) => {
    for (const id of await friendIds(db, userId)) io.to(`user:${id}`).emit('friends:changed');
  };
  const quietly = (p: Promise<unknown>) => p.catch((err) => console.error('[socket]', err.message));
  rooms.onUserRoomChange = (id) => void quietly(tellFriends(id));

  io.use(async (socket: Socket, next: (err?: Error) => void) => {
    try {
      const cookie = socket.handshake.headers.cookie;
      const userId = await sessions.userIdFor(cookie);
      if (!userId) return next(new Error('unauthorized'));
      socket.data.userId = userId;
      socket.data.session = sessionKey(readToken(cookie)!);
      next();
    } catch {
      next(new Error('unavailable'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId: string = socket.data.userId;
    const me = async (): Promise<PublicUser> => {
      const user = await findUser(db, userId);
      if (!user) throw new UserError('ไม่พบบัญชีนี้', 401);
      return user;
    };

    /** ทุกคำสั่งตอบกลับด้วย ack รูปแบบเดียวกัน */
    const handle = <T>(event: string, run: (payload: any) => T | Promise<T>) => {
      socket.on(event, async (...args: unknown[]) => {
        const ack = args.at(-1);
        const reply = (r: Ack<T>) => { if (typeof ack === 'function') ack(r); };
        try {
          const payload = args[0];
          reply({ ok: true, data: await run(payload && typeof payload === 'object' ? payload : {}) });
        } catch (err) {
          if (!(err instanceof UserError)) console.error('[socket]', event, err);
          reply({ ok: false, error: err instanceof UserError ? err.message : 'ระบบขัดข้อง ลองใหม่อีกครั้ง' });
        }
      });
    };

    socket.join([`user:${userId}`, `session:${socket.data.session}`]);
    const count = (socketCount.get(userId) ?? 0) + 1;
    socketCount.set(userId, count);
    const beat = () => redis.set(`online:${userId}`, '1', 'EX', PRESENCE_SECONDS);
    const heartbeat = setInterval(() => void quietly(beat()), 30_000);
    void quietly(beat().then(() => (count === 1 ? tellFriends(userId) : undefined)));

    handle('hello', () => {
      rooms.connected(userId);
      return { inRoom: rooms.whereIs(userId) !== null };
    });

    handle('lobby:watch', () => { socket.join('lobby'); return rooms.publicRooms(); });
    handle('lobby:unwatch', () => { socket.leave('lobby'); });

    handle('room:create', async (p) => rooms.create(await me(), p));
    handle('room:join', async (p) => {
      await rateLimit(redis, `join:${userId}`, 20, 60);
      return rooms.join(await me(), p.code, await blockedWith(db, userId));
    });
    handle('room:quick', async (p) => rooms.quickPlay(await me(), p.gameId, await blockedWith(db, userId)));
    handle('room:bot', async (p) => {
      await rateLimit(redis, `bot:${userId}`, 20, 60);
      return rooms.createWithBot(await me(), p);
    });
    handle('room:leave', () => rooms.leave(userId));
    handle('room:ready', (p) => rooms.setReady(userId, p.ready));
    handle('room:configure', (p) => rooms.configure(userId, p));
    handle('room:kick', (p) => rooms.kick(userId, p.userId));
    handle('room:start', () => rooms.start(userId));
    handle('room:chat', async (p) => {
      await rateLimit(redis, `chat:${userId}`, 8, 10, 'ส่งข้อความเร็วเกินไป รอสักครู่');
      rooms.chat(await me(), p.text);
    });
    handle('room:invite', async (p) => {
      const room = rooms.whereIs(userId);
      if (!room) throw new UserError('คุณไม่ได้อยู่ในห้อง');
      if (!isUuid(p.userId) || !(await areFriends(db, userId, p.userId))) throw new UserError('ชวนได้เฉพาะเพื่อน');
      await rateLimit(redis, `invite:${userId}:${p.userId}`, 3, 60, 'เพิ่งชวนไป รอสักครู่ก่อนชวนอีกครั้ง');
      const invite: Invite = { code: room.code, gameId: room.gameId, from: await me() };
      io.to(`user:${p.userId}`).emit('invite', invite);
      if (!socketCount.has(p.userId)) void push.notify(p.userId, { title: `${invite.from.displayName} ชวนเล่น ${getGame(room.gameId).meta.name}`, body: `แตะเพื่อเข้าห้อง ${room.code}`, url: `/room/${room.code}`, tag: 'invite' });
    });

    handle('game:action', (p) => rooms.action(userId, p.action));
    // ช่องทางความถี่สูงของเกมเรียลไทม์ ไม่มี ack และทิ้งข้อมูลที่ใช้ไม่ได้
    socket.on('game:input', (input: unknown) => {
      try {
        rooms.action(userId, input);
      } catch (err) {
        if (!(err instanceof UserError)) console.error('[socket] game:input', err);
      }
    });

    handle('dm:send', async (p): Promise<DirectMessage> => {
      const body = String(p.text ?? '').trim().slice(0, 1000);
      if (!body) throw new UserError('พิมพ์ข้อความก่อนส่ง');
      if (!isUuid(p.userId) || !(await areFriends(db, userId, p.userId))) throw new UserError('ส่งข้อความได้เฉพาะเพื่อน');
      await rateLimit(redis, `chat:${userId}`, 8, 10, 'ส่งข้อความเร็วเกินไป รอสักครู่');
      const id = randomUUID();
      const { rows } = await db.query(
        'insert into lenkabphuean.direct_messages (id, sender_id, recipient_id, body) values ($1, $2, $3, $4) returning created_at',
        [id, userId, p.userId, body]);
      const message = { id, senderId: userId, recipientId: p.userId, body, createdAt: rows[0].created_at.toISOString() };
      io.to(`user:${p.userId}`).to(`user:${userId}`).emit('dm', message);
      if (!socketCount.has(p.userId)) void me().then((u) => push.notify(p.userId, { title: u.displayName, body: body.slice(0, 120), url: `/friends/${userId}`, tag: `dm-${userId}` }));
      return message;
    });

    socket.on('disconnect', () => {
      clearInterval(heartbeat);
      // สถานะออนไลน์ใน Redis หมดอายุเอง
      if (rooms.closed) return;
      const left = socketCount.get(userId)! - 1;
      if (left > 0) {
        socketCount.set(userId, left);
        return;
      }
      socketCount.delete(userId);
      rooms.disconnected(userId);
      void quietly(redis.del(`online:${userId}`).then(() => tellFriends(userId)));
    });
  });
}
