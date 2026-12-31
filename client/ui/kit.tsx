import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import type { Avatar as AvatarData, RoomView } from '../../shared/types.ts';
import { go } from '../router.ts';
import { Frame } from './art.tsx';
import { getState, report, serverNow, setState } from '../store.ts';

export const PLAYER_COLORS = ['#FF5B5B', '#2F7BFF', '#17B26A', '#FFC928', '#9B5CFF', '#FF8A1F', '#12BFD6', '#FF6FB5'];
export const PLAYER_COLOR_NAMES = ['แดง', 'น้ำเงิน', 'เขียว', 'เหลือง', 'ม่วง', 'ส้ม', 'ฟ้า', 'ชมพู'];
export const AVATAR_NAMES = ['ต้นกล้า', 'มะนาว', 'พาย', 'ลูกพีช', 'ส้มโอ', 'บี๊บ'];
export function Avatar({ avatar, size = 40, color, frame }: { avatar: AvatarData; size?: number; color?: number; frame?: string }) {
  return (
    <span className={frame ? 'avatar framed' : 'avatar'} style={{ width: size, height: size, '--c': PLAYER_COLORS[color ?? avatar.color] } as React.CSSProperties}>
      <img src={`/art/av${avatar.face}.webp`} alt="" width={size} height={size} draggable={false} />
      {frame && <Frame id={frame} />}
    </span>
  );
}

export function Link({ to, className, children, label }: { to: string; className?: string; children: ReactNode; label?: string }) {
  const click = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    go(to);
  };
  return <a href={to} className={className} onClick={click} aria-label={label}>{children}</a>;
}

/** ปุ่มที่รอผลของงานเบื้องหลัง กันกดซ้ำ และแจ้งข้อผิดพลาดให้ */
export function Button({ onClick, children, kind = 'plain', disabled, label, type = 'button' }: {
  onClick?: () => unknown; children: ReactNode; kind?: 'main' | 'go' | 'play' | 'plain' | 'quiet' | 'danger';
  disabled?: boolean; label?: string; type?: 'button' | 'submit';
}) {
  const [busy, setBusy] = useState(false);
  const click = async () => {
    if (!onClick) return;
    setBusy(true);
    try { await onClick(); } catch (err) { report(err); } finally { setBusy(false); }
  };
  return (
    <button type={type} className={`btn btn-${kind}`} disabled={disabled || busy} aria-label={label} onClick={onClick && click}>
      {children}
    </button>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children && <p>{children}</p>}</div>;
}

/** นาฬิกาเดินทุก ๆ ms มิลลิวินาทีตามเวลาเซิร์ฟเวอร์ */
export function useClock(ms: number, running = true) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!running) return;
    setNow(serverNow());
    const t = setInterval(() => setNow(serverNow()), ms);
    return () => clearInterval(t);
  }, [ms, running]);
  return now;
}

export interface Line { id: string; mine: boolean; name: string; text: string; at: number; system?: boolean; onName?: () => void }
export function Chat({ lines, onSend, placeholder, empty }: {
  lines: Line[]; onSend: (text: string) => Promise<unknown>; placeholder: string; empty: string;
}) {
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const last = lines.at(-1)?.id;
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [last]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    setText('');
    try { await onSend(clean); } catch (err) { setText(clean); report(err); }
  };
  return (
    <div className="chat">
      <div className="chat-lines" ref={list} role="log" aria-live="polite">
        {!lines.length && <p className="chat-empty">{empty}</p>}
        {lines.map((l) => l.system
          ? <p key={l.id} className="chat-system">{l.text}</p>
          : <div key={l.id} className={l.mine ? 'chat-line mine' : 'chat-line'}>{!l.mine && (l.onName ? <button className="chat-name" onClick={l.onName}>{l.name}</button> : <b>{l.name}</b>)}<span>{l.text}</span></div>)}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder={placeholder} aria-label={placeholder} enterKeyHint="send" />
        <button className="btn btn-main" type="submit">ส่ง</button>
      </form>
    </div>
  );
}
/** ข้อความในห้อง ซ่อนของคนที่บล็อกไว้ แตะชื่อเพื่อเปิดเมนูผู้เล่น */
export const roomLines = (room: RoomView, blocks: string[]): Line[] => room.chat.filter((m) => m.userId === null || !blocks.includes(m.userId)).map((m) => {
  const who = [...room.players, ...room.resultPlayers].find((p) => p.user.id === m.userId)?.user;
  return { id: m.id, mine: m.userId === getState().me?.id, name: m.name, text: m.text, at: m.at, system: m.userId === null, onName: who && !who.bot ? () => setState({ person: who }) : undefined };
});

export function Modal({ title, onClose, children }: { title: string; onClose?: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose?.(); };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); before?.focus?.(); };
  }, []);
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={box} tabIndex={-1}><h2>{title}</h2>{children}</div>
    </div>
  );
}
export const Coins = ({ n }: { n: number }) => <span className="coins"><img src="/art/coin.svg" alt="เหรียญ" width="20" height="20" />{n.toLocaleString('en-US')}</span>;

export const ago = (iso: string) => {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'เมื่อครู่';
  if (min < 60) return `${min} นาทีก่อน`;
  if (min < 1440) return `${Math.round(min / 60)} ชั่วโมงก่อน`;
  return new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
};
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');
