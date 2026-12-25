import { useState, type FormEvent } from 'react';
import { COLOR_COUNT, FACE_COUNT, type PublicUser } from '../../shared/types.ts';
import { api, signedIn } from '../store.ts';
import { usePath } from '../router.ts';
import { Avatar, PLAYER_COLORS } from '../ui/kit.tsx';

/** ทางเดินบนกระดานที่คดเคี้ยวผ่านหน้าแรก มีเพื่อนแปดคนยืนรออยู่ */
function BoardPath() {
  const cells: [number, number][] = [];
  const turns: [number, number, number][] = [[1, 0, 9], [0, 1, 3], [-1, 0, 7], [0, 1, 3], [1, 0, 9]];
  let x = 0, y = 0;
  cells.push([x, y]);
  for (const [dx, dy, n] of turns) for (let i = 0; i < n; i++) cells.push([x += dx, y += dy]);
  const pawns = [2, 6, 10, 14, 18, 22, 26, 30];
  return (
    <svg className="board-path" viewBox="-46 -60 1150 700" aria-hidden="true">
      {cells.map(([cx, cy], i) => (
        <rect key={i} x={cx * 92 - 42} y={cy * 92 - 42} width="84" height="84" rx="18"
          fill={i % 4 === 2 ? PLAYER_COLORS[Math.floor(i / 4) % 8] : '#fff'} opacity={i % 4 === 2 ? 1 : 0.94} />
      ))}
      {pawns.map((at, i) => {
        const [cx, cy] = cells[at];
        return (
          <g key={at} transform={`translate(${cx * 92} ${cy * 92 - 22})`}>
            <g className="hop" style={{ animationDelay: `${i * 0.45}s` }}>
              <path d="M-27 46q5-30 14-38h26q9 8 14 38-27 11-54 0z" fill={PLAYER_COLORS[i]} />
              <g transform="translate(-29 -44) scale(1.2)"><Avatar avatar={{ face: i % FACE_COUNT, color: i }} size={48} /></g>
            </g>
          </g>
        );
      })}
    </svg>
  );
}

export function Landing() {
  const path = usePath();
  const invited = path.startsWith('/room/');
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [avatar] = useState(() => ({ face: Math.floor(Math.random() * FACE_COUNT), color: Math.floor(Math.random() * COLOR_COUNT) }));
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
      <div className="landing-art"><BoardPath /></div>
      <div className="landing-copy">
        <p className="landing-name"><img src="/icon.svg" alt="" width="44" height="44" />Lenkabphuean</p>
        <h1>เล่นกับเพื่อน<br />อยู่ไกลก็นั่งวงเดียวกัน</h1>
        <p>เปิดห้อง ส่งรหัสให้เพื่อน แล้วเล่น Ludo, Quiz Battle หรือ Mini Racing ด้วยกันได้ 2–8 คน</p>
      </div>
      <form className="sign" onSubmit={submit}>
        <h2>{mode === 'register' ? 'สร้างบัญชีแล้วเริ่มเล่น' : 'เข้าสู่ระบบ'}</h2>
        {invited && <p className="sign-note">เพื่อนชวนคุณเข้าห้อง <b>{path.split('/')[2]?.toUpperCase()}</b> เข้าสู่ระบบแล้วจะพาไปที่ห้องทันที</p>}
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
        <button className="btn btn-main btn-big" type="submit" disabled={busy}>{mode === 'register' ? 'สร้างบัญชี' : 'เข้าสู่ระบบ'}</button>
        <button className="btn btn-quiet" type="button" onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setError(''); }}>
          {mode === 'register' ? 'มีบัญชีแล้ว เข้าสู่ระบบ' : 'ยังไม่มีบัญชี สร้างบัญชี'}
        </button>
      </form>
    </div>
  );
}
