import { useEffect, useRef, useState } from 'react';
import type { GameMeta, RoomPlayer, RoomView } from '../../shared/types.ts';
import { report, send, toast, useStore } from '../store.ts';
import { go } from '../router.ts';
import { Avatar, Button, Chat, Empty, roomLines, signed } from '../ui/kit.tsx';
import { gameArt } from '../ui/art.tsx';
import { LudoGame } from '../games/Ludo.tsx';
import { QuizGame } from '../games/Quiz.tsx';
import { RacingGame } from '../games/Racing.tsx';
import { HosGame } from '../games/Hos.tsx';
import { XoGame } from '../games/Xo.tsx';

export interface GameProps { players: RoomPlayer[]; meId: string }
/** หน้าจอของแต่ละเกม เพิ่มเกมใหม่ให้ลงทะเบียนที่นี่ */
const SCREENS: Partial<Record<string, (p: GameProps) => React.JSX.Element | null>> = { ludo: LudoGame, quiz: QuizGame, racing: RacingGame, xo: XoGame, hos: HosGame };

const say = (text: string) => send('room:chat', { text });

async function share(room: RoomView) {
  const url = `${location.origin}/room/${room.code}`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    await navigator.share({ title: 'Lenkabphuean', text: `มาเล่นด้วยกัน รหัสห้อง ${room.code}`, url }).catch(() => {});
    return;
  }
  await navigator.clipboard.writeText(url);
  toast('คัดลอกลิงก์แล้ว');
}

function InviteFriends({ room }: { room: RoomView }) {
  const friends = useStore((s) => s.friends);
  const [sent, setSent] = useState<string[]>([]);
  const free = friends.filter((f) => f.status === 'accepted' && f.online && !room.players.some((p) => p.user.id === f.user.id));
  if (!free.length) return null;
  return (
    <section className="panel invite-box">
      <h2>เพื่อนที่ออนไลน์</h2>
      {free.map((f) => (
        <div className="invite-friend" key={f.user.id}>
          <Avatar avatar={f.user.avatar} size={36} /><span>{f.user.displayName}</span>
          <Button kind="play" disabled={sent.includes(f.user.id)} onClick={async () => { await send('room:invite', { userId: f.user.id }); setSent([...sent, f.user.id]); }}>
            {sent.includes(f.user.id) ? 'ชวนแล้ว' : 'ชวน'}
          </Button>
        </div>
      ))}
    </section>
  );
}

