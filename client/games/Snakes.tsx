import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { BOARDS, JUMP_MS, ROLL_MS, STEP_MS, type SnakesView } from '../../shared/snakes.ts';
import { send, useStore } from '../store.ts';
import { Avatar, Button, PLAYER_COLORS, useClock } from '../ui/kit.tsx';
import { isMuted, setMuted, tone } from '../ui/sound.ts';
import { SnakesScene, type SnakesSound } from '../gl/snakesScene.ts';
import { useScene } from './useScene.ts';
import type { GameProps } from '../pages/Room.tsx';

let steps = 0;
function playSound(s: SnakesSound) {
  if (s === 'roll') { steps = 0; [0, 0.09, 0.17, 0.27, 0.4, 0.56].forEach((t, i) => tone(420 - i * 30, t, 0.06, 0.14, 'square', 0.6)); }
  if (s === 'step') tone(392 * 2 ** ((steps++ % 8) / 12), 0, 0.12, 0.12, 'triangle', 1.15);
  if (s === 'climb') [392, 440, 523, 587, 659, 784, 880, 1047].forEach((f, i) => tone(f, i * 0.15, 0.3, 0.12, 'triangle'));
  if (s === 'slide') { tone(900, 0, 1.2, 0.12, 'sawtooth', 0.15); [784, 698, 587, 494, 392].forEach((f, i) => tone(f, i * 0.2, 0.25, 0.1, 'triangle', 0.8)); }
  if (s === 'win') [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.5, 0.13, 'triangle'));
}

export function SnakesGame({ players, meId }: GameProps) {
  const view = useStore((s) => s.game!.view) as SnakesView;
  const now = useClock(200);
  const { canvas, scene, life, failed } = useScene((el) => new SnakesScene(el, view.board, playSound));
  const [mute, setMute] = useState(isMuted);
  const [intro, setIntro] = useState(true);
  const press = useRef<{ x: number; y: number } | null>(null);
  const drawn = useRef(-1);
  const person = (id: string) => players.find((p) => p.user.id === id);
  const name = (id: string) => (id === meId ? 'คุณ' : person(id)?.user.displayName ?? 'ผู้เล่นที่ออกไป');
  const turn = view.players[view.turn].id, mine = turn === meId && view.phase === 'roll', move = view.last;

  useEffect(() => {
    scene.current?.setState(view.players.filter((p) => !p.left).map((p) => ({ id: p.id, pos: p.pos, color: PLAYER_COLORS[person(p.id)?.color ?? 0], outfit: person(p.id)?.user.look.hero, away: p.absent })), turn, move, view.winner, drawn.current !== life);
    drawn.current = life;
  }, [view, life]);
  useEffect(() => { const t = setTimeout(() => setIntro(false), 2400); return () => clearTimeout(t); }, []);

  // ตัวเลขช่องเปลี่ยนเมื่อตัวละครเดินถึงแล้ว ไม่บอกผลก่อนภาพ
  const [shown, setShown] = useState(view.players);
  const [told, setTold] = useState(move?.seq ?? 0);
  useEffect(() => {
    if (!move || move.seq === told) { setShown(view.players); return; }
    const t = setTimeout(() => { setShown(view.players); setTold(move.seq); }, view.phase === 'move' ? ROLL_MS + move.path.length * STEP_MS + (move.jump ? JUMP_MS : 0) : 0);
    return () => clearTimeout(t);
  }, [move?.seq, view.phase, view.players]);

  if (failed) return <p className="splash">เบราว์เซอร์นี้เปิดกราฟิก 3 มิติไม่ได้ ลองอัปเดตเบราว์เซอร์หรือใช้เครื่องอื่น</p>;
  const settled = !move || told === move.seq || view.phase !== 'move';
  const status = view.winner ? `${name(view.winner)} ถึงเส้นชัยแล้ว`
    : view.phase === 'move' && move ? (!settled ? `${name(move.by)} กำลังเดิน` : move.jump ? (move.jump.to > move.jump.from ? `ปีนบันไดขึ้นช่อง ${move.jump.to}` : `ไถลลงช่อง ${move.jump.to}`) : move.again ? 'ได้ทอยอีกครั้ง!' : `ถึงช่อง ${move.path.at(-1)}`)
    : mine ? (move?.again && move.by === meId ? 'ทอยอีกครั้งได้เลย' : 'ตาคุณ ทอยลูกเต๋า') : `รอ ${name(turn)} ทอย`;
  const left = view.phase === 'roll' ? Math.max(0, Math.min(1, (view.deadline - now) / 15_000)) : 0;
  const theme = BOARDS.find((b) => b.value === view.board)!.label;

  return (
    <div className={`xo snakes snakes-${view.board}`}>
      <div className="xo-touch" onPointerDown={(e: PointerEvent) => { press.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const p = press.current; if (!p) return; scene.current?.orbit(e.clientX - p.x, e.clientY - p.y); p.x = e.clientX; p.y = e.clientY; }}
        onPointerUp={() => { press.current = null; }} onPointerCancel={() => { press.current = null; }} onDoubleClick={() => scene.current?.resetCamera()}>
        <canvas key={life} ref={canvas} aria-label={`กระดานบันไดงู ฉาก${theme}`} />
      </div>
      <ol className="snakes-players">
        {view.players.map((p, i) => {
          const u = person(p.id), on = i === view.turn && !view.winner;
          return (
            <li key={p.id} className={`${on ? 'on' : ''} ${p.absent || p.left ? 'away' : ''}`}>
              <span className="xo-ring" style={{ '--t': on ? left : 0, '--c': PLAYER_COLORS[u?.color ?? 0] } as CSSProperties}>{u && <Avatar avatar={u.user.avatar} frame={u.user.look.frame} color={u.color} size={34} />}</span>
              <div><b>{name(p.id)}</b><span>{shown[i]?.pos ? `ช่อง ${shown[i].pos}` : 'จุดเริ่ม'}</span></div>
            </li>
          );
        })}
      </ol>
      <div className="xo-dock">
        <p role="status">{status}</p>
        {mine && <Button kind="go" onClick={() => send('game:action', { action: { type: 'roll' } })}>ทอยลูกเต๋า</Button>}
        <button className="xo-tool" onClick={() => { setMuted(!mute); setMute(!mute); }} aria-label={mute ? 'เปิดเสียง' : 'ปิดเสียง'}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" />{mute ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}</svg><span>เสียง</span>
        </button>
      </div>
      {intro && <div className="xo-banner"><strong>{theme}</strong><span>{turn === meId ? 'คุณเริ่มก่อน' : `${name(turn)} เริ่มก่อน`}</span></div>}
      {view.winner && <div className="xo-banner low" role="status"><strong>{view.winner === meId ? 'คุณชนะ!' : `${name(view.winner)} ชนะ`}</strong><span>ถึงช่อง 100 เป็นคนแรก</span></div>}
    </div>
  );
}
