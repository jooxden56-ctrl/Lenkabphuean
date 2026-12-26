import { randomBytes, randomInt } from 'node:crypto';
import { setImmediate as breathe } from 'node:timers/promises';
import type { Response, Router } from 'express';
import type { Db } from '../db.ts';
import { rateLimit, type Cache } from '../redis.ts';
import { UserError } from '../errors.ts';
import { USER_COLUMNS, toPublicUser } from '../users.ts';
import { HZ, MAX_INPUTS, MAX_TICKS, replay } from '../../shared/solo/core.ts';
import { SOLO_GAMES, type SoloResult, type SoloRow, type SoloScope, type SoloStart } from '../../shared/solo/index.ts';

const KEEP_SECONDS = 4 * 3600;
const gameId = (v: unknown) => {
  if (typeof v !== 'string' || !Object.hasOwn(SOLO_GAMES, v)) throw new UserError('ไม่รู้จักเกมนี้', 404);
  return v;
};

/** คะแนนดีที่สุดของแต่ละคน */
async function board(db: Db, game: string, scope: SoloScope, me: string, limit = 50): Promise<SoloRow[]> {
  const { rows } = await db.query(
    `select * from (
       select distinct on (r.user_id) ${USER_COLUMNS}, r.score, r.detail, r.ended_at
       from lenkabphuean.solo_runs r join lenkabphuean.users u on u.id = r.user_id
       where r.game_id = $1
         and ($2::text <> 'week' or r.ended_at > now() - interval '7 days')
         and ($2::text <> 'friends' or r.user_id = $3::uuid or exists (
           select 1 from lenkabphuean.friendships f where f.accepted_at is not null
             and ((f.user_a = $3::uuid and f.user_b = r.user_id) or (f.user_b = $3::uuid and f.user_a = r.user_id))))
       order by r.user_id, r.score desc, r.ended_at
     ) best order by score desc, ended_at limit $4::int`, [game, scope, me, limit]);
  const out: SoloRow[] = [];
  rows.forEach((r, i) => out.push({
    rank: i > 0 && rows[i - 1].score === r.score ? out[i - 1].rank : i + 1,
    user: toPublicUser(r), score: r.score, detail: r.detail, at: r.ended_at.toISOString(),
  }));
  return out;
}
const bestOf = async (db: Db, game: string, me: string): Promise<number> =>
  (await db.query('select coalesce(max(score), 0)::int as best from lenkabphuean.solo_runs where user_id = $1 and game_id = $2', [me, game])).rows[0].best;

export function soloRoutes(api: ReturnType<typeof Router>, db: Db, redis: Cache) {
  const me = (res: Response): string => res.locals.userId;

  api.get('/solo/:game/board', async (req, res) => {
    const scope = (['all', 'week', 'friends'] as const).find((s) => s === req.query.scope) ?? 'all';
    res.json(await board(db, gameId(req.params.game), scope, me(res)));
  });

  api.post('/solo/:game/start', async (req, res) => {
    const game = gameId(req.params.game);
    await rateLimit(redis, `solo:${me(res)}`, 120, 600, 'เริ่มเกมถี่เกินไป พักสักครู่แล้วลองใหม่');
    const token = randomBytes(18).toString('base64url'), seed = randomInt(1, 2 ** 31);
    await redis.set(`solo:${token}`, JSON.stringify({ user: me(res), game, seed, at: Date.now() }), 'EX', KEEP_SECONDS);
    const [best, friends, top] = await Promise.all([bestOf(db, game, me(res)), board(db, game, 'friends', me(res), 20), board(db, game, 'all', me(res), 20)]);
    const seen = new Set([me(res)]), rivals: SoloStart['rivals'] = [];
    for (const r of [...friends, ...top]) if (!seen.has(r.user.id)) { seen.add(r.user.id); rivals.push({ name: r.user.displayName, score: r.score }); }
    res.json({ token, seed, best, rivals: rivals.sort((a, b) => a.score - b.score) } satisfies SoloStart);
  });

  api.post('/solo/:game/finish', async (req, res) => {
    const game = gameId(req.params.game), { token, ticks, inputs } = req.body ?? {};
    const okInputs = Array.isArray(inputs) && inputs.length <= MAX_INPUTS && inputs.length % 2 === 0 && inputs.every((n) => Number.isInteger(n) && n >= 0 && n <= MAX_TICKS);
    if (typeof token !== 'string' || !Number.isInteger(ticks) || ticks < 1 || ticks > MAX_TICKS || !okInputs) throw new UserError('ผลเกมไม่ถูกต้อง');
    const saved = await redis.get(`solo:${token}`);
    const run = saved && JSON.parse(saved) as { user: string; game: string; seed: number; at: number };
    if (!run || run.user !== me(res) || run.game !== game) throw new UserError('รอบนี้หมดอายุหรือบันทึกไปแล้ว', 409);
    // เกมเดินได้ไม่เร็วกว่าเวลาจริง
    if (ticks / HZ > (Date.now() - run.at) / 1000 * 1.03 + 3) throw new UserError('ผลเกมไม่ถูกต้อง');
    // ใช้ได้ครั้งเดียว ใครลบสำเร็จก่อนคนนั้นได้บันทึก
    if (await redis.del(`solo:${token}`) !== 1) throw new UserError('รอบนี้บันทึกไปแล้ว', 409);
    const end = await replay(SOLO_GAMES[game], run.seed, ticks, inputs, breathe);
    if (!end.over) throw new UserError('ผลเกมไม่ถูกต้อง');
    const before = await bestOf(db, game, me(res)), detail = SOLO_GAMES[game].detail(end);
    if (end.score > 0) await db.query('insert into lenkabphuean.solo_runs (user_id, game_id, score, detail) values ($1, $2, $3, $4)', [me(res), game, end.score, detail]);
    const best = Math.max(before, end.score);
    const { rows } = await db.query(
      `select count(*)::int as ahead from (select user_id from lenkabphuean.solo_runs where game_id = $1 group by user_id having max(score) > $2::int) t`, [game, best]);
    res.json({ score: end.score, detail, best, isBest: end.score > before, rank: rows[0].ahead + 1 } satisfies SoloResult);
  });
}
