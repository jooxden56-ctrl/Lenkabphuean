import { useState, type FormEvent } from 'react';
import { COLOR_COUNT, FACE_COUNT, type PublicUser } from '../../shared/types.ts';
import { api, signedIn } from '../store.ts';
import { usePath } from '../router.ts';
import { Avatar, AVATAR_NAMES } from '../ui/kit.tsx';
import { Hero } from './Home.tsx';

export function Landing() {
  const path = usePath();
  const invited = path.startsWith('/room/');
  const [mode, setMode] = useState<'register' | 'login'>('register');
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
      signedIn(await api<PublicUser>('POST', `/auth/${mode}`, mode === 'register' ? { username, displayName, password, avatar } : { username, password }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="landing">
      <Hero wide="/art/hero-l.webp"><p>เปิดห้อง ส่งรหัสให้เพื่อน แล้วเล่นด้วยกันได้ 2–8 คน ทั้งมือถือ แท็บเล็ต และคอมพิวเตอร์</p></Hero>
      <form className="sign" onSubmit={submit}>
        <h2>{mode === 'register' ? 'สร้างบัญชีแล้วเริ่มเล่น' : 'เข้าสู่ระบบ'}</h2>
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
        <label>รหัสผ่าน
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
          {mode === 'register' && <small>อย่างน้อย 8 ตัว จดไว้ด้วย ตอนนี้ยังไม่มีระบบกู้รหัสผ่าน</small>}
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-go btn-big" type="submit" disabled={busy}>{mode === 'register' ? 'สร้างบัญชี' : 'เข้าสู่ระบบ'}</button>
        <button className="btn btn-quiet" type="button" onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setError(''); }}>
          {mode === 'register' ? 'มีบัญชีแล้ว เข้าสู่ระบบ' : 'ยังไม่มีบัญชี สร้างบัญชี'}
        </button>
      </form>
    </div>
  );
}
