import { useEffect, useState, type FormEvent } from 'react';
import type { GameMeta, RoomView } from '../../shared/types.ts';
import { report, send, useStore, watchLobby } from '../store.ts';
import { go } from '../router.ts';
import { Button } from '../ui/kit.tsx';
import { gameArt } from '../ui/art.tsx';

export async function enter(event: string, payload: object) {
  const room = await send<RoomView>(event, payload);
  go(`/room/${room.code}`);
}

function GameTile({ game }: { game: GameMeta }) {
  const { art, color } = gameArt(game.id);
  return (
    <article className="game" style={{ background: color }}>
      <div className="game-art">{art}</div>
      <div className="game-info">
        <h2>{game.name}</h2>
        <p>{game.tagline}</p>
        <p className="game-facts">{game.minPlayers}–{game.maxPlayers} คน {game.mode === 'turn-based' ? 'ผลัดกันเล่น' : 'เล่นพร้อมกัน'}</p>
        <div className="game-actions">
          <Button kind="main" onClick={() => enter('room:create', { gameId: game.id })}>เปิดห้อง</Button>
          <Button onClick={() => enter('room:quick', { gameId: game.id })}>หาคู่เล่นเลย</Button>
        </div>
      </div>
    </article>
  );
}

export function Home() {
  const games = useStore((s) => s.games);
  const lobby = useStore((s) => s.lobby);
  const [code, setCode] = useState('');
  useEffect(() => { watchLobby(true); return () => watchLobby(false); }, []);
  const join = (e: FormEvent) => {
    e.preventDefault();
    enter('room:join', { code }).catch(report);
  };
  return (
    <div className="page home">
      <div className="home-head">
        <h1>วันนี้เล่นอะไรดี</h1>
        <form className="join" onSubmit={join}>
          <label htmlFor="code">มีรหัสห้องแล้ว</label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={5} placeholder="เช่น K7M2P" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
          <button className="btn btn-main" type="submit" disabled={code.length !== 5}>เข้าห้อง</button>
        </form>
      </div>
      <div className="games">{games.map((g) => <GameTile key={g.id} game={g} />)}</div>
      <section className="open-rooms">
        <h2>ห้องที่เปิดรับอยู่</h2>
        {!lobby.length && <p className="muted">ยังไม่มีห้องสาธารณะ กด “หาคู่เล่นเลย” แล้วระบบจะเปิดห้องให้คนอื่นเข้ามา</p>}
        <ul>
          {lobby.map((r) => {
            const { color } = gameArt(r.gameId);
            return (
              <li key={r.code}>
                <i style={{ background: color }} />
                <div><b>{games.find((g) => g.id === r.gameId)?.name}</b><span>ห้องของ {r.hostName}</span></div>
                <span className="count">{r.players}/{r.maxPlayers} คน</span>
                <Button onClick={() => enter('room:join', { code: r.code })}>เข้าร่วม</Button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
