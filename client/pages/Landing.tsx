import { useEffect, useState, type FormEvent } from 'react';
import { COLOR_COUNT, FACE_COUNT, type MeUser } from '../../shared/types.ts';
import { api, signedIn } from '../store.ts';
import { usePath } from '../router.ts';
import { Avatar, AVATAR_NAMES } from '../ui/kit.tsx';
import { Hero } from './Home.tsx';
import { SOLO, type Challenge } from '../../shared/solo/index.ts';

export function Landing() {
  const path = usePath();
  const invited = path.startsWith('/room/');
  const [mode, setMode] = useState<'register' | 'login' | 'recover'>('register');
  const [code, setCode] = useState('');
  const [dare, setDare] = useState<Challenge | null>(null);
  const dareCode = path.startsWith('/c/') ? path.split('/')[2] : '';
  useEffect(() => { if (dareCode) api<Challenge>('GET', `/challenges/${encodeURIComponent(dareCode)}`).then(setDare).catch(() => {}); }, [dareCode]);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [avatar, setAvatar] = useState(() => ({ face: Math.floor(Math.random() * FACE_COUNT), color: Math.floor(Math.random() * COLOR_COUNT) }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      signedIn(await api<MeUser>('POST', `/auth/${mode}`, mode === 'register' ? { username, displayName, password, avatar } : { username, password, code: mode === 'recover' ? code : undefined }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="landing">
      <Hero wide="/art/hero-l.webp"><p>เปิดห้อง ส่งรหัสให้เพื่อน แล้วเล่นด้วยกันได้ 2–8 คน ทั้งมือถือ แท็บเล็ต และคอมพิวเตอร์</p></Hero>
      <form className="sign" onSubmit={submit}>
        <h2>{mode === 'register' ? 'สร้างบัญชีแล้วเริ่มเล่น' : mode === 'login' ? 'เข้าสู่ระบบ' : 'ตั้งรหัสผ่านใหม่'}</h2>
        {dare && <p className="sign-note dare-note"><Avatar avatar={dare.user.avatar} frame={dare.user.look.frame} size={52} /><span><b>{dare.user.displayName}</b> ท้าคุณเล่น{SOLO.find((g) => g.id === dare.gameId)?.name} ทำไว้ <b>{dare.score.toLocaleString('en-US')}</b> แต้ม เข้าสู่ระบบแล้วเล่นด่านเดียวกันได้ทันที</span></p>}
        {invited && <p className="sign-note">เพื่อนชวนคุณเข้าห้อง <b>{path.split('/')[2]?.toUpperCase()}</b> เข้าสู่ระบบแล้วจะพาไปที่ห้องทันที</p>}
        {mode === 'register' && (
          <fieldset className="pick-avatar"><legend>เลือกตัวละคร</legend>
            {Array.from({ length: FACE_COUNT }, (_, face) => (
              <button type="button" key={face} aria-pressed={avatar.face === face} aria-label={AVATAR_NAMES[face]} onClick={() => setAvatar({ ...avatar, face })}><Avatar avatar={{ ...avatar, face }} size={48} /></button>
            ))}
          </fieldset>
        )}
        {mode === 'register' && (
          <label>ชื่อที่เพื่อนเห็น
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={24} required minLength={2} autoComplete="nickname" />
          </label>
        )}
        <label>ชื่อผู้ใช้
          <input value={username} onChange={(e) => setUsername(e.target.value)} maxLength={20} required autoComplete="username" autoCapitalize="none" spellCheck={false} aria-describedby="username-hint" />
          {mode === 'register' && <small id="username-hint">ภาษาอังกฤษ ตัวเลข หรือ _ ยาว 3–20 ตัว</small>}
        </label>
        {mode === 'recover' && (
          <label>รหัสกู้บัญชี
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required maxLength={24} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX" />
            <small>รหัส 16 ตัวที่ได้ตอนสมัคร</small>
          </label>
        )}
        <label>{mode === 'recover' ? 'รหัสผ่านใหม่' : 'รหัสผ่าน'}
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'login' ? 1 : 8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          {mode !== 'login' && <small>อย่างน้อย 8 ตัว</small>}
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-go btn-big" type="submit" disabled={busy}>{mode === 'register' ? 'สร้างบัญชี' : mode === 'login' ? 'เข้าสู่ระบบ' : 'ตั้งรหัสผ่านใหม่'}</button>
        <button className="btn btn-quiet" type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
          {mode === 'register' ? 'มีบัญชีแล้ว เข้าสู่ระบบ' : mode === 'login' ? 'ยังไม่มีบัญชี สร้างบัญชี' : 'กลับไปเข้าสู่ระบบ'}
        </button>
        {mode === 'login' && <button className="btn btn-quiet" type="button" onClick={() => { setMode('recover'); setPassword(''); setError(''); }}>ลืมรหัสผ่าน</button>}
      </form>
    </div>
  );
}
