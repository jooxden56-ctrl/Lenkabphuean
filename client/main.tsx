import { useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { boot, send, setState, useStore } from './store.ts';
import { go, usePath } from './router.ts';
import { Avatar, Button, Link } from './ui/kit.tsx';
import { Landing } from './pages/Landing.tsx';
import { Home } from './pages/Home.tsx';
import { RoomPage } from './pages/Room.tsx';
import { FriendsPage } from './pages/Friends.tsx';
import { LeaderboardPage } from './pages/Leaderboard.tsx';
import { HistoryPage } from './pages/History.tsx';
import { ProfilePage } from './pages/Profile.tsx';

const NAV = [
  { to: '/', label: 'เกม', icon: <path d="M7 8h10a5 5 0 0 1 4.9 6l-.6 3a2.5 2.5 0 0 1-4.4 1L15 16H9l-1.9 2a2.5 2.5 0 0 1-4.4-1l-.6-3A5 5 0 0 1 7 8zM8 10.5v3M6.5 12h3M15.5 11h.01M17.5 13h.01" /> },
  { to: '/friends', label: 'เพื่อน', icon: <path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6zM16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2.2.7 3.5 2.5 3.5 5.5" /> },
  { to: '/leaderboard', label: 'อันดับ', icon: <path d="M9 20V6h6v14M3 20v-9h6v9M15 20v-6h6v6z" /> },
  { to: '/history', label: 'ประวัติ', icon: <path d="M12 21a9 9 0 1 0-8.5-6M3 20v-5h5M12 7.5V12l3 2" /> },
];

function Shell({ children }: { children: ReactNode }) {
  const path = usePath();
  const me = useStore((s) => s.me)!;
  const online = useStore((s) => s.online);
  const room = useStore((s) => s.room);
  const attention = useStore((s) => s.friends.reduce((n, f) => n + f.unread + (f.status === 'incoming' ? 1 : 0), 0));
  const links = NAV.map((n) => (
    <Link key={n.to} to={n.to} className={path === n.to || (n.to !== '/' && path.startsWith(n.to)) ? 'nav-link on' : 'nav-link'}>
      <svg viewBox="0 0 24 24" aria-hidden="true">{n.icon}</svg>
      <span>{n.label}</span>
      {n.to === '/friends' && attention > 0 && <i className="dot">{attention}</i>}
    </Link>
  ));
  return (
    <div className="shell">
      <header className="top">
        <Link to="/" className="logo" label="Lenkabphuean หน้าแรก"><img src="/icon.svg" alt="" width="36" height="36" /><b>Lenkabphuean</b></Link>
        <nav className="nav" aria-label="เมนูหลัก">{links}</nav>
        <Link to={`/u/${me.username}`} className="me" label="โปรไฟล์ของฉัน"><span>{me.displayName}</span><Avatar avatar={me.avatar} size={40} /></Link>
      </header>
      {!online && <p className="offline" role="status">กำลังเชื่อมต่อเซิร์ฟเวอร์อีกครั้ง…</p>}
      {room && !path.startsWith('/room/') && (
        <div className="return"><span>คุณยังอยู่ในห้อง <b>{room.code}</b></span><Button kind="main" onClick={() => go(`/room/${room.code}`)}>กลับเข้าห้อง</Button></div>
      )}
      <main>{children}</main>
    </div>
  );
}

function Overlays() {
  const toast = useStore((s) => s.toast);
  const invites = useStore((s) => s.invites);
  const games = useStore((s) => s.games);
  const room = useStore((s) => s.room);
  const drop = (code: string) => setState({ invites: invites.filter((i) => i.code !== code) });
  const accept = async (code: string) => {
    if (room && room.code !== code) await send('room:leave');
    await send('room:join', { code });
    drop(code);
    go(`/room/${code}`);
  };
  return (
    <div className="overlays" aria-live="polite">
      {invites.map((i) => (
        <div className="invite" key={i.code}>
          <Avatar avatar={i.from.avatar} size={44} />
          <p><b>{i.from.displayName}</b> ชวนเล่น {games.find((g) => g.id === i.gameId)?.name}</p>
          <div><Button kind="main" onClick={() => accept(i.code)}>เข้าร่วม</Button><Button kind="quiet" onClick={() => drop(i.code)}>ไม่ใช่ตอนนี้</Button></div>
        </div>
      ))}
      {toast && <div key={toast.id} className={`toast ${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>{toast.text}</div>}
    </div>
  );
}

function App() {
  const path = usePath();
  const ready = useStore((s) => s.ready);
  const me = useStore((s) => s.me);
  const loadError = useStore((s) => s.loadError);
  useEffect(() => { void boot(); }, []);
  if (loadError && !ready) return <div className="splash"><strong>เปิดเว็บไม่สำเร็จ</strong><p>{loadError}</p><Button kind="main" onClick={boot}>ลองใหม่</Button></div>;
  if (!ready) return <div className="splash" role="status"><img src="/icon.svg" alt="" width="72" height="72" /><p>กำลังโหลด…</p></div>;
  if (!me) return <Landing />;
  const [, page, arg] = path.split('/');
  const roomCode = page === 'room' && arg ? decodeURIComponent(arg).toUpperCase() : null;
  return (
    <Shell>
      {page === '' ? <Home />
        : roomCode ? <RoomPage key={roomCode} code={roomCode} />
        : page === 'friends' ? <FriendsPage openId={arg} />
        : page === 'leaderboard' ? <LeaderboardPage />
        : page === 'history' ? <HistoryPage />
        : page === 'u' && arg ? <ProfilePage key={arg} username={decodeURIComponent(arg)} />
        : <div className="splash"><strong>ไม่พบหน้านี้</strong><Link to="/" className="btn btn-main">ไปหน้าเกม</Link></div>}
    </Shell>
  );
}

createRoot(document.getElementById('root')!).render(<><App /><Overlays /></>);
