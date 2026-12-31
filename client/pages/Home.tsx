import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { BOT_LEVELS, type GameMeta, type RoomView } from '../../shared/types.ts';
import { report, send, useStore, watchLobby } from '../store.ts';
import { go } from '../router.ts';
import { Button, Link, Modal } from '../ui/kit.tsx';
import { AppCard } from '../ui/app.tsx';
import { Today } from './Daily.tsx';
import { gameArt } from '../ui/art.tsx';
import { SOLO, type SoloMeta } from '../../shared/solo/index.ts';

export async function enter(event: string, payload: object) {
  const room = await send<RoomView>(event, payload);
  go(`/room/${room.code}`);
}

export function Hero({ children, wide = '/art/hero.webp' }: { children?: ReactNode; wide?: string }) {
  return (
    <section className="hero">
      <picture><source media="(max-width: 639px)" srcSet="/art/hero-m.webp" /><img src={wide} alt="" /></picture>
      <div className="hero-copy">
        <h1><span className="hero-title">Lenkabphuean</span><span className="hero-sub">เล่นเกมออนไลน์ สนุกไปด้วยกัน!</span></h1>
        {children}
      </div>
    </section>
  );
}

const BOT_NOTES = { easy: 'เดินพลาดบ่อย เหมาะกับคนเพิ่งหัด', medium: 'มองล่วงหน้าไม่กี่ตา', hard: 'มองไกลและไม่ค่อยพลาด' };
function GameTile({ game }: { game: GameMeta }) {
  const [levels, setLevels] = useState(false);
  const bot = (level?: string) => enter('room:bot', { gameId: game.id, level });
  return (
    <article className="game">
      <img src={gameArt(game.id).image} alt="" width="800" height="560" />
      <h3>{game.name}</h3>
      <p>{game.tagline}</p>
      <div className="game-actions">
        <span className="pill">{game.minPlayers === game.maxPlayers ? game.maxPlayers : `${game.minPlayers}–${game.maxPlayers}`} คน</span>
        <Button kind="play" onClick={() => enter('room:create', { gameId: game.id })}>สร้างห้อง</Button>
        <Button kind="plain" onClick={() => enter('room:quick', { gameId: game.id })}>หาคู่เล่น</Button>
        {game.bots && <Button kind="plain" onClick={() => (game.bots === 'skill' ? setLevels(true) : bot())}>เล่นกับบอท</Button>}
      </div>
      {levels && (
        <Modal title={`${game.name} กับบอท`} onClose={() => setLevels(false)}>
          {BOT_LEVELS.map((b, i) => <Button key={b.value} kind={(['go', 'main', 'danger'] as const)[i]} onClick={() => bot(b.value)}><span className="bot-level"><b>{b.label}</b><small>{BOT_NOTES[b.value]}</small></span></Button>)}
          <Button kind="quiet" onClick={() => setLevels(false)}>ปิด</Button>
        </Modal>
      )}
    </article>
  );
}

function SoloTile({ game }: { game: SoloMeta }) {
  return (
    <article className="game">
      <img src={gameArt(game.id).image} alt="" width="800" height="560" />
      <h3>{game.name}</h3>
      <p>{game.tagline}</p>
      <div className="game-actions"><Button kind="play" onClick={() => go(`/solo/${game.id}`)}>เล่นเลย</Button></div>
    </article>
  );
}

export function Home() {
  const games = useStore((s) => s.games);
  const lobby = useStore((s) => s.lobby);
  const recovery = useStore((s) => s.me!.hasRecovery), username = useStore((s) => s.me!.username);
  const [code, setCode] = useState('');
  useEffect(() => { watchLobby(true); return () => watchLobby(false); }, []);
  const join = (e: FormEvent) => {
    e.preventDefault();
    enter('room:join', { code }).catch(report);
  };
  return (
    <div className="page home">
      <Hero>
        <form className="join" onSubmit={join}>
          <label htmlFor="code">มีรหัสห้องแล้ว</label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} placeholder="เช่น K7M2P" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
          <button className="btn btn-main" type="submit" disabled={code.length !== 5}>เข้าห้อง</button>
        </form>
      </Hero>
      {!recovery && <div className="return warn"><span>บัญชีนี้ยังไม่มีรหัสกู้ ถ้าลืมรหัสผ่านจะเข้าไม่ได้อีก</span><Link to={`/u/${username}`} className="btn btn-main">สร้างรหัสกู้</Link></div>}
      <Today />
      <AppCard />
      <h2 className="section-title">เล่นกับเพื่อน</h2>
      <div className="games">{games.map((g) => <GameTile key={g.id} game={g} />)}</div>
      <h2 className="section-title">เล่นคนเดียว</h2>
      <div className="games">{SOLO.map((g) => <SoloTile key={g.id} game={g} />)}</div>
      <section className="open-rooms">
        <h2 className="section-title">ห้องที่เปิดรับอยู่</h2>
        {!lobby.length && <p className="muted">ยังไม่มีห้องสาธารณะ กด “หาคู่เล่น” แล้วระบบจะเปิดห้องให้คนอื่นเข้ามา</p>}
        <ul>
          {lobby.map((r) => {
            const { image } = gameArt(r.gameId);
            return (
              <li key={r.code}>
                <img src={image} alt="" width="72" height="50" />
                <div><b>{games.find((g) => g.id === r.gameId)?.name}</b><span>ห้องของ {r.hostName}</span></div>
                <span className="count">{r.players}/{r.maxPlayers} คน</span>
                <Button kind="play" onClick={() => enter('room:join', { code: r.code })}>เข้าร่วม</Button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
