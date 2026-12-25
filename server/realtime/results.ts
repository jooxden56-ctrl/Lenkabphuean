import { transaction, type Db } from '../db.ts';
import type { GameOptions, MatchResult, Standing } from '../../shared/types.ts';

export interface FinishedMatch {
  id: string;
  gameId: string;
  roomCode: string;
  options: GameOptions;
  startedAt: number;
  standings: Standing[];
}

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

/** บันทึกผลใน transaction เดียว เรียกซ้ำด้วย id เดิมได้โดยไม่นับคะแนนซ้ำ */
export function saveMatch(db: Db, match: FinishedMatch): Promise<MatchResult[]> {
  return transaction(db, async (tx) => {
    const inserted = await tx.query(
      `insert into lenkabphuean.matches (id, game_id, room_code, options, started_at)
       values ($1, $2, $3, $4, $5) on conflict (id) do nothing`,
      [match.id, match.gameId, match.roomCode, JSON.stringify(match.options), new Date(match.startedAt)]);
    if (inserted.rowCount === 0) {
      const { rows } = await tx.query('select * from lenkabphuean.match_players where match_id = $1 order by placement', [match.id]);
      return rows.map((r) => ({
        playerId: r.user_id, placement: r.placement, score: r.score, detail: r.detail ?? undefined,
        ratingBefore: r.rating_before, ratingAfter: r.rating_after, xpGained: r.xp_gained,
      }));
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
    }
    return results;
  });
}
