import { useEffect, useState, type FormEvent } from 'react';
import { COLOR_COUNT, FACE_COUNT, levelOf, xpForLevel, type MeUser, type PlayerStats, type PublicUser } from '../../shared/types.ts';
import { api, loadBlocks, report, setState, signedOut, toast, useStore } from '../store.ts';
import { go } from '../router.ts';
import { AVATAR_NAMES, Avatar, Button, Empty, PLAYER_COLORS, PLAYER_COLOR_NAMES } from '../ui/kit.tsx';
import { Medal, gameArt } from '../ui/art.tsx';
import { ACHIEVEMENTS } from '../../shared/rewards.ts';
import { AppSettings, stopPush } from '../ui/app.tsx';
import { SOLO } from '../../shared/solo/index.ts';

function Editor({ me }: { me: MeUser }) {
  const [name, setName] = useState(me.displayName);
  const [avatar, setAvatar] = useState(me.avatar);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setState({ me: await api<MeUser>('PATCH', '/me', { displayName: name, avatar }) });
      toast('บันทึกแล้ว');
    } catch (err) { report(err); }
  };
  return (
    <form className="editor" onSubmit={save}>
      <h2>แต่งตัวละคร</h2>
      <div className="editor-preview"><Avatar avatar={avatar} frame={me.look.frame} size={112} /></div>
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
      <Button kind="quiet" onClick={async () => { await stopPush(); await api('POST', '/auth/logout'); signedOut(); go('/'); }}>ออกจากระบบ</Button>
    </form>
  );
}

function Security({ me }: { me: MeUser }) {
  const [password, setPassword] = useState('');
  const [next, setNext] = useState('');
  const change = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api('POST', '/me/password', { password, next });
      setPassword(''); setNext('');
      toast('เปลี่ยนรหัสผ่านแล้ว เครื่องอื่นต้องเข้าสู่ระบบใหม่');
    } catch (err) { report(err); }
  };
  return (
    <section className="editor">
      <h2>ความปลอดภัย</h2>
      <form className="stack" onSubmit={change}>
        <input type="text" value={me.username} autoComplete="username" readOnly hidden />
        <label>รหัสผ่านปัจจุบัน<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></label>
        <label>รหัสผ่านใหม่<input type="password" value={next} onChange={(e) => setNext(e.target.value)} minLength={8} autoComplete="new-password" /><small>อย่างน้อย 8 ตัว เว้นว่างได้ถ้าต้องการแค่รหัสกู้</small></label>
        <button className="btn btn-main" type="submit" disabled={!password || next.length < 8}>เปลี่ยนรหัสผ่าน</button>
      </form>
      <p className="muted">{me.hasRecovery ? 'มีรหัสกู้บัญชีแล้ว ถ้าทำหายสร้างใหม่ได้ รหัสเก่าจะใช้ไม่ได้อีก' : 'ยังไม่มีรหัสกู้บัญชี ถ้าลืมรหัสผ่านจะเข้าบัญชีไม่ได้'}</p>
      <Button kind={me.hasRecovery ? 'plain' : 'go'} disabled={!password} onClick={async () => {
        const { recoveryCode } = await api<{ recoveryCode: string }>('POST', '/me/recovery', { password });
        setPassword('');
        setState({ recoveryCode, me: { ...me, hasRecovery: true } });
      }}>{me.hasRecovery ? 'สร้างรหัสกู้ใหม่' : 'สร้างรหัสกู้บัญชี'}</Button>
      {!password && <p className="muted">ใส่รหัสผ่านปัจจุบันก่อนจึงสร้างรหัสกู้ได้</p>}
    </section>
  );
}

function Blocked() {
  const blocks = useStore((s) => s.blocks);
  const [list, setList] = useState<PublicUser[]>([]);
  useEffect(() => { api<PublicUser[]>('GET', '/blocks').then(setList).catch(report); }, [blocks.length]);
  if (!list.length) return null;
  return (
    <section className="editor"><h2>คนที่บล็อกไว้</h2>
      {list.map((u) => <div className="friend" key={u.id}><Avatar avatar={u.avatar} size={40} /><div><b>{u.displayName}</b><span>@{u.username}</span></div><Button onClick={async () => { await api('DELETE', `/blocks/${u.id}`); await loadBlocks(); }}>เลิกบล็อก</Button></div>)}
    </section>
  );
}

type ProfileData = { user: PublicUser; stats: PlayerStats[]; solo: Record<string, number>; achievements: string[] };
export function ProfilePage({ username }: { username: string }) {
  const me = useStore((s) => s.me!);
  const games = useStore((s) => s.games);
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api<ProfileData>('GET', `/users/${encodeURIComponent(username)}`).then(setData).catch((e: Error) => setError(e.message)); }, [username]);
  if (error) return <Empty title={error} />;
  if (!data) return null;
  const mine = data.user.id === me.id;
  const user = mine ? me : data.user;
  const level = levelOf(user.xp), from = xpForLevel(level), to = xpForLevel(level + 1);
  return (
    <div className="page profile">
      <div>
        <header className="profile-head" >
          <div className="profile-face"><Avatar avatar={user.avatar} frame={user.look.frame} size={120} /></div>
          <div><h1>{user.displayName}</h1><p>@{user.username}</p></div>
          {!mine && <Button kind="main" onClick={() => setState({ person: user })}>เมนูผู้เล่น</Button>}
        </header>
        <div className="level"><b>เลเวล {level}</b><progress value={user.xp - from} max={to - from} /><span>อีก {to - user.xp} XP ถึงเลเวล {level + 1}</span></div>
        <section className="medals">
          <h2>เหรียญตรา <small>{data.achievements.length} จาก {ACHIEVEMENTS.length}</small></h2>
          <ul>{[...ACHIEVEMENTS].sort((a, b) => Number(data.achievements.includes(b.id)) - Number(data.achievements.includes(a.id))).map((a) => {
            const got = data.achievements.includes(a.id);
            return <li key={a.id} className={got ? 'got' : ''}><Medal icon={a.icon} tier={a.tier} got={got} /><b>{a.name}</b><span>{a.text}</span></li>;
          })}</ul>
        </section>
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
      </div>
      {mine && <div className="stack"><Editor me={me} /><AppSettings /><Security me={me} /><Blocked /></div>}
    </div>
  );
}
