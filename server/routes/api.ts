import { Router, type Request, type Response } from 'express';
import type { Server } from 'socket.io';
import type { Db } from '../db.ts';
import { rateLimit, type Cache } from '../redis.ts';
import { UserError } from '../errors.ts';
import type { Push } from '../push.ts';
import { accountRoutes, checkPassword, newRecoveryCode, recoveryRoutes } from './account.ts';
import { buyItem, claimMission, dailyView, equipItem } from '../rewards.ts';
import { hashPassword, sameOrigin, verifyPassword, type Sessions } from '../auth.ts';
import { USER_COLUMNS, areFriends, blockedWith, findMe, findUser, isUuid, toPublicUser } from '../users.ts';
import { gameList, getGame } from '../games/registry.ts';
import { publicSoloRoutes, soloRoutes } from './solo.ts';
import type { RoomManager } from '../realtime/rooms.ts';
import {
  COLOR_COUNT, FACE_COUNT,
  type DirectMessage, type Friend, type LeaderboardRow, type MatchSummary, type PlayerStats,
} from '../../shared/types.ts';

interface Deps { db: Db; redis: Cache; sessions: Sessions; rooms: RoomManager; io: Server; push: Push; admins: string[] }

const PAGE = 20;
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const intBelow = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < max ? v as number : 0);

function cleanDisplayName(v: unknown) {
  const name = text(v).replace(/\s+/g, ' ');
  const length = [...name].length;
  if (length < 2 || length > 24) throw new UserError('ชื่อที่แสดงต้องยาว 2–24 ตัวอักษร');
  return name;
}

