import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { HOS_THEMES, isKing, legalMoves, sideOf, type HosView, type Side } from '../../shared/hos.ts';
import { report, send, useStore } from '../store.ts';
import { Avatar, Button, PLAYER_COLORS, useClock } from '../ui/kit.tsx';
import { isMuted, setMuted, tone } from '../ui/sound.ts';
import { HosScene, type HosSound } from '../gl/hosScene.ts';
import { useScene } from './useScene.ts';
import type { GameProps } from '../pages/Room.tsx';

const REASON = { taken: 'กินหมดกระดาน', stuck: 'อีกฝ่ายไม่มีตาเดิน', agreed: 'ตกลงเสมอกัน', repeat: 'ตำแหน่งซ้ำครบสามครั้ง', quiet: 'เดินวนครบกำหนด' };
/** สีหมากของแต่ละชุด [ฝ่ายแรก, ฝ่ายหลัง] */
const INK = { royal: ['#D9283F', '#FFF1D6'], cafe: ['#E63340', '#F4F0E2'], himmapan: ['#FF7A2E', '#35D0EA'] };

function playSound(s: HosSound) {
  if (s === 'slide') tone(320, 0, 0.12, 0.05, 'triangle', 0.8);
  if (s === 'land') { tone(190, 0, 0.12, 0.3, 'triangle', 0.55); tone(1250, 0, 0.05, 0.05, 'square', 0.6); }
  if (s === 'take') { tone(520, 0, 0.16, 0.14, 'triangle', 0.5); tone(140, 0.02, 0.22, 0.25, 'sine', 0.5); }
  if (s === 'crown') [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.55, 0.12, 'triangle'));
  // ทำนองห้าเสียงแบบระนาด
  if (s === 'win') [392, 440, 523, 587, 659, 784, 880, 1047].forEach((f, i) => { tone(f, i * 0.1, 0.4, 0.13, 'triangle'); tone(f * 2, i * 0.1, 0.18, 0.04); });
}

