import { transaction, type Db, type Tx } from '../db.ts';
import { capped, track } from '../rewards.ts';
import type { RewardNews } from '../../shared/rewards.ts';
import type { BotLevel, GameOptions, MatchResult, Standing } from '../../shared/types.ts';

export interface FinishedMatch {
  id: string;
  gameId: string;
  roomCode: string;
  options: GameOptions;
  startedAt: number;
  standings: Standing[];
  /** ผู้ที่อยู่จนจบ ได้เหรียญและนับภารกิจ */
  stayed: string[];
}

const COINS = { win: 15, play: 8 };
const BOT_COINS: Record<BotLevel, number> = { easy: 4, medium: 8, hard: 15 };
const BOT_COINS_PER_DAY = 60;

/** Elo แบบหลายคน: เทียบผลกับผู้เล่นคนอื่นทีละคู่แล้วเฉลี่ย */
export function ratingChanges(players: { rating: number; placement: number }[], k = 32): number[] {
  return players.map((a, i) => {
    const total = players.reduce((sum, b, j) => {
      if (i === j) return sum;
      const actual = a.placement < b.placement ? 1 : a.placement === b.placement ? 0.5 : 0;
      return sum + actual - 1 / (1 + 10 ** ((b.rating - a.rating) / 400));
    }, 0);
    return Math.round((k * total) / (players.length - 1));
  });
}

const xpFor = (placement: number, count: number) => 20 + (count - placement) * 10 + (placement === 1 ? 20 : 0);

async function rewardMatch(tx: Tx, userId: string, gameId: string, won: boolean) {
  const items = [{ metric: 'play', value: 1 }, { metric: `play.${gameId}`, value: 1 }];
  if (won) items.push({ metric: 'win', value: 1 }, { metric: 'win.any', value: 1 }, { metric: `win.${gameId}`, value: 1 });
  return track(tx, userId, items, won ? COINS.win : COINS.play);
}

/** สู้บอทไม่มีเรตติ้งและประวัติ แต่ได้เหรียญและนับภารกิจ */
export function saveBotMatch(db: Db, userId: string, gameId: string, level: BotLevel, won: boolean): Promise<RewardNews> {
  return transaction(db, async (tx) => {
    await tx.query('select 1 from lenkabphuean.users where id = $1 for update', [userId]);
    const pay = await capped(tx, userId, 'coins.bot', won ? BOT_COINS[level] : 2, BOT_COINS_PER_DAY);
    const items = [{ metric: 'play', value: 1 }, { metric: `play.${gameId}`, value: 1 }, pay.item];
    if (won) items.push({ metric: 'win.any', value: 1 }, { metric: 'win.bot', value: 1 }, { metric: `win.bot.${level}`, value: 1 });
    return track(tx, userId, items, pay.coins);
  });
}

/** บันทึกผลใน transaction เดียว เรียกซ้ำด้วย id เดิมได้โดยไม่นับคะแนนซ้ำ */
export function saveMatch(db: Db, match: FinishedMatch): Promise<{ results: MatchResult[]; news: Map<string, RewardNews> }> {
  return transaction(db, async (tx) => {
    const inserted = await tx.query(
      `insert into lenkabphuean.matches (id, game_id, room_code, options, started_at)
       values ($1, $2, $3, $4, $5) on conflict (id) do nothing`,
      [match.id, match.gameId, match.roomCode, JSON.stringify(match.options), new Date(match.startedAt)]);
    const news = new Map<string, RewardNews>();
    if (inserted.rowCount === 0) {
      const { rows } = await tx.query('select * from lenkabphuean.match_players where match_id = $1 order by placement', [match.id]);
      const results = rows.map((r): MatchResult => ({
        playerId: r.user_id, placement: r.placement, score: r.score, detail: r.detail ?? undefined,
        ratingBefore: r.rating_before, ratingAfter: r.rating_after, xpGained: r.xp_gained,
      }));
      return { results, news };
    }

    // ล็อกแถวตามลำดับ id เสมอ กัน deadlock เมื่อหลายห้องจบพร้อมกัน
    const ids = match.standings.map((s) => s.playerId).sort();
    const ratings = new Map<string, number>();
    for (const id of ids) {
      await tx.query('insert into lenkabphuean.player_stats (user_id, game_id) values ($1, $2) on conflict do nothing', [id, match.gameId]);
      const { rows } = await tx.query('select rating from lenkabphuean.player_stats where user_id = $1 and game_id = $2 for update', [id, match.gameId]);
      ratings.set(id, rows[0].rating);
    }

    const changes = ratingChanges(match.standings.map((s) => ({ rating: ratings.get(s.playerId)!, placement: s.placement })));
    const results = match.standings.map((s, i): MatchResult => {
      const before = ratings.get(s.playerId)!;
      return {
        ...s, ratingBefore: before, ratingAfter: Math.max(100, before + changes[i]),
        xpGained: xpFor(s.placement, match.standings.length),
      };
    });
    for (const r of [...results].sort((a, b) => (a.playerId < b.playerId ? -1 : 1))) {
      await tx.query(
        `insert into lenkabphuean.match_players (match_id, user_id, placement, score, detail, rating_before, rating_after, xp_gained)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [match.id, r.playerId, r.placement, r.score, r.detail ?? null, r.ratingBefore, r.ratingAfter, r.xpGained]);
      await tx.query(
        'update lenkabphuean.player_stats set rating = $3, played = played + 1, wins = wins + $4 where user_id = $1 and game_id = $2',
        [r.playerId, match.gameId, r.ratingAfter, r.placement === 1 ? 1 : 0]);
      await tx.query('update lenkabphuean.users set xp = xp + $2 where id = $1', [r.playerId, r.xpGained]);
      if (!match.stayed.includes(r.playerId)) continue;
      const got = await rewardMatch(tx, r.playerId, match.gameId, r.placement === 1);
      r.coinsGained = got.coins;
      news.set(r.playerId, got);
    }
    return { results, news };
  });
}
