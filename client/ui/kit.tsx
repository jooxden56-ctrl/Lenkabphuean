import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import type { Avatar as AvatarData, ChatMessage } from '../../shared/types.ts';
import { go } from '../router.ts';
import { getState, report, serverNow } from '../store.ts';

export const PLAYER_COLORS = ['#FF5B5B', '#2F7BFF', '#17B26A', '#FFC928', '#9B5CFF', '#FF8A1F', '#12BFD6', '#FF6FB5'];
export const PLAYER_COLOR_NAMES = ['แดง', 'น้ำเงิน', 'เขียว', 'เหลือง', 'ม่วง', 'ส้ม', 'ฟ้า', 'ชมพู'];
const INK = '#1B1650';

const FACES: ReactNode[] = [
  <><circle cx="17" cy="21" r="2.6" /><circle cx="31" cy="21" r="2.6" /><path d="M16 29q8 8 16 0" className="line" /></>,
  <><path d="M13 21q4-5 8 0M27 21q4-5 8 0" className="line" /><path d="M16 28h16q-1 9-8 9t-8-9z" /></>,
  <><circle cx="17" cy="21" r="2.6" /><path d="M27 21h8" className="line" /><path d="M18 31q7 4 13-2" className="line" /></>,
  <><circle cx="17" cy="21" r="5" fill="#fff" /><circle cx="31" cy="21" r="5" fill="#fff" /><circle cx="18" cy="22" r="2.4" /><circle cx="30" cy="22" r="2.4" /><circle cx="24" cy="33" r="3" /></>,
  <><path d="M12 17h24l-2 8h-8l-2-4-2 4h-8z" /><path d="M18 32h12" className="line" /></>,
  <><circle cx="17" cy="20" r="2.6" /><circle cx="31" cy="20" r="2.6" /><path d="M15 28q9 6 18 0" className="line" /><path d="M23 31h7v4q-3.5 4-7 0z" fill="#fff" /></>,
];
export function Avatar({ avatar, size = 40, color }: { avatar: AvatarData; size?: number; color?: number }) {
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="23" fill={PLAYER_COLORS[color ?? avatar.color]} />
      <g fill={INK}>{FACES[avatar.face]}</g>
    </svg>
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
  onClick?: () => unknown; children: ReactNode; kind?: 'main' | 'plain' | 'quiet' | 'danger';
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

export interface Line { id: string; mine: boolean; name: string; text: string; at: number; system?: boolean }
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
          : <div key={l.id} className={l.mine ? 'chat-line mine' : 'chat-line'}>{!l.mine && <b>{l.name}</b>}<span>{l.text}</span></div>)}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder={placeholder} aria-label={placeholder} enterKeyHint="send" />
        <button className="btn btn-main" type="submit">ส่ง</button>
      </form>
    </div>
  );
}
export const roomLines = (chat: ChatMessage[]): Line[] => chat.map((m) => ({
  id: m.id, mine: m.userId === getState().me?.id, name: m.name, text: m.text, at: m.at, system: m.userId === null,
}));

export const ago = (iso: string) => {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'เมื่อครู่';
  if (min < 60) return `${min} นาทีก่อน`;
  if (min < 1440) return `${Math.round(min / 60)} ชั่วโมงก่อน`;
  return new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
};
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');