export function HosGame({ players, meId }: GameProps) {
  const view = useStore((s) => s.game!.view) as HosView;
  const me = view.players.findIndex((p) => p.id === meId);
  const now = useClock(200);
  const { canvas, scene, life, failed } = useScene((el) => new HosScene(el, view.theme, view.players.map((p) => players.find((x) => x.user.id === p.id)?.user.look.hos), playSound));
  const [selected, setSelected] = useState<number | null>(null);
  const [mute, setMute] = useState(isMuted);
  const [intro, setIntro] = useState(true);
  const [outcome, setOutcome] = useState(false);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const myTurn = view.phase === 'play' && view.turn === me;
  const moves = myTurn ? legalMoves(view.board, view.turn, view.chain) : [];
  const movable = [...new Set(moves.map((m) => m.from))];
  const must = moves.some((m) => m.captured !== null);
  const targets = moves.filter((m) => m.from === selected).map((m) => m.to);
  const person = (i: number) => players.find((p) => p.user.id === view.players[i].id);
  const name = (i: number) => (i === me ? 'คุณ' : person(i)?.user.displayName ?? 'คู่แข่ง');

  useEffect(() => { scene.current?.setView(view, me); }, [view, life]);
  // ต้องกินต่อ หรือมีตัวเดียวที่เดินได้ เลือกให้เลย
  useEffect(() => { setSelected(movable.length === 1 ? movable[0] : null); }, [view.last?.seq, view.turn, view.phase, me]);
  useEffect(() => { if (scene.current) { scene.current.selected = selected; scene.current.hover = null; } }, [selected, life]);
  useEffect(() => { const t = setTimeout(() => setIntro(false), 2400); return () => clearTimeout(t); }, []);
  useEffect(() => {
    if (view.phase === 'play') return;
    const t = setTimeout(() => setOutcome(true), 1500);
    return () => clearTimeout(t);
  }, [view.phase]);

  const act = (action: object) => send('game:action', { action }).catch(report);
  const go = (to: number) => { const from = selected; setSelected(null); act({ type: 'move', from, to }); };
  const spot = (e: PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return scene.current?.pick(e.clientX - box.left, e.clientY - box.top, [...targets, ...movable]) ?? null;
  };
  const down = (e: PointerEvent) => {
    press.current = { x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const p = press.current;
    if (p) {
      if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8) return;
      p.moved = true;
      scene.current?.orbit(e.clientX - p.x, e.clientY - p.y);
      p.x = e.clientX;
      p.y = e.clientY;
    } else if (e.pointerType === 'mouse' && scene.current) scene.current.hover = myTurn ? spot(e) : null;
  };
  const up = (e: PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p || p.moved || !myTurn) return;
    const cell = spot(e);
    if (cell !== null && targets.includes(cell)) return go(cell);
    setSelected(cell === selected && movable.length > 1 ? null : cell ?? (movable.length === 1 ? movable[0] : null));
  };

  if (failed) return <p className="splash">เบราว์เซอร์นี้เปิดกราฟิก 3 มิติไม่ได้ ลองอัปเดตเบราว์เซอร์หรือใช้เครื่องอื่น</p>;
  const left = Math.max(0, Math.min(1, (view.deadline - now) / view.turnMs));
  const theme = HOS_THEMES.find((t) => t.value === view.theme)!.label;
  const status = view.phase !== 'play' ? REASON[view.reason!]
    : !myTurn ? `รอ ${name(view.turn)} เดิน`
    : view.chain !== null ? 'กินต่อได้อีก' : must ? 'มีตัวที่ต้องกิน'
    : selected !== null ? 'เลือกช่องที่จะเดิน' : 'ตาคุณ เลือกตัวหมาก';
  const place = (cell: number) => `แถว ${(cell >> 3) + 1} หลัก ${(cell & 7) + 1}`;
  const offered = view.drawOffer !== null && view.drawOffer !== me && me >= 0;

  return (
    <div className={`xo hos hos-${view.theme}`}>
      <div className="xo-touch" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { press.current = null; }} onDoubleClick={() => scene.current?.resetCamera()}>
        <canvas key={life} ref={canvas} aria-label={`กระดานหมากฮอส ฉาก${theme}`} />
      </div>
      <div className="xo-keys">
        {movable.map((c) => <button key={c} aria-pressed={selected === c} onClick={() => setSelected(c)}>เลือก{isKing(view.board[c]) ? 'ฮอส' : 'เบี้ย'} {place(c)}</button>)}
        {targets.map((c) => <button key={`t${c}`} onClick={() => go(c)}>เดินไป {place(c)}</button>)}
      </div>

      <div className="xo-score">
        {view.players.map((p, i) => {
          const u = person(i), on = view.phase === 'play' && view.turn === i, rest = view.board.filter((c) => sideOf(c) === (i as Side)).length;
          return (
            <div key={p.id} className={`xo-side ${on ? 'on' : ''} ${p.absent || p.left ? 'away' : ''}`}>
              <span className="xo-ring" style={{ '--t': on ? left : 0, '--c': left < 0.25 ? '#FF5B6B' : PLAYER_COLORS[u?.color ?? 0] } as CSSProperties}>{u && <Avatar avatar={u.user.avatar} frame={u.user.look.frame} color={u.color} size={46} />}</span>
              <div><b>{name(i)}</b><span className="xo-pips"><i className="hos-ink" style={{ background: INK[view.theme][i] }} />เหลือ {rest} ตัว</span></div>
            </div>
          );
        })}
      </div>

      <div className="xo-dock">
        <p role="status" className={must ? 'must' : ''}>{status}</p>
        {me >= 0 && view.phase === 'play' && (
          <button className="xo-tool" disabled={view.drawOffer === me} onClick={() => act({ type: 'draw' })}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4-3 5 3 5-3 4 3v7l-4 1-5 4-5-4-4-1zM12 8l-4 4 2 2 4-2 4 4" /></svg><span>{view.drawOffer === me ? 'รอตอบ' : 'ขอเสมอ'}</span>
          </button>
        )}
        <button className="xo-tool" onClick={() => { setMuted(!mute); setMute(!mute); }} aria-label={mute ? 'เปิดเสียง' : 'ปิดเสียง'}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" />{mute ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}</svg><span>เสียง</span>
        </button>
      </div>

      {offered && <div className="hos-offer" role="alertdialog" aria-label="คำขอเสมอ"><p>{name(view.drawOffer!)} ขอเสมอ</p><Button kind="go" onClick={() => act({ type: 'draw' })}>ตกลง</Button><Button onClick={() => act({ type: 'decline' })}>เล่นต่อ</Button></div>}
      {intro && <div className="xo-banner"><strong>{theme}</strong><span>{me === 0 ? 'คุณเดินก่อน' : `${name(0)} เดินก่อน`}</span></div>}
      {outcome && <div className="xo-banner low" role="status"><strong>{view.winner === null ? 'เสมอกัน' : view.winner === me ? 'คุณชนะ!' : `${name(view.winner)} ชนะ`}</strong><span>{REASON[view.reason!]}</span></div>}
    </div>
  );
}
