import { createHash } from 'node:crypto';
import { transaction, type Db, type Tx } from './db.ts';
import { UserError } from './errors.ts';
import { ACHIEVEMENTS, MISSIONS, itemById, streakBonus, type DailyView, type Mission, type RewardNews } from '../shared/rewards.ts';
import { SOLO } from '../shared/solo/index.ts';

const LIFETIME = '1970-01-01';
export const DAILY_TRIES = 3;
/** วันตามเวลาไทย เปลี่ยนวันตอนเที่ยงคืน */
export const thaiDay = (now = Date.now()) => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
const dayNumber = (day: string) => Date.parse(day) / 86_400_000;
export const featuredGame = (day: string) => SOLO[dayNumber(day) % SOLO.length].id;

/** ภารกิจของผู้เล่นคนนี้ในวันนั้น คำนวณได้จากชื่อวันกับ id จึงไม่ต้องเก็บ */
export function missionsFor(userId: string, day: string): Mission[] {
  const h = createHash('sha256').update(`${day}:${userId}`).digest();
  return MISSIONS.map((group, i) => group[h.readUInt32BE(i * 4) % group.length]);
}

export interface Track { metric: string; value: number; how?: 'max' }

/** บวกตัวนับ แล้วปลดล็อกเหรียญตราที่ถึงเป้า ต้องเรียกใน transaction */
export async function track(tx: Tx, userId: string, items: Track[], coins = 0): Promise<RewardNews> {
  const day = thaiDay(), before = await progressOf(tx, userId, day);
  for (const t of items) {
    if (t.value <= 0) continue;
    await tx.query(
      `insert into lenkabphuean.progress as p (user_id, day, metric, value) values ($1::uuid, $2::date, $4::text, $5::int), ($1::uuid, $3::date, $4::text, $5::int)
       on conflict (user_id, day, metric) do update set value = ${t.how === 'max' ? 'greatest(p.value, excluded.value)' : 'p.value + excluded.value'}`,
      [userId, day, LIFETIME, t.metric, Math.round(t.value)]);
  }
  const metrics = items.map((t) => t.metric);
  const { rows } = await tx.query('select metric, value from lenkabphuean.progress where user_id = $1 and day = $2 and metric = any($3::text[])', [userId, LIFETIME, metrics]);
  const total = new Map(rows.map((r) => [r.metric, r.value]));
  const reached = ACHIEVEMENTS.filter((a) => (total.get(a.metric) ?? 0) >= a.target), unlocked: string[] = [];
  for (const a of reached) {
    const done = await tx.query('insert into lenkabphuean.user_achievements (user_id, achievement_id) values ($1, $2) on conflict do nothing', [userId, a.id]);
    if (done.rowCount) { unlocked.push(a.id); coins += a.coins; }
  }
  if (coins) await tx.query('update lenkabphuean.users set coins = coins + $2 where id = $1', [userId, coins]);
  const after = await progressOf(tx, userId, day);
  const missions = missionsFor(userId, day).filter((m) => (after.get(m.metric) ?? 0) >= m.target && (before.get(m.metric) ?? 0) < m.target).map((m) => m.id);
  return { coins, achievements: unlocked, missions };
}

async function progressOf(tx: Tx, userId: string, day: string): Promise<Map<string, number>> {
  const { rows } = await tx.query('select metric, value from lenkabphuean.progress where user_id = $1 and day = $2', [userId, day]);
  return new Map(rows.map((r) => [r.metric, r.value]));
}

/** เหรียญจากเกมที่เล่นซ้ำได้ไม่จำกัด มีเพดานต่อวัน */
export async function capped(tx: Tx, userId: string, source: string, want: number, cap: number) {
  const got = (await progressOf(tx, userId, thaiDay())).get(source) ?? 0, give = Math.max(0, Math.min(Math.round(want), cap - got));
  return { coins: give, item: { metric: source, value: give } };
}