export function apiRoutes(deps: Deps) {
  const { db, redis, sessions, rooms, io, push } = deps;
  const api = Router();

  api.use((req, _res, next) => {
    if (req.method !== 'GET' && !sameOrigin(req.headers.origin, req.headers.host)) throw new UserError('คำขอไม่ถูกต้อง', 403);
    next();
  });

  // ── สมาชิก ────────────────────────────────────────────────────────

  api.post('/auth/register', async (req, res) => {
    const username = text(req.body?.username);
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) throw new UserError('ชื่อผู้ใช้ใช้ได้เฉพาะ A–Z, 0–9 และ _ ยาว 3–20 ตัว');
    const password = checkPassword(req.body?.password);
    const displayName = cleanDisplayName(req.body?.displayName || username);
    await rateLimit(redis, `register:${req.ip}`, 60, 3600);
    const { rows } = await db.query(
      `insert into lenkabphuean.users (username, display_name, password_hash, avatar_face, avatar_color)
       values ($1, $2, $3, $4, $5) on conflict (lower(username)) do nothing returning id`,
      [username, displayName, await hashPassword(password),
        intBelow(req.body?.avatar?.face, FACE_COUNT), intBelow(req.body?.avatar?.color, COLOR_COUNT)]);
    if (!rows[0]) throw new UserError('มีคนใช้ชื่อผู้ใช้นี้แล้ว ลองชื่ออื่น', 409);
    await sessions.start(res, rows[0].id);
    res.status(201).json({ ...await findMe(db, rows[0].id), recoveryCode: await newRecoveryCode(db, rows[0].id) });
  });

  api.post('/auth/login', async (req, res) => {
    const username = text(req.body?.username).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
    await rateLimit(redis, `login:${req.ip}:${username}`, 10, 300, 'ลองเข้าสู่ระบบหลายครั้งเกินไป รอ 5 นาทีแล้วลองใหม่');
    const { rows } = await db.query('select id, password_hash, suspended_at from lenkabphuean.users where lower(username) = $1', [username]);
    if (!(await verifyPassword(password, rows[0]?.password_hash))) throw new UserError('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', 401);
    if (rows[0].suspended_at) throw new UserError('บัญชีนี้ถูกระงับเพราะผิดกติกาของเว็บ', 403);
    await sessions.start(res, rows[0].id);
    res.json(await findMe(db, rows[0].id));
  });

  api.post('/auth/logout', async (req, res) => {
    const session = await sessions.end(req, res);
    if (session) io.in(`session:${session}`).disconnectSockets(true);
    res.json({});
  });

  recoveryRoutes(api, deps);
  publicSoloRoutes(api, db);

  api.get('/games', (_req, res) => { res.json(gameList); });

  api.use(sessions.require);
  const me = (res: Response): string => res.locals.userId;

  api.get('/me', async (_req, res) => {
    const user = await findMe(db, me(res));
    if (!user) throw new UserError('กรุณาเข้าสู่ระบบ', 401);
    res.json(user);
  });

  api.patch('/me', async (req, res) => {
    await db.query('update lenkabphuean.users set display_name = $2, avatar_face = $3, avatar_color = $4 where id = $1', [
      me(res), cleanDisplayName(req.body?.displayName),
      intBelow(req.body?.avatar?.face, FACE_COUNT), intBelow(req.body?.avatar?.color, COLOR_COUNT)]);
    const user = (await findMe(db, me(res)))!;
    rooms.updateUser((await findUser(db, me(res)))!);
    res.json(user);
  });

  api.get('/users/:username', async (req, res) => {
    const { rows } = await db.query(
      `select ${USER_COLUMNS}, u.created_at from lenkabphuean.users u where lower(u.username) = lower($1)`, [req.params.username]);
    if (!rows[0]) throw new UserError('ไม่พบผู้เล่นคนนี้', 404);
    const stats = await db.query('select game_id, rating, played, wins from lenkabphuean.player_stats where user_id = $1', [rows[0].id]);
    const solo = await db.query('select game_id, max(score)::int as best from lenkabphuean.solo_runs where user_id = $1 group by game_id', [rows[0].id]);
    const medals = await db.query('select achievement_id from lenkabphuean.user_achievements where user_id = $1 order by unlocked_at desc', [rows[0].id]);
    res.json({
      achievements: medals.rows.map((r) => r.achievement_id),
      solo: Object.fromEntries(solo.rows.map((r) => [r.game_id, r.best])),
      user: toPublicUser(rows[0]),
      joinedAt: rows[0].created_at,
      stats: stats.rows.map((r): PlayerStats => ({ gameId: r.game_id, rating: r.rating, played: r.played, wins: r.wins })),
    });
  });

  // ── ตารางคะแนนและประวัติ ──────────────────────────────────────────

  api.get('/leaderboard', async (req, res) => {
    const gameId = getGame(req.query.game).meta.id;
    const weekly = req.query.period === 'week';
    const key = `leaderboard:${gameId}:${weekly ? 'week' : 'all'}`;
    const cached = await redis.get(key);
    if (cached) return void res.type('json').send(cached);
    const { rows } = weekly
      ? await db.query(
        `select ${USER_COLUMNS}, sum(mp.rating_after - mp.rating_before)::int as value,
                count(*)::int as played, count(*) filter (where mp.placement = 1)::int as wins
         from lenkabphuean.match_players mp join lenkabphuean.matches m on m.id = mp.match_id join lenkabphuean.users u on u.id = mp.user_id
         where m.game_id = $1 and m.ended_at > now() - interval '7 days'
         group by u.id order by value desc, wins desc, u.username limit 50`, [gameId])
      : await db.query(
        `select ${USER_COLUMNS}, s.rating as value, s.played, s.wins
         from lenkabphuean.player_stats s join lenkabphuean.users u on u.id = s.user_id
         where s.game_id = $1 and s.played > 0
         order by s.rating desc, s.wins desc, u.username limit 50`, [gameId]);
    const board: LeaderboardRow[] = [];
    rows.forEach((r, i) => board.push({
      rank: i > 0 && rows[i - 1].value === r.value ? board[i - 1].rank : i + 1,
      user: toPublicUser(r), value: r.value, played: r.played, wins: r.wins,
    }));
    await redis.set(key, JSON.stringify(board), 'EX', 15);
    res.json(board);
  });

  api.get('/matches', async (req, res) => {
    const before = typeof req.query.before === 'string' && !Number.isNaN(Date.parse(req.query.before))
      ? new Date(req.query.before) : new Date(Date.now() + 60_000);
    const matches = await db.query(
      `select m.id, m.game_id, m.started_at, m.ended_at from lenkabphuean.matches m
       join lenkabphuean.match_players mp on mp.match_id = m.id and mp.user_id = $1
       where m.ended_at < $2 order by m.ended_at desc limit ${PAGE}`, [me(res), before]);
    const ids = matches.rows.map((m) => m.id);
    const players = ids.length ? await db.query(
      `select mp.*, ${USER_COLUMNS} from lenkabphuean.match_players mp join lenkabphuean.users u on u.id = mp.user_id
       where mp.match_id = any($1::uuid[]) order by mp.placement, u.username`, [ids]) : { rows: [] };
    res.json(matches.rows.map((m): MatchSummary => ({
      id: m.id, gameId: m.game_id, endedAt: m.ended_at.toISOString(),
      durationSec: Math.round((m.ended_at - m.started_at) / 1000),
      players: players.rows.filter((p) => p.match_id === m.id).map((p) => ({
        user: toPublicUser(p), playerId: p.user_id, placement: p.placement, score: p.score, detail: p.detail ?? undefined,
        ratingBefore: p.rating_before, ratingAfter: p.rating_after, xpGained: p.xp_gained,
      })),
    })));
  });

  soloRoutes(api, deps);
  accountRoutes(api, deps);

  // ── ภารกิจ ร้านค้า และแจ้งเตือน ───────────────────────────────────

  api.get('/today', async (_req, res) => { res.json(await dailyView(db, me(res))); });
  api.post('/missions/:id/claim', async (req, res) => {
    const news = await claimMission(db, me(res), req.params.id);
    res.json({ news, today: await dailyView(db, me(res)), me: await findMe(db, me(res)) });
  });
  api.get('/items', async (_req, res) => {
    res.json((await db.query('select item_id from lenkabphuean.user_items where user_id = $1', [me(res)])).rows.map((r) => r.item_id));
  });
  const wear = async (res: Response) => {
    rooms.updateUser((await findUser(db, me(res)))!);
    res.json(await findMe(db, me(res)));
  };
  api.post('/items/buy', async (req, res) => { await buyItem(db, me(res), req.body?.item); await wear(res); });
  api.post('/items/equip', async (req, res) => { await equipItem(db, me(res), req.body?.slot, req.body?.item ?? null); await wear(res); });

  api.get('/push/key', async (_req, res) => { res.json({ key: await push.publicKey() }); });
  api.post('/push', async (req, res) => {
    await rateLimit(redis, `push:${me(res)}`, 20, 3600);
    await push.subscribe(me(res), req.body);
    res.status(201).json({});
  });
  api.delete('/push', async (req, res) => { await push.unsubscribe(me(res), req.body?.endpoint); res.json({}); });

  // ── เพื่อน ────────────────────────────────────────────────────────

  const pair = (a: string, b: string) => (a < b ? [a, b] : [b, a]);
  const notify = (...ids: string[]) => ids.forEach((id) => io.to(`user:${id}`).emit('friends:changed'));
  const otherId = (req: Request) => {
    if (!isUuid(req.params.id)) throw new UserError('ไม่พบผู้เล่นคนนี้', 404);
    return req.params.id;
  };

  api.get('/friends', async (_req, res) => {
    const { rows } = await db.query(
      `select ${USER_COLUMNS}, f.accepted_at, f.requested_by,
              exists (select 1 from lenkabphuean.push_subscriptions p where p.user_id = u.id) as reachable,
              (select count(*)::int from lenkabphuean.direct_messages d
               where d.sender_id = u.id and d.recipient_id = $1::uuid and d.read_at is null) as unread
       from lenkabphuean.friendships f
       join lenkabphuean.users u on u.id = case when f.user_a = $1::uuid then f.user_b else f.user_a end
       where f.user_a = $1::uuid or f.user_b = $1::uuid
       order by lower(u.display_name)`, [me(res)]);
    const online = rows.length ? await redis.mget(...rows.map((r) => `online:${r.id}`)) : [];
    res.json(rows.map((r, i): Friend => {
      const accepted = r.accepted_at !== null;
      return {
        user: toPublicUser(r),
        status: accepted ? 'accepted' : r.requested_by === me(res) ? 'outgoing' : 'incoming',
        // ผู้ที่ยังไม่ตอบรับจะไม่เห็นสถานะออนไลน์และห้องของกันและกัน
        online: accepted && online[i] !== null,
        reachable: accepted && r.reachable,
        room: accepted ? rooms.whereIs(r.id) : null,
        unread: r.unread,
      };
    }));
  });

  api.post('/friends', async (req, res) => {
    await rateLimit(redis, `friend:${me(res)}`, 30, 3600);
    const { rows } = await db.query('select id from lenkabphuean.users where lower(username) = lower($1)', [text(req.body?.username)]);
    const target: string | undefined = rows[0]?.id;
    if (!target || (await blockedWith(db, me(res))).has(target)) throw new UserError('ไม่พบชื่อผู้ใช้นี้', 404);
    if (target === me(res)) throw new UserError('เพิ่มตัวเองเป็นเพื่อนไม่ได้');
    const [a, b] = pair(me(res), target);
    // ถ้าอีกฝ่ายขอมาก่อนแล้ว ถือว่าตอบรับ
    const result = await db.query(
      `insert into lenkabphuean.friendships (user_a, user_b, requested_by) values ($1, $2, $3)
       on conflict (user_a, user_b) do update set accepted_at = now()
         where friendships.accepted_at is null and friendships.requested_by <> $3
       returning accepted_at`, [a, b, me(res)]);
    if (!result.rows[0]) throw new UserError('ส่งคำขอไปแล้ว หรือเป็นเพื่อนกันอยู่แล้ว', 409);
    notify(me(res), target);
    if (!(await redis.get(`online:${target}`))) {
      const from = (await findUser(db, me(res)))!.displayName;
      void push.notify(target, result.rows[0].accepted_at ? { title: `${from} เป็นเพื่อนกับคุณแล้ว`, body: 'ชวนเล่นสักเกมไหม', url: '/friends', tag: 'friend' } : { title: `${from} ขอเป็นเพื่อน`, body: 'แตะเพื่อตอบรับ', url: '/friends', tag: 'friend' });
    }
    res.status(201).json({ accepted: result.rows[0].accepted_at !== null });
  });

  api.post('/friends/:id/accept', async (req, res) => {
    const other = otherId(req);
    const result = await db.query(
      `update lenkabphuean.friendships set accepted_at = now()
       where user_a = $1 and user_b = $2 and accepted_at is null and requested_by <> $3`, [...pair(me(res), other), me(res)]);
    if (!result.rowCount) throw new UserError('ไม่พบคำขอเป็นเพื่อนนี้', 404);
    notify(me(res), other);
    res.json({});
  });

  api.delete('/friends/:id', async (req, res) => {
    const other = otherId(req);
    await db.query('delete from lenkabphuean.friendships where user_a = $1 and user_b = $2', pair(me(res), other));
    notify(me(res), other);
    res.json({});
  });

  api.get('/dm/:id', async (req, res) => {
    const other = otherId(req);
    if (!(await areFriends(db, me(res), other))) throw new UserError('ดูข้อความได้เฉพาะของเพื่อน', 403);
    const read = await db.query(
      'update lenkabphuean.direct_messages set read_at = now() where sender_id = $1 and recipient_id = $2 and read_at is null', [other, me(res)]);
    if (read.rowCount) notify(me(res));
    const { rows } = await db.query(
      `select id, sender_id, recipient_id, body, created_at from lenkabphuean.direct_messages
       where least(sender_id, recipient_id) = $1::uuid and greatest(sender_id, recipient_id) = $2::uuid
       order by created_at desc limit 100`, pair(me(res), other));
    res.json(rows.reverse().map((r): DirectMessage => ({
      id: r.id, senderId: r.sender_id, recipientId: r.recipient_id, body: r.body, createdAt: r.created_at.toISOString(),
    })));
  });

  return api;
}
