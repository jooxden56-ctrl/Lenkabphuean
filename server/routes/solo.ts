import { createHash, randomBytes, randomInt } from 'node:crypto';
import { setImmediate as breathe } from 'node:timers/promises';
import type { Request, Response, Router } from 'express';
import type { Server } from 'socket.io';
import { transaction, type Db } from '../db.ts';
import { rateLimit, type Cache } from '../redis.ts';
import { UserError } from '../errors.ts';
import type { Push } from '../push.ts';
import { DAILY_TRIES, capped, featuredGame, thaiDay, track, type Track } from '../rewards.ts';
import { USER_COLUMNS, findUser, toPublicUser } from '../users.ts';
import { HZ, MAX_INPUTS, MAX_TICKS, replay } from '../../shared/solo/core.ts';
import { SOLO, SOLO_GAMES, type Challenge, type SoloResult, type SoloRow, type SoloScope, type SoloStart } from '../../shared/solo/index.ts';
import type { RunnerState } from '../../shared/solo/runner.ts';
import type { TowerState } from '../../shared/solo/tower.ts';
import type { FruitState } from '../../shared/solo/fruit.ts';

const KEEP_SECONDS = 4 * 3600;
const SOLO_COINS_PER_DAY = 80;
type Api = ReturnType<typeof Router>;
const gameId = (v: unknown) => {
  if (typeof v !== 'string' || !Object.hasOwn(SOLO_GAMES, v)) throw new UserError('ไม่รู้จักเกมนี้', 404);
  return v;
};

/** ตัวเลขที่ใช้นับภารกิจ และเหรียญที่ได้จากรอบนั้น */
const TALLY: Record<string, (s: any) => { items: Track[]; coins: number }> = {
  runner: (s: RunnerState) => ({ coins: 1 + s.z / 120, items: [{ metric: 'runner.meters', value: Math.floor(s.z), how: 'max' }, { metric: 'runner.coins', value: s.coins }] }),
  tower: (s: TowerState) => ({ coins: 1 + s.floors.length / 4, items: [{ metric: 'tower.floors', value: s.floors.length - 1, how: 'max' }, { metric: 'tower.combo', value: s.best, how: 'max' }] }),
  fruit: (s: FruitState) => ({ coins: 1 + s.score / 250, items: [{ metric: 'fruit.score', value: s.score, how: 'max' }, { metric: 'fruit.biggest', value: s.biggest, how: 'max' }] }),
};

interface Filter { scope?: SoloScope; daily?: string; challenge?: string }
/** คะแนนดีที่สุดของแต่ละคน */
async function board(db: Db, game: string, f: Filter, me: string | null, limit = 50): Promise<SoloRow[]> {
  const { rows } = await db.query(
    `select * from (
       select distinct on (r.user_id) ${USER_COLUMNS}, r.score, r.detail, r.ended_at
       from lenkabphuean.solo_runs r join lenkabphuean.users u on u.id = r.user_id
       where r.game_id = $1 and u.suspended_at is null
         and ($2::text <> 'week' or r.ended_at > now() - interval '7 days')
         and ($2::text <> 'friends' or r.user_id = $3::uuid or exists (
           select 1 from lenkabphuean.friendships f where f.accepted_at is not null
             and ((f.user_a = $3::uuid and f.user_b = r.user_id) or (f.user_b = $3::uuid and f.user_a = r.user_id))))
         and ($5::date is null or r.daily = $5::date)
         and ($6::text is null or r.challenge_code = $6::text)
       order by r.user_id, r.score desc, r.ended_at
     ) best order by score desc, ended_at limit $4::int`, [game, f.scope ?? 'all', me, limit, f.daily ?? null, f.challenge ?? null]);
  const out: SoloRow[] = [];
  rows.forEach((r, i) => out.push({
    rank: i > 0 && rows[i - 1].score === r.score ? out[i - 1].rank : i + 1,
    user: toPublicUser(r), score: r.score, detail: r.detail, at: r.ended_at.toISOString(),
  }));
  return out;
}
const bestOf = async (db: Db, game: string, me: string, f: Filter = {}): Promise<number> =>
  (await db.query(
    `select coalesce(max(score), 0)::int as best from lenkabphuean.solo_runs
     where user_id = $1 and game_id = $2 and ($3::date is null or daily = $3::date) and ($4::text is null or challenge_code = $4::text)`, [me, game, f.daily ?? null, f.challenge ?? null])).rows[0].best;

async function findChallenge(db: Db, code: unknown) {
  const clean = String(code ?? '').toUpperCase();
  const { rows: [c] } = /^[A-Z0-9]{8}$/.test(clean)
    ? await db.query(`select c.code, c.game_id, c.seed, c.score, c.detail, c.created_at, ${USER_COLUMNS} from lenkabphuean.challenges c join lenkabphuean.users u on u.id = c.user_id where c.code = $1`, [clean]) : { rows: [] };
  if (!c) throw new UserError('ไม่พบคำท้านี้ ลิงก์อาจไม่ครบ', 404);
  return c;
}