export async function dailyView(tx: Tx, userId: string): Promise<DailyView> {
  const day = thaiDay(), progress = await progressOf(tx, userId, day);
  const { rows: claims } = await tx.query('select mission_id from lenkabphuean.mission_claims where user_id = $1 and day = $2', [userId, day]);
  const { rows: [u] } = await tx.query('select streak, streak_day::text as streak_day from lenkabphuean.users where id = $1', [userId]);
  const claimed = new Set(claims.map((c) => c.mission_id));
  const missions = missionsFor(userId, day).map((m) => ({ ...m, progress: Math.min(m.target, progress.get(m.metric) ?? 0), claimed: claimed.has(m.id) }));
  const gap = u.streak_day ? dayNumber(day) - dayNumber(u.streak_day) : 99, streak = gap <= 1 ? u.streak : 0;
  return {
    day, missions, streak, bonus: streakBonus(gap === 0 ? streak : streak + 1), allClaimed: missions.every((m) => m.claimed),
    featured: featuredGame(day), triesLeft: Math.max(0, DAILY_TRIES - (progress.get('daily.tries') ?? 0)),
  };
}

export function claimMission(db: Db, userId: string, missionId: unknown): Promise<RewardNews> {
  return transaction(db, async (tx) => {
    await tx.query('select 1 from lenkabphuean.users where id = $1 for update', [userId]);
    const view = await dailyView(tx, userId), m = view.missions.find((x) => x.id === missionId);
    if (!m) throw new UserError('ภารกิจนี้หมดวันไปแล้ว', 404);
    if (m.claimed) throw new UserError('รับรางวัลข้อนี้ไปแล้ว', 409);
    if (m.progress < m.target) throw new UserError('ยังทำภารกิจนี้ไม่สำเร็จ');
    await tx.query('insert into lenkabphuean.mission_claims (user_id, day, mission_id) values ($1, $2, $3)', [userId, view.day, m.id]);
    if (view.missions.some((x) => x !== m && !x.claimed)) return track(tx, userId, [], m.coins);
    const streak = view.streak + 1;
    await tx.query('update lenkabphuean.users set streak = $2, streak_day = $3 where id = $1', [userId, streak, view.day]);
    return track(tx, userId, [{ metric: 'streak', value: streak, how: 'max' }], m.coins + view.bonus);
  });
}

export function buyItem(db: Db, userId: string, itemId: unknown) {
  const item = itemById(itemId);
  if (!item) throw new UserError('ไม่พบของชิ้นนี้', 404);
  return transaction(db, async (tx) => {
    const paid = await tx.query('update lenkabphuean.users set coins = coins - $2 where id = $1 and coins >= $2', [userId, item.price]);
    if (!paid.rowCount) throw new UserError('เหรียญยังไม่พอ ทำภารกิจหรือเล่นเกมเก็บเพิ่มได้');
    const got = await tx.query('insert into lenkabphuean.user_items (user_id, item_id) values ($1, $2) on conflict do nothing', [userId, item.id]);
    if (!got.rowCount) throw new UserError('มีของชิ้นนี้อยู่แล้ว', 409);
    await tx.query('update lenkabphuean.users set equipped = equipped || jsonb_build_object($2::text, $3::text) where id = $1', [userId, item.slot, item.id]);
  });
}

export async function equipItem(db: Db, userId: string, slot: unknown, itemId: unknown) {
  if (itemId === null) {
    if (typeof slot !== 'string') throw new UserError('ไม่พบของชิ้นนี้', 404);
    return void await db.query('update lenkabphuean.users set equipped = equipped - $2::text where id = $1', [userId, slot]);
  }
  const item = itemById(itemId);
  const own = item && await db.query('select 1 from lenkabphuean.user_items where user_id = $1 and item_id = $2', [userId, item.id]);
  if (!item || !own?.rows.length) throw new UserError('ยังไม่มีของชิ้นนี้', 403);
  await db.query('update lenkabphuean.users set equipped = equipped || jsonb_build_object($2::text, $3::text) where id = $1', [userId, item.slot, item.id]);
}
