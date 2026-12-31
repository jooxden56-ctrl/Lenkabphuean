import { useEffect, useState } from 'react';
import type { LeaderboardRow } from '../../shared/types.ts';
import { api, report, useStore } from '../store.ts';
import { Avatar, Empty, Link, signed } from '../ui/kit.tsx';
import { gameArt } from '../ui/art.tsx';
import { SOLO } from '../../shared/solo/index.ts';
import { SoloBoard } from './Solo.tsx';

export function LeaderboardPage() {
  const games = useStore((s) => s.games);
  const me = useStore((s) => s.me!);
  const [game, setGame] = useState(games[0].id);
  const [period, setPeriod] = useState<'all' | 'week'>('all');
  const solo = SOLO.some((g) => g.id === game);
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  useEffect(() => {
    if (solo) return;
    let live = true;
    setRows(null);
    api<LeaderboardRow[]>('GET', `/leaderboard?game=${game}&period=${period}`).then((r) => { if (live) setRows(r); }).catch(report);
    return () => { live = false; };
  }, [game, period]);
  return (
    <div className="page board">
      <h1>ตารางคะแนน</h1>
      <div className="tabs" role="group" aria-label="เลือกเกม">
        {games.map((g) => <button key={g.id} aria-pressed={g.id === game} style={g.id === game ? { background: gameArt(g.id).color } : undefined} onClick={() => setGame(g.id)}>{g.name}</button>)}
        {SOLO.map((g) => <button key={g.id} aria-pressed={g.id === game} style={g.id === game ? { background: gameArt(g.id).color } : undefined} onClick={() => setGame(g.id)}>{g.name}</button>)}
      </div>
      {solo ? <SoloBoard key={game} id={game} /> : <>
      <div className="switch" role="group" aria-label="ช่วงเวลา">
        <button aria-pressed={period === 'all'} onClick={() => setPeriod('all')}>เรตติ้งรวม</button>
        <button aria-pressed={period === 'week'} onClick={() => setPeriod('week')}>7 วันล่าสุด</button>
      </div>
      {rows?.length === 0 && <Empty title="ยังไม่มีใครขึ้นตาราง">เล่นเกมนี้ให้จบสักรอบ ชื่อคุณจะอยู่ตรงนี้</Empty>}
      {rows && rows.length > 0 && (
        <table>
          <thead><tr><th scope="col">อันดับ</th><th scope="col">ผู้เล่น</th><th scope="col">ชนะ</th><th scope="col">เล่น</th><th scope="col">{period === 'all' ? 'เรตติ้ง' : 'เรตติ้งที่ได้'}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.user.id} className={`${r.user.id === me.id ? 'mine' : ''} rank-${r.rank}`}>
                <td><span className="place">{r.rank}</span></td>
                <td><Link to={`/u/${r.user.username}`} className="who"><Avatar avatar={r.user.avatar} frame={r.user.look.frame} size={36} /><b>{r.user.displayName}</b></Link></td>
                <td>{r.wins}</td><td>{r.played}</td><td><b>{period === 'all' ? r.value : signed(r.value)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </>}
    </div>
  );
}
