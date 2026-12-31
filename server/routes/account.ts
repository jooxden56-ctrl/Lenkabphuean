import { createHash, randomInt } from 'node:crypto';
import type { Request, Response, Router } from 'express';
import type { Server } from 'socket.io';
import type { Db } from '../db.ts';
import { rateLimit, type Cache } from '../redis.ts';
import { UserError } from '../errors.ts';
import { hashPassword, verifyPassword, type Sessions } from '../auth.ts';
import { USER_COLUMNS, findMe, isUuid, toPublicUser } from '../users.ts';
import type { RoomManager } from '../realtime/rooms.ts';
import { REPORT_REASONS, type AdminReport } from '../../shared/types.ts';

type Api = ReturnType<typeof Router>;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const normal = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const digest = (code: string) => createHash('sha256').update(normal(code)).digest('hex');
/** รหัสสุ่ม 16 ตัว ยาวพอที่เดาไม่ได้ จึงเก็บเป็น sha256 ได้โดยไม่ต้องหน่วงเวลา */
export async function newRecoveryCode(db: Db, userId: string) {
  const code = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('')).join('-');
  await db.query('update lenkabphuean.users set recovery_hash = $2 where id = $1', [userId, digest(code)]);
  return code;
}
export function checkPassword(v: unknown): string {
  if (typeof v !== 'string' || v.length < 8 || v.length > 200) throw new UserError('รหัสผ่านต้องยาวอย่างน้อย 8 ตัว');
  return v;
}

interface Deps { db: Db; redis: Cache; sessions: Sessions; rooms: RoomManager; io: Server; admins: string[] }

/** เส้นทางที่ใช้ได้ก่อนเข้าสู่ระบบ */
export function recoveryRoutes(api: Api, { db, redis, sessions, io }: Deps) {
  api.post('/auth/recover', async (req, res) => {
    const username = String(req.body?.username ?? '').trim().toLowerCase(), password = checkPassword(req.body?.password);
    await rateLimit(redis, `recover:${req.ip}`, 10, 900, 'ลองหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่');
    await rateLimit(redis, `recover:${username.slice(0, 40)}`, 10, 900, 'ลองหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่');
    const hash = await hashPassword(password);
    // รหัสกู้ใช้ได้ครั้งเดียว ใครใช้สำเร็จก่อนคนนั้นได้
    const { rows } = await db.query(
      `update lenkabphuean.users set password_hash = $3, recovery_hash = null
       where lower(username) = $1 and recovery_hash = $2 and suspended_at is null returning id`, [username, digest(req.body?.code), hash]);
    if (!rows[0]) throw new UserError('ชื่อผู้ใช้หรือรหัสกู้ไม่ถูกต้อง', 401);
    await sessions.endAll(rows[0].id);
    io.in(`user:${rows[0].id}`).disconnectSockets(true);
    await sessions.start(res, rows[0].id);
    res.json({ ...await findMe(db, rows[0].id), recoveryCode: await newRecoveryCode(db, rows[0].id) });
  });
}

