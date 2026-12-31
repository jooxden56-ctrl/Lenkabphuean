import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { XO_MODES, XO_THEMES, cellPosition, nextToVanish, type XoTheme, type XoView } from '../../shared/xo.ts';
import { report, send, useStore } from '../store.ts';
import { Avatar, PLAYER_COLORS, useClock } from '../ui/kit.tsx';
import { isMuted, setMuted, tone } from '../ui/sound.ts';
import { XoScene, type XoSound } from '../gl/xoScene.ts';
import { useScene } from './useScene.ts';
import type { GameProps } from '../pages/Room.tsx';

const TURN_MS = 25_000;
const LAYERS = ['ล่าง', 'กลาง', 'บน'];
const ROOT: Record<XoTheme, number> = { space: 220, sea: 294, lava: 165, loy: 262 };

function playSound(theme: XoTheme, s: XoSound) {
  const f = ROOT[theme];
  if (s === 'drop') { tone(f, 0, 0.35, 0.2, 'triangle', 0.6); tone(f * 3, 0.01, 0.5, 0.05); }
  if (s === 'fade') tone(f * 4, 0, 0.5, 0.05, 'sine', 0.35);
  if (s === 'boom') { tone(90, 0, 0.7, 0.35, 'sawtooth', 0.3); tone(55, 0.02, 0.9, 0.4, 'sine', 0.5); }
  // บันไดเสียงห้าเสียง ฟังเข้ากันทุกฉาก
  if (s === 'win') [1, 1.125, 1.25, 1.5, 1.667, 2, 2.5, 3].forEach((k, i) => tone(f * 2 * k, i * 0.085, 0.7, 0.11, i % 2 ? 'sine' : 'triangle'));
}

const Mark = ({ who }: { who: 0 | 1 }) => (
  <svg className={`xo-mark m${who}`} viewBox="0 0 24 24" role="img" aria-label={who ? 'O' : 'X'}>{who ? <circle cx="12" cy="12" r="7.5" /> : <path d="M5 5l14 14M19 5L5 19" />}</svg>
);