/** ดูคำท้าได้ก่อนเข้าสู่ระบบ คนที่ได้ลิงก์จะรู้ว่าใครท้าอะไร */
export function publicSoloRoutes(api: Api, db: Db) {
  api.get('/challenges/:code', async (req, res) => {
    const c = await findChallenge(db, req.params.code);
    const top = await board(db, c.game_id, { challenge: c.code }, null, 10);
    res.json({ code: c.code, gameId: c.game_id, score: c.score, detail: c.detail, at: c.created_at.toISOString(), user: toPublicUser(c), top } satisfies Challenge);
  });
}

export function soloRoutes(api: Api, { db, redis, io, push }: { db: Db; redis: Cache; io: Server; push: Push }) {
  const me = (res: Response): string => res.locals.userId;

  /** ด่านประจำวันใช้เลขเดียวกันทั้งเว็บ และเดาล่วงหน้าไม่ได้ */
  let secret: string | null = null;
  const dailySeed = async (day: string, game: string) => {
    if (!secret) {
      await db.query("insert into lenkabphuean.server_config (key, value) values ('daily', $1) on conflict do nothing", [JSON.stringify(randomBytes(24).toString('hex'))]);
      secret = (await db.query("select value from lenkabphuean.server_config where key = 'daily'")).rows[0].value as string;
    }
    return (createHash('sha256').update(`${secret}:${day}:${game}`).digest().readUInt32BE(0) & 0x7fffffff) || 1;
  };

  api.get('/solo/:game/board', async (req, res) => {
    const scope = (['all', 'week', 'friends', 'daily'] as const).find((s) => s === req.query.scope) ?? 'all';
    res.json(await board(db, gameId(req.params.game), scope === 'daily' ? { daily: thaiDay() } : { scope }, me(res)));
  });

  api.post('/solo/:game/start', async (req: Request, res) => {
    const game = gameId(req.params.game), day = thaiDay();
    await rateLimit(redis, `solo:${me(res)}`, 120, 600, 'เริ่มเกมถี่เกินไป พักสักครู่แล้วลองใหม่');
    let seed = randomInt(1, 2 ** 31), filter: Filter = {}, tries: number | undefined;
    if (req.body?.daily === true) {
      if (featuredGame(day) !== game) throw new UserError('ด่านประจำวันเปลี่ยนเกมแล้ว โหลดหน้าใหม่อีกครั้ง', 409);
      const used = await db.query(
        `insert into lenkabphuean.progress as p (user_id, day, metric, value) values ($1, $2, 'daily.tries', 1)
         on conflict (user_id, day, metric) do update set value = p.value + 1 where p.value < $3 returning value`, [me(res), day, DAILY_TRIES]);
      if (!used.rows[0]) throw new UserError(`วันนี้เล่นด่านประจำวันครบ ${DAILY_TRIES} รอบแล้ว พรุ่งนี้มีด่านใหม่`, 409);
      tries = DAILY_TRIES - used.rows[0].value;
      seed = await dailySeed(day, game);
      filter = { daily: day };
    } else if (req.body?.challenge) {
      const c = await findChallenge(db, req.body.challenge);
      if (c.game_id !== game) throw new UserError('คำท้านี้เป็นของเกมอื่น');
      seed = c.seed;
      filter = { challenge: c.code };
    }
    const token = randomBytes(18).toString('base64url');
    await redis.set(`solo:${token}`, JSON.stringify({ user: me(res), game, seed, at: Date.now(), ...filter }), 'EX', KEEP_SECONDS);
    const special = filter.daily || filter.challenge;
    const [best, friends, top] = await Promise.all([bestOf(db, game, me(res), filter), special ? [] : board(db, game, { scope: 'friends' }, me(res), 20), board(db, game, filter, me(res), 20)]);
    const seen = new Set([me(res)]), rivals: SoloStart['rivals'] = [];
    for (const r of [...friends, ...top]) if (!seen.has(r.user.id)) { seen.add(r.user.id); rivals.push({ name: r.user.displayName, score: r.score }); }
    res.json({ token, seed, best, rivals: rivals.sort((a, b) => a.score - b.score), triesLeft: tries } satisfies SoloStart);
  });

  api.post('/solo/:game/finish', async (req, res) => {
    const game = gameId(req.params.game), { token, ticks, inputs } = req.body ?? {};
    const okInputs = Array.isArray(inputs) && inputs.length <= MAX_INPUTS && inputs.length % 2 === 0 && inputs.every((n) => Number.isInteger(n) && n >= 0 && n <= MAX_TICKS);
    if (typeof token !== 'string' || !Number.isInteger(ticks) || ticks < 1 || ticks > MAX_TICKS || !okInputs) throw new UserError('ผลเกมไม่ถูกต้อง');
    const saved = await redis.get(`solo:${token}`);
    const run = saved && JSON.parse(saved) as { user: string; game: string; seed: number; at: number; daily?: string; challenge?: string };
    if (!run || run.user !== me(res) || run.game !== game) throw new UserError('รอบนี้หมดอายุหรือบันทึกไปแล้ว', 409);
    // เกมเดินได้ไม่เร็วกว่าเวลาจริง
    if (ticks / HZ > (Date.now() - run.at) / 1000 * 1.03 + 3) throw new UserError('ผลเกมไม่ถูกต้อง');
    // ใช้ได้ครั้งเดียว ใครลบสำเร็จก่อนคนนั้นได้บันทึก
    if (await redis.del(`solo:${token}`) !== 1) throw new UserError('รอบนี้บันทึกไปแล้ว', 409);
    const end = await replay(SOLO_GAMES[game], run.seed, ticks, inputs, breathe);
    if (!end.over) throw new UserError('ผลเกมไม่ถูกต้อง');

    const filter: Filter = { daily: run.daily, challenge: run.challenge };
    const before = await bestOf(db, game, me(res), filter), detail = SOLO_GAMES[game].detail(end), dare = run.challenge ? await findChallenge(db, run.challenge) : null;
    const beaten = !!dare && dare.id !== me(res) && end.score > dare.score && before <= dare.score;
    const firstTry = !!dare && dare.id !== me(res) && !(await db.query('select 1 from lenkabphuean.solo_runs where user_id = $1 and challenge_code = $2 limit 1', [me(res), dare.code])).rows.length;
    const { runId, news } = await transaction(db, async (tx) => {
      await tx.query('select 1 from lenkabphuean.users where id = $1 for update', [me(res)]);
      const row = await tx.query(
        `insert into lenkabphuean.solo_runs (user_id, game_id, score, detail, seed, daily, challenge_code) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [me(res), game, end.score, detail, run.seed, run.daily ?? null, run.challenge ?? null]);
      const tally = TALLY[game](end), pay = await capped(tx, me(res), 'coins.solo', Math.min(15, tally.coins), SOLO_COINS_PER_DAY);
      const items: Track[] = [{ metric: 'solo', value: 1 }, { metric: `solo.${game}`, value: 1 }, ...tally.items, pay.item];
      if (run.daily) items.push({ metric: 'daily', value: 1 });
      if (beaten) items.push({ metric: 'challenge.won', value: 1 });
      return { runId: String(row.rows[0].id), news: await track(tx, me(res), items, pay.coins) };
    });
    if (firstTry) {
      const owner = await transaction(db, (tx) => track(tx, dare.id, [{ metric: 'challenge.taken', value: 1 }]));
      if (owner.achievements.length) io.to(`user:${dare.id}`).emit('rewards', owner);
    }
    if (beaten) {
      const who = (await findUser(db, me(res)))!.displayName, name = SOLO.find((g) => g.id === game)!.name;
      const text = `ทำได้ ${end.score.toLocaleString('en-US')} แต้ม ชนะคำท้า${name}ของคุณ`;
      io.to(`user:${dare.id}`).emit('news', `${who} ${text}`);
      if (!(await redis.get(`online:${dare.id}`))) void push.notify(dare.id, { title: `${who} แซงคุณแล้ว`, body: text, url: `/c/${dare.code}`, tag: `dare-${dare.code}` });
    }
    const best = Math.max(before, end.score);
    const { rows } = await db.query(
      `select count(*)::int as ahead from (select user_id from lenkabphuean.solo_runs where game_id = $1 and ($3::date is null or daily = $3::date) and ($4::text is null or challenge_code = $4::text)
       group by user_id having max(score) > $2::int) t`, [game, best, run.daily ?? null, run.challenge ?? null]);
    res.json({ runId, score: end.score, detail, best, isBest: end.score > before, rank: rows[0].ahead + 1, news } satisfies SoloResult);
  });

  api.post('/challenges', async (req, res) => {
    await rateLimit(redis, `dare:${me(res)}`, 30, 3600);
    const id = String(req.body?.run ?? '');
    const { rows: [run] } = /^\d{1,18}$/.test(id) ? await db.query('select game_id, seed, score, detail from lenkabphuean.solo_runs where id = $1::bigint and user_id = $2 and seed is not null', [id, me(res)]) : { rows: [] };
    if (!run) throw new UserError('ไม่พบรอบที่จะใช้ท้า', 404);
    const code = Array.from({ length: 8 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(31)]).join('');
    await db.query('insert into lenkabphuean.challenges (code, user_id, game_id, seed, score, detail) values ($1, $2, $3, $4, $5, $6)', [code, me(res), run.game_id, run.seed, run.score, run.detail]);
    res.status(201).json({ code });
  });
}