export function accountRoutes(api: Api, { db, redis, sessions, rooms, io, admins }: Deps) {
  const me = (res: Response): string => res.locals.userId;
  const confirm = async (res: Response, password: unknown) => {
    await rateLimit(redis, `confirm:${me(res)}`, 10, 300, 'ลองหลายครั้งเกินไป รอ 5 นาทีแล้วลองใหม่');
    const { rows } = await db.query('select password_hash from lenkabphuean.users where id = $1', [me(res)]);
    if (!(await verifyPassword(String(password ?? '').slice(0, 200), rows[0]?.password_hash))) throw new UserError('รหัสผ่านปัจจุบันไม่ถูกต้อง', 403);
  };

  api.post('/me/recovery', async (req, res) => {
    await confirm(res, req.body?.password);
    res.json({ recoveryCode: await newRecoveryCode(db, me(res)) });
  });
  api.post('/me/password', async (req, res) => {
    const next = checkPassword(req.body?.next);
    await confirm(res, req.body?.password);
    await db.query('update lenkabphuean.users set password_hash = $2 where id = $1', [me(res), await hashPassword(next)]);
    // ออกจากระบบทุกเครื่อง แล้วเข้าให้เครื่องนี้ใหม่
    await sessions.endAll(me(res));
    await sessions.start(res, me(res));
    res.json({});
  });

  // ── บล็อก ─────────────────────────────────────────────────────────
  const target = (req: Request, res: Response) => {
    if (!isUuid(req.params.id) || req.params.id === me(res)) throw new UserError('ไม่พบผู้เล่นคนนี้', 404);
    return req.params.id;
  };
  api.get('/blocks', async (_req, res) => {
    const { rows } = await db.query(`select ${USER_COLUMNS} from lenkabphuean.blocks b join lenkabphuean.users u on u.id = b.blocked_id where b.blocker_id = $1 order by b.created_at desc`, [me(res)]);
    res.json(rows.map(toPublicUser));
  });
  api.post('/blocks/:id', async (req, res) => {
    const other = target(req, res);
    const done = await db.query('insert into lenkabphuean.blocks (blocker_id, blocked_id) select $1, id from lenkabphuean.users where id = $2 on conflict do nothing', [me(res), other]);
    if (!done.rowCount && !(await db.query('select 1 from lenkabphuean.users where id = $1', [other])).rows.length) throw new UserError('ไม่พบผู้เล่นคนนี้', 404);
    const [a, b] = me(res) < other ? [me(res), other] : [other, me(res)];
    await db.query('delete from lenkabphuean.friendships where user_a = $1 and user_b = $2', [a, b]);
    for (const id of [a, b]) io.to(`user:${id}`).emit('friends:changed');
    res.json({});
  });
  api.delete('/blocks/:id', async (req, res) => {
    await db.query('delete from lenkabphuean.blocks where blocker_id = $1 and blocked_id = $2', [me(res), target(req, res)]);
    res.json({});
  });

  // ── รายงาน ────────────────────────────────────────────────────────
  api.post('/reports/:id', async (req, res) => {
    const other = target(req, res), reason = req.body?.reason, note = String(req.body?.note ?? '').trim().slice(0, 500);
    if (!REPORT_REASONS.some((r) => r.value === reason)) throw new UserError('เลือกเหตุผลก่อนส่ง');
    await rateLimit(redis, `report:${me(res)}`, 10, 3600, 'รายงานถี่เกินไป รอสักครู่แล้วลองใหม่');
    await rateLimit(redis, `report:${me(res)}:${other}`, 2, 3600, 'คุณรายงานผู้เล่นคนนี้ไปแล้ว');
    const done = await db.query(
      'insert into lenkabphuean.reports (reporter_id, target_id, reason, note, evidence) select $1, id, $3, $4, $5 from lenkabphuean.users where id = $2',
      [me(res), other, reason, note, JSON.stringify(rooms.linesOf(me(res), other))]);
    if (!done.rowCount) throw new UserError('ไม่พบผู้เล่นคนนี้', 404);
    res.status(201).json({});
  });

  // ── ผู้ดูแล ───────────────────────────────────────────────────────
  const requireAdmin = async (res: Response) => {
    const { rows } = await db.query('select lower(username) as name from lenkabphuean.users where id = $1', [me(res)]);
    if (!admins.includes(rows[0]?.name)) throw new UserError('ไม่พบสิ่งที่เรียก', 404);
  };
  api.get('/admin/reports', async (_req, res) => {
    await requireAdmin(res);
    const { rows } = await db.query(
      `select r.id, r.reason, r.note, r.evidence, r.created_at, f.display_name as reporter, ${USER_COLUMNS}, u.suspended_at,
              (select count(*)::int from lenkabphuean.reports x where x.target_id = u.id) as total
       from lenkabphuean.reports r join lenkabphuean.users u on u.id = r.target_id join lenkabphuean.users f on f.id = r.reporter_id
       where r.resolved_at is null order by r.created_at limit 100`.replace('u.id,', 'u.id as user_id,'));
    res.json(rows.map((r): AdminReport => ({
      id: String(r.id), reason: r.reason, note: r.note, evidence: r.evidence, at: r.created_at.toISOString(), reporter: r.reporter,
      target: toPublicUser({ ...r, id: r.user_id }), suspended: r.suspended_at !== null, total: r.total,
    })));
  });
  api.post('/admin/reports/:id/resolve', async (req, res) => {
    await requireAdmin(res);
    await db.query('update lenkabphuean.reports set resolved_at = now() where id = $1::bigint', [/^\d{1,18}$/.test(req.params.id) ? req.params.id : '0']);
    res.json({});
  });
  api.post('/admin/users/:id/suspend', async (req, res) => {
    await requireAdmin(res);
    const other = target(req, res), on = req.body?.on === true;
    await db.query(`update lenkabphuean.users set suspended_at = ${on ? 'now()' : 'null'} where id = $1`, [other]);
    if (on) {
      await sessions.endAll(other);
      io.in(`user:${other}`).disconnectSockets(true);
    }
    res.json({});
  });
}
