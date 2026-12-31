import { useEffect, useState } from 'react';
import { SOLO, type Challenge } from '../../shared/solo/index.ts';
import type { DailyView, RewardNews } from '../../shared/rewards.ts';
import type { MeUser } from '../../shared/types.ts';
import { api, celebrate, loadToday, setState, useStore } from '../store.ts';
import { go } from '../router.ts';
import { Button, Coins, Empty, Link } from '../ui/kit.tsx';
import { gameArt } from '../ui/art.tsx';
import { Play } from './Solo.tsx';

export function DailyPage() {
  const today = useStore((s) => s.today);
  return today ? <Play key={today.day} id={today.featured} mode={{ kind: 'daily' }} /> : <p className="splash" role="status">กำลังเปิดด่านวันนี้…</p>;
}
export function ChallengePage({ code }: { code: string }) {
  const [dare, setDare] = useState<Challenge | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api<Challenge>('GET', `/challenges/${encodeURIComponent(code)}`).then(setDare).catch((e: Error) => setError(e.message)); }, [code]);
  if (error) return <Empty title={error}><Link to="/" className="btn btn-main">ไปหน้าเกม</Link></Empty>;
  return dare ? <Play id={dare.gameId} mode={{ kind: 'dare', dare }} /> : <p className="splash" role="status">กำลังเปิดคำท้า…</p>;
}

const DAYS = [1, 2, 3, 4, 5, 6, 7];
/** ภารกิจและด่านประจำวันบนหน้าแรก */
export function Today() {
  const today = useStore((s) => s.today);
  useEffect(() => { void loadToday(); }, []);
  if (!today) return null;
  const game = SOLO.find((g) => g.id === today.featured)!;
  const claim = async (id: string) => {
    const r = await api<{ news: RewardNews; today: DailyView; me: MeUser }>('POST', `/missions/${id}/claim`);
    setState({ today: r.today, me: r.me });
    celebrate(r.news);
  };
  return (
    <div className="today">
      <section className="panel missions">
        <header><h2>ภารกิจวันนี้</h2>
          <p className="streak"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1.5 5 6.5 6.5 6.5 13a6.5 6.5 0 0 1-13 0c0-3 1.5-4.5 2.5-6 .3 2.5 1.5 3.5 2.3 3.5C11 10 10 6 12 2z" /></svg>{today.streak ? `ต่อเนื่อง ${today.streak} วัน` : 'เริ่มนับวันแรกวันนี้'}</p>
        </header>
        <ul>
          {today.missions.map((m) => {
            const done = m.progress >= m.target;
            return (
              <li key={m.id} className={m.claimed ? 'claimed' : done ? 'done' : ''}>
                <div><b>{m.text}</b><progress value={Math.min(m.progress, m.target)} max={m.target} /><span>{m.claimed ? 'รับแล้ว' : `${Math.min(m.progress, m.target).toLocaleString('en-US')} / ${m.target.toLocaleString('en-US')}`}</span></div>
                {m.claimed ? <svg className="tick" viewBox="0 0 24 24" role="img" aria-label="รับแล้ว"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                  : done ? <Button kind="go" label={`รับ ${m.coins} เหรียญ`} onClick={() => claim(m.id)}>รับ <Coins n={m.coins} /></Button>
                  : m.to === '/' ? <Coins n={m.coins} /> : <Button kind="plain" label={`ไปเล่น ได้ ${m.coins} เหรียญ`} onClick={() => go(m.to)}><Coins n={m.coins} /></Button>}
              </li>
            );
          })}
        </ul>
        <footer>
          <span className="streak-days" aria-hidden="true">{DAYS.map((d) => <i key={d} className={d <= Math.min(today.streak, 7) ? 'on' : ''} />)}</span>
          <p>{today.allClaimed ? 'ครบแล้ววันนี้ พรุ่งนี้มีภารกิจใหม่' : <>รับครบสามข้อ ได้โบนัส <Coins n={today.bonus} /></>}</p>
        </footer>
      </section>
      <section className="daily-card">
        <img src={gameArt(game.id).image} alt="" width="800" height="560" />
        <div><h2>ด่านประจำวัน</h2><p>{game.name} ด่านเดียวกันทั้งเว็บ ใครทำแต้มสูงสุดวันนี้</p>
          <Button kind="main" onClick={() => go('/daily')}>{today.triesLeft ? `ท้าดวล เหลือ ${today.triesLeft} รอบ` : 'ดูอันดับวันนี้'}</Button></div>
      </section>
    </div>
  );
}