function Settings({ room, game, host }: { room: RoomView; game: GameMeta; host: boolean }) {
  const games = useStore((s) => s.games);
  const change = (patch: object) => send('room:configure', patch).catch(report);
  if (!host) {
    return (
      <dl className="settings-read">
        {game.options.map((o) => <div key={o.key}><dt>{o.label}</dt><dd>{o.choices.find((c) => c.value === room.options[o.key])?.label}</dd></div>)}
        <div><dt>ห้อง</dt><dd>{room.isPublic ? 'สาธารณะ' : 'เฉพาะคนที่มีรหัส'}</dd></div>
      </dl>
    );
  }
  return (
    <div className="settings">
      <label>เกม
        <select value={room.gameId} onChange={(e) => change({ gameId: e.target.value })}>
          {games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>
      {game.options.map((o) => (
        <label key={o.key}>{o.label}
          <select value={String(room.options[o.key])} onChange={(e) => change({ options: { ...room.options, [o.key]: o.choices.find((c) => String(c.value) === e.target.value)!.value } })}>
            {o.choices.map((c) => <option key={c.value} value={String(c.value)}>{c.label}</option>)}
          </select>
        </label>
      ))}
      <label>รับได้สูงสุด
        <select value={room.maxPlayers} onChange={(e) => change({ maxPlayers: Number(e.target.value) })}>
          {Array.from({ length: game.maxPlayers - game.minPlayers + 1 }, (_, i) => i + game.minPlayers)
            .filter((n) => n >= room.players.length).map((n) => <option key={n} value={n}>{n} คน</option>)}
        </select>
      </label>
      <label>ใครเข้าได้
        <select value={room.isPublic ? '1' : '0'} onChange={(e) => change({ isPublic: e.target.value === '1' })}>
          <option value="0">เฉพาะคนที่มีรหัส</option><option value="1">ทุกคน (แสดงหน้าแรก)</option>
        </select>
      </label>
    </div>
  );
}

function Seats({ room, meId, min }: { room: RoomView; meId: string; min: number }) {
  const host = room.hostId === meId;
  return (
    <ul className="seats">
      {room.players.map((p) => (
        <li key={p.user.id} className={p.connected ? 'seat' : 'seat away'}>
          <Avatar avatar={p.user.avatar} color={p.color} size={84} />
          <b>{p.user.displayName}</b>
          <span className={p.ready || p.user.id === room.hostId ? 'seat-state ok' : 'seat-state'}>
            {!p.connected ? 'หลุดการเชื่อมต่อ' : p.user.id === room.hostId ? 'หัวหน้าห้อง' : p.ready ? 'พร้อมแล้ว' : 'ยังไม่พร้อม'}
          </span>
          {host && p.user.id !== meId && <Button kind="quiet" label={`นำ ${p.user.displayName} ออก`} onClick={() => send('room:kick', { userId: p.user.id })}>นำออก</Button>}
        </li>
      ))}
      {Array.from({ length: room.maxPlayers - room.players.length }, (_, i) => (
        <li key={i} className="seat open"><i /><span>{room.players.length + i < min ? 'รอผู้เล่น' : 'ว่าง'}</span></li>
      ))}
    </ul>
  );
}

function Results({ room, meId }: { room: RoomView; meId: string }) {
  const find = (id: string) => room.resultPlayers.find((p) => p.user.id === id);
  const pending = room.results!.every((r) => r.xpGained === 0) && !room.resultsUnsaved;
  const winners = room.results!.filter((r) => r.placement === 1);
  const winner = find(winners[0].playerId);
  return (
    <section className="results">
      <h2>{winners.length > 1 ? 'เสมอกันที่หนึ่ง' : winner?.user.id === meId ? 'คุณชนะ!' : `${winner?.user.displayName} ชนะ`}</h2>
      <ol>
        {room.results!.map((r) => {
          const p = find(r.playerId);
          return (
            <li key={r.playerId} className={r.playerId === meId ? 'mine' : ''}>
              <span className="place">{r.placement}</span>
              {p && <Avatar avatar={p.user.avatar} color={p.color} size={40} />}
              <div><b>{p?.user.displayName}</b><span>{r.detail}</span></div>
              {!pending && !room.resultsUnsaved && <div className="gain"><b>{signed(r.ratingAfter - r.ratingBefore)}</b><span>เรตติ้ง {r.ratingAfter}</span></div>}
            </li>
          );
        })}
      </ol>
      {pending && <p className="muted">กำลังบันทึกผล…</p>}
      {room.resultsUnsaved && <p className="form-error">บันทึกผลรอบนี้ไม่สำเร็จ เรตติ้งและประวัติจะไม่เปลี่ยน</p>}
    </section>
  );
}

function Lobby({ room, meId }: { room: RoomView; meId: string }) {
  const game = useStore((s) => s.games.find((g) => g.id === room.gameId))!;
  const host = room.hostId === meId;
  const mine = room.players.find((p) => p.user.id === meId);
  const missing = game.minPlayers - room.players.length;
  const waiting = room.players.filter((p) => p.user.id !== room.hostId && !p.ready);
  const hint = missing > 0 ? `ต้องมีอีก ${missing} คนจึงเริ่มได้`
    : waiting.length ? `รอ ${waiting.map((p) => p.user.displayName).join(', ')} กดพร้อม`
    : host ? 'ทุกคนพร้อมแล้ว' : 'รอหัวหน้าห้องกดเริ่ม';
  return (
    <div className="page room">
      <header className="room-head">
        <h1>ห้องเกม</h1>
        <p>รหัสห้อง <strong>{room.code}</strong></p>
        <Button kind="go" onClick={() => share(room)}>แชร์ลิงก์</Button>
      </header>
      <div className="room-main">
        <div className="room-top">
          {room.status === 'finished' && room.results
            ? <Results room={room} meId={meId} />
            : <section className="panel room-game"><img src={gameArt(room.gameId).image} alt="" width="800" height="560" /><div><h2>{game.name}</h2><p>{game.tagline}</p><span className="pill pill-play">{game.minPlayers === game.maxPlayers ? game.maxPlayers : `${game.minPlayers}–${game.maxPlayers}`} คน {game.mode === 'turn-based' ? 'ผลัดกันเล่น' : 'เล่นพร้อมกัน'}</span></div></section>}
          <section className="panel start-bar">
            <p>{hint}</p><strong>{room.players.length} / {room.maxPlayers} คน</strong>
            {host
              ? <Button kind="go" disabled={missing > 0 || waiting.length > 0} onClick={() => send('room:start')}>{room.status === 'finished' ? 'เล่นอีกรอบ' : 'เริ่มเกม'}</Button>
              : <Button kind={mine?.ready ? 'plain' : 'go'} onClick={() => send('room:ready', { ready: !mine?.ready })}>{mine?.ready ? 'ยกเลิกพร้อม' : 'พร้อมเล่น'}</Button>}
            <Button kind="quiet" onClick={() => send('room:leave')}>ออกจากห้อง</Button>
          </section>
        </div>
        <Seats room={room} meId={meId} min={game.minPlayers} />
        <section className="panel"><Settings room={room} game={game} host={host} />
          <details className="how"><summary>วิธีเล่น {game.name}</summary><ul>{game.howTo.map((h) => <li key={h}>{h}</li>)}</ul></details>
        </section>
      </div>
      <aside className="room-side">
        <InviteFriends room={room} />
        <Chat lines={roomLines(room.chat)} onSend={say} placeholder="พิมพ์ข้อความ" empty="" />
      </aside>
    </div>
  );
}

function Playing({ room, meId }: { room: RoomView; meId: string }) {
  const Screen = SCREENS[room.gameId];
  const game = useStore((s) => s.game);
  const name = useStore((s) => s.games.find((g) => g.id === room.gameId)?.name);
  const [chat, setChat] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const seen = useRef(room.chat.at(-1)?.id);
  const last = room.chat.findLast((m) => m.userId !== null);
  if (chat) seen.current = last?.id ?? seen.current;
  const unread = !!last && last.id !== seen.current && last.userId !== meId;
  useEffect(() => {
    document.body.classList.add('in-game');
    return () => document.body.classList.remove('in-game');
  }, []);
  return (
    <div className={`playing playing-${room.gameId}`}>
      <div className="stage">
        {Screen && game ? <Screen players={room.players} meId={meId} /> : <p className="splash" role="status">กำลังเตรียมเกม…</p>}
      </div>
      <h1 className="stage-title"><img src={gameArt(room.gameId).image} alt="" width="46" height="34" />{name}</h1>
      <div className="stage-tools">
        <button className="btn btn-plain chat-toggle" onClick={() => setChat(!chat)} aria-expanded={chat}>แชต{unread && <i className="dot" aria-label="มีข้อความใหม่" />}</button>
        <button className="btn btn-plain" onClick={() => setLeaving(true)}>ออก</button>
      </div>
      <aside className={chat ? 'game-chat open' : 'game-chat'}>
        <button className="btn btn-quiet chat-close" onClick={() => setChat(false)}>ปิดแชต</button>
        <Chat lines={roomLines(room.chat)} onSend={say} placeholder="พิมพ์ถึงคนในห้อง" empty="" />
      </aside>
      {leaving && (
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="leave-title">
          <div>
            <h2 id="leave-title">ออกจากเกมนี้ไหม</h2>
            <p>ออกตอนนี้นับเป็นแพ้ และกลับเข้ามาเล่นรอบนี้ต่อไม่ได้</p>
            <Button kind="danger" onClick={() => send('room:leave')}>ออกจากเกม</Button>
            <Button onClick={() => setLeaving(false)}>เล่นต่อ</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function RoomPage({ code }: { code: string }) {
  const room = useStore((s) => s.room);
  const meId = useStore((s) => s.me!.id);
  const [error, setError] = useState('');
  const wasIn = useRef(false);
  const joining = useRef(false);

  useEffect(() => {
    if (room?.code === code) { wasIn.current = true; return; }
    if (room !== null) return;
    if (wasIn.current) { go('/', true); return; }
    if (joining.current) return;
    joining.current = true;
    send('room:join', { code }).catch((err: Error) => setError(err.message));
  }, [room, code]);

  if (room && room.code !== code) {
    return (
      <Empty title={`คุณอยู่ในห้อง ${room.code} อยู่แล้ว`}>
        <Button kind="main" onClick={() => go(`/room/${room.code}`, true)}>กลับห้อง {room.code}</Button>
        <Button onClick={async () => { await send('room:leave'); }}>ออก แล้วเข้าห้อง {code}</Button>
      </Empty>
    );
  }
  if (!room) {
    return error
      ? <Empty title={error}><Button kind="main" onClick={() => go('/', true)}>ไปหน้าเกม</Button></Empty>
      : <p className="splash" role="status">กำลังเข้าห้อง {code}…</p>;
  }
  return room.status === 'playing' ? <Playing room={room} meId={meId} /> : <Lobby room={room} meId={meId} />;
}
