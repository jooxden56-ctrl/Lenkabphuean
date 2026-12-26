import { useEffect, useState, type FormEvent } from 'react';
import { COLOR_COUNT, FACE_COUNT, levelOf, xpForLevel, type PlayerStats, type PublicUser } from '../../shared/types.ts';
import { api, report, setState, signedOut, toast, useStore } from '../store.ts';
import { go } from '../router.ts';
import { AVATAR_NAMES, Avatar, Button, Empty, PLAYER_COLORS, PLAYER_COLOR_NAMES } from '../ui/kit.tsx';
import { gameArt } from '../ui/art.tsx';
import { SOLO } from '../../shared/solo/index.ts';

function Editor({ me }: { me: PublicUser }) {
  const [name, setName] = useState(me.displayName);
  const [avatar, setAvatar] = useState(me.avatar);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setState({ me: await api<PublicUser>('PATCH', '/me', { displayName: name, avatar }) });
      toast('บันทึกแล้ว');
    } catch (err) { report(err); }
  };
  return (
    <form className="editor" onSubmit={save}>
      <h2>แต่งตัวละคร</h2>
      <div className="editor-preview"><Avatar avatar={avatar} size={112} /></div>
      <fieldset><legend>ตัวละคร</legend>
        {Array.from({ length: FACE_COUNT }, (_, face) => (
          <button type="button" key={face} aria-pressed={avatar.face === face} aria-label={AVATAR_NAMES[face]} onClick={() => setAvatar({ ...avatar, face })}><Avatar avatar={{ ...avatar, face }} size={58} /></button>
        ))}
      </fieldset>
      <fieldset><legend>สี</legend>
        {Array.from({ length: COLOR_COUNT }, (_, color) => (
          <button type="button" key={color} aria-pressed={avatar.color === color} aria-label={`สี${PLAYER_COLOR_NAMES[color]}`} onClick={() => setAvatar({ ...avatar, color })}><i style={{ background: PLAYER_COLORS[color] }} /></button>
        ))}
      </fieldset>
      <label>ชื่อที่เพื่อนเห็น<input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={24} required /></label>
      <button className="btn btn-main" type="submit">บันทึก</button>
      <Button kind="quiet" onClick={async () => { await api('POST', '/auth/logout'); signedOut(); go('/'); }}>ออกจากระบบ</Button>
    </form>
  );
}

export function ProfilePage({ username }: { username: string }) {
  const me = useStore((s) => s.me!);
  const games = useStore((s) => s.games);
  const [data, setData] = useState<{ user: PublicUser; stats: PlayerStats[]; solo: Record<string, number> } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api<{ user: PublicUser; stats: PlayerStats[]; solo: Record<string, number> }>('GET', `/users/${encodeURIComponent(username)}`).then(setData).catch((e: Error) => setError(e.message)); }, [username]);
  if (error) return <Empty title={error} />;
  if (!data) return null;
  const mine = data.user.id === me.id;
  const user = mine ? me : data.user;
  const level = levelOf(user.xp), from = xpForLevel(level), to = xpForLevel(level + 1);
  return (
    <div className="page profile">
      <div>
        <header className="profile-head" >
          <div className="profile-face"><Avatar avatar={user.avatar} size={120} /></div>
          <div><h1>{user.displayName}</h1><p>@{user.username}</p></div>
        </header>
        <div className="level"><b>เลเวล {level}</b><progress value={user.xp - from} max={to - from} /><span>อีก {to - user.xp} XP ถึงเลเวล {level + 1}</span></div>
        <ul className="stats">
          {games.map((g) => {
            const s = data.stats.find((x) => x.gameId === g.id);
            return (
              <li key={g.id}><i style={{ background: gameArt(g.id).color }} /><b>{g.name}</b>
                {s ? <><span>เรตติ้ง <b>{s.rating}</b></span><span>ชนะ {s.wins} จาก {s.played} เกม</span></> : <span className="muted">ยังไม่เคยเล่น</span>}
              </li>
            );
          })}
          {SOLO.map((g) => <li key={g.id}><i style={{ background: gameArt(g.id).color }} /><b>{g.name}</b>{data.solo[g.id] ? <span>สูงสุด <b>{data.solo[g.id].toLocaleString('en-US')}</b></span> : <span className="muted">ยังไม่เคยเล่น</span>}</li>)}
        </ul>
        {!mine && <Button kind="main" onClick={async () => { await api('POST', '/friends', { username: user.username }); toast('ส่งคำขอเป็นเพื่อนแล้ว'); }}>ขอเป็นเพื่อน</Button>}
      </div>
      {mine && <Editor me={me} />}
    </div>
  );
}
