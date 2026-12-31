import { useEffect, useState } from 'react';
import type { MatchSummary } from '../../shared/types.ts';
import { api, report, useStore } from '../store.ts';
import { Avatar, Button, Empty, ago, signed } from '../ui/kit.tsx';
import { gameArt } from '../ui/art.tsx';

const length = (s: number) => (s < 60 ? `${s} วินาที` : `${Math.round(s / 60)} นาที`);

export function HistoryPage() {
  const me = useStore((s) => s.me!);
  const games = useStore((s) => s.games);
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [more, setMore] = useState(false);
  const load = async (before?: string) => {
    const page = await api<MatchSummary[]>('GET', `/matches${before ? `?before=${encodeURIComponent(before)}` : ''}`);
    setMatches((old) => [...(before ? old ?? [] : []), ...page]);
    setMore(page.length === 20);
  };
  useEffect(() => { load().catch(report); }, []);
  return (
    <div className="page history">
      <h1>ประวัติการแข่งขัน</h1>
      {matches?.length === 0 && <Empty title="ยังไม่มีประวัติ">เล่นจบหนึ่งเกมแล้วผลจะเก็บไว้ที่นี่</Empty>}
      <ul>
        {matches?.map((m) => {
          const mine = m.players.find((p) => p.playerId === me.id)!;
          return (
            <li key={m.id}>
              <details>
                <summary>
                  <span className="history-place" style={{ background: gameArt(m.gameId).color }}>ที่ {mine.placement}</span>
                  <div><b>{games.find((g) => g.id === m.gameId)?.name ?? m.gameId}</b><span>{ago(m.endedAt)} ใช้เวลา {length(m.durationSec)}</span></div>
                  <span className="faces">{m.players.slice(0, 5).map((p) => <Avatar key={p.playerId} avatar={p.user.avatar} size={28} />)}</span>
                  <b className={mine.ratingAfter >= mine.ratingBefore ? 'up' : 'down'}>{signed(mine.ratingAfter - mine.ratingBefore)}</b>
                </summary>
                <ol>{m.players.map((p) => (
                  <li key={p.playerId}><span className="place">{p.placement}</span><Avatar avatar={p.user.avatar} frame={p.user.look.frame} size={30} /><b>{p.user.displayName}</b><span>{p.detail}</span><span>{signed(p.ratingAfter - p.ratingBefore)}</span></li>
                ))}</ol>
              </details>
            </li>
          );
        })}
      </ul>
      {more && <Button onClick={() => load(matches!.at(-1)!.endedAt)}>ดูเก่ากว่านี้</Button>}
    </div>
  );
}