export function XoGame({ players, meId }: GameProps) {
  const view = useStore((s) => s.game!.view) as XoView;
  const me = view.players.findIndex((p) => p.id === meId);
  const now = useClock(200);
  const { canvas, scene, life, failed } = useScene((el) => new XoScene(el, view.theme, view.mode, (s) => playSound(view.theme, s)));
  const [ghost, setGhost] = useState<number | null>(null);
  const [aiming, setAiming] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const [mute, setMute] = useState(isMuted);
  const [intro, setIntro] = useState(true);
  const [outcome, setOutcome] = useState(false);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const cube = view.mode === 'cube';
  const myTurn = view.phase === 'play' && view.turn === me;
  const theme = XO_THEMES.find((t) => t.value === view.theme)!.label;
  const person = (i: number) => players.find((p) => p.user.id === view.players[i].id);
  const name = (i: number) => (i === me ? 'คุณ' : person(i)?.user.displayName ?? 'คู่แข่ง');

  useEffect(() => { scene.current?.setView(view, me); }, [view, life]);
  useEffect(() => { if (scene.current) scene.current.ghost = myTurn ? ghost : null; }, [ghost, myTurn, life]);
  useEffect(() => { if (scene.current) scene.current.aiming = aiming; setGhost(null); }, [aiming, life]);
  useEffect(() => { scene.current?.setFocus(focus); setGhost(null); }, [focus, life]);
  useEffect(() => { setGhost(null); setAiming(false); }, [view.last?.seq, view.turn, view.round]);
  useEffect(() => {
    setIntro(true);
    setFocus(null);
    const t = setTimeout(() => setIntro(false), 2200);
    return () => clearTimeout(t);
  }, [view.round]);
  useEffect(() => {
    if (view.phase === 'play') { setOutcome(false); return; }
    // ให้ดูแนวที่ชนะก่อน แล้วค่อยขึ้นป้าย
    const t = setTimeout(() => setOutcome(true), 1500);
    return () => clearTimeout(t);
  }, [view.phase, view.round]);

  const commit = (cell: number) => {
    setGhost(null);
    send('game:action', { action: { type: aiming ? 'meteor' : 'place', cell } }).catch(report);
  };
  const spot = (e: PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return scene.current?.pick(e.clientX - box.left, e.clientY - box.top) ?? null;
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
    } else if (e.pointerType === 'mouse' && myTurn) setGhost(spot(e));
  };
  const up = (e: PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p || p.moved || !myTurn) return;
    const cell = spot(e);
    if (cell === null) return setGhost(null);
    // บนจอสัมผัส คิวบ์และอุกกาบาตต้องแตะซ้ำ เพราะช่องซ้อนกันหลายชั้น
    if (e.pointerType !== 'mouse' && (cube || aiming) && cell !== ghost) return setGhost(cell);
    commit(cell);
  };

  if (failed) return <p className="splash">เบราว์เซอร์นี้เปิดกราฟิก 3 มิติไม่ได้ ลองอัปเดตเบราว์เซอร์หรือใช้เครื่องอื่น</p>;
  const winner = view.winner === null ? '' : name(view.winner);
  const left = Math.max(0, Math.min(1, (view.deadline - now) / TURN_MS));
  const canMeteor = myTurn && view.players[me].meteor && view.cells.some((c) => c !== null && c !== me);
  const status = view.phase !== 'play' ? (view.winner === null ? 'เสมอ' : view.winner === me ? 'คุณชนะตานี้' : `${winner} ชนะตานี้`)
    : !myTurn ? `รอ ${name(view.turn)} เดิน`
    : aiming ? 'เลือกหมากที่จะทำลาย'
    : ghost !== null && cube ? `ชั้น${LAYERS[cellPosition(ghost).layer]} แถว ${cellPosition(ghost).row + 1} ช่อง ${cellPosition(ghost).col + 1}`
    : nextToVanish(view, me as 0 | 1) !== null ? 'ตาคุณ ตัวที่กะพริบจะหายไป' : 'ตาคุณ เลือกช่องได้เลย';
  const label = (cell: number) => { const p = cellPosition(cell), c = view.cells[cell]; return `${cube ? `ชั้น${LAYERS[p.layer]} ` : ''}แถว ${p.row + 1} ช่อง ${p.col + 1} ${c === null ? 'ว่าง' : c ? 'O' : 'X'}`; };

  const confirming = ghost !== null && myTurn && (cube || aiming);
  return (
    <div className={`xo xo-${view.theme} ${confirming ? 'confirming' : ''}`}>
      <div className="xo-touch" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { press.current = null; }} onPointerLeave={(e) => { if (e.pointerType === 'mouse' && !press.current) setGhost(null); }} onDoubleClick={() => scene.current?.resetCamera()}>
        <canvas key={life} ref={canvas} aria-label={`กระดาน XO ฉาก${theme}`} />
      </div>
      <div className="xo-keys">
        {view.cells.map((c, i) => <button key={i} disabled={!myTurn || (aiming ? c === null || c === me : c !== null)} onFocus={() => setGhost(i)} onClick={() => commit(i)}>{label(i)}</button>)}
      </div>

      <div className="xo-score">
        {view.players.map((p, i) => {
          const u = person(i), on = view.phase === 'play' && view.turn === i;
          return (
            <div key={p.id} className={`xo-side ${on ? 'on' : ''} ${p.absent || p.left ? 'away' : ''}`}>
              <span className="xo-ring" style={{ '--t': on ? left : 0, '--c': left < 0.25 ? '#FF5B6B' : PLAYER_COLORS[u?.color ?? 0] } as CSSProperties}>{u && <Avatar avatar={u.user.avatar} frame={u.user.look.frame} color={u.color} size={46} />}</span>
              <div><b>{name(i)}</b><span className="xo-pips" aria-label={`ชนะ ${p.score} จาก ${view.target}`}><Mark who={i as 0 | 1} />{Array.from({ length: view.target }, (_, k) => <i key={k} className={k < p.score ? 'full' : ''} />)}</span></div>
            </div>
          );
        })}
      </div>

      {cube && (
        <div className="xo-layers" role="group" aria-label="เลือกดูทีละชั้น">
          {[2, 1, 0].map((l) => <button key={l} aria-pressed={focus === l} onClick={() => setFocus(focus === l ? null : l)}>{LAYERS[l]}</button>)}
          <button aria-pressed={focus === null} onClick={() => { setFocus(null); scene.current?.resetCamera(); }}>รวม</button>
        </div>
      )}

      <div className="xo-dock">
        <p role="status">{status}</p>
        {confirming && <button className="btn btn-go xo-confirm" onClick={() => commit(ghost!)}>{aiming ? 'ทำลาย' : 'วางตรงนี้'}</button>}
        {view.meteors && me >= 0 && (
          <button className="xo-tool" aria-pressed={aiming} disabled={!aiming && !canMeteor} onClick={() => setAiming(!aiming)} aria-label={aiming ? 'ยกเลิกอุกกาบาต' : view.players[me].meteor ? 'ใช้อุกกาบาต' : 'ใช้อุกกาบาตไปแล้ว'}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8.5" cy="15.5" r="5.5" /><path d="M12.5 11.5L21 3M9 9l5-5M15 15l5-5" /></svg><span>{aiming ? 'ยกเลิก' : 'อุกกาบาต'}</span>
          </button>
        )}
        <button className="xo-tool" aria-pressed={!mute} onClick={() => { setMuted(!mute); setMute(!mute); }} aria-label={mute ? 'เปิดเสียง' : 'ปิดเสียง'}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" />{mute ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}</svg><span>เสียง</span>
        </button>
      </div>

      {intro && <div className="xo-banner" key={`i${view.round}`}><strong>{view.round === 1 ? theme : `ตาที่ ${view.round}`}</strong><span>{view.round === 1 ? `${XO_MODES.find((m) => m.value === view.mode)!.label} ใครชนะ ${view.target} ตาก่อนชนะเกม` : `${name(view.turn)} เริ่มก่อน`}</span></div>}
      {outcome && <div className="xo-banner low" key={`o${view.round}`} role="status"><strong>{view.winner === null ? 'เสมอกัน' : view.winner === me ? 'คุณชนะตานี้!' : `${name(view.winner)} ชนะตานี้`}</strong><span>{view.players[0].score} ต่อ {view.players[1].score}</span></div>}
    </div>
  );
}
