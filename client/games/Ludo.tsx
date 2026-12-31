import { useEffect, useMemo, useState } from 'react';
import { boardGeometry, goalStep, type LudoView } from '../../shared/ludo.ts';
import { report, send, useStore } from '../store.ts';
import { Avatar, PLAYER_COLORS, useClock } from '../ui/kit.tsx';
import { LudoScene } from '../gl/ludoScene.ts';
import { useScene } from './useScene.ts';
import type { GameProps } from '../pages/Room.tsx';

const TURN_MS = 20_000;
const HOP_MS = 130;
const ROLL_MS = 800;

/** เลื่อนหมากทีละช่องตามการเดินล่าสุด แล้วค่อยส่งหมากที่ถูกกินกลับบ้าน */
function useTokenSteps(view: LudoView) {
  const [anim, setAnim] = useState<{ seq: number; step: number } | null>(null);
  const move = view.lastMove;
  const [seen, setSeen] = useState(move?.seq ?? 0);
  const fresh = !!move && move.seq > seen;
  useEffect(() => {
    if (!move || !fresh) return;
    let step = move.from < 0 ? 0 : move.from;
    const timer = setInterval(() => {
      if (step >= move.to) {
        clearInterval(timer);
        setSeen(move.seq);
        setAnim(null);
        return;
      }
      step++;
      setAnim({ seq: move.seq, step });
    }, HOP_MS);
    return () => clearInterval(timer);
  }, [move?.seq]);
  return (playerId: string, token: number, actual: number) => {
    if (!move || !fresh) return actual;
    if (move.playerId === playerId && move.token === token) return anim?.seq === move.seq ? anim.step : Math.max(0, move.from);
    return move.captured.find((c) => c.playerId === playerId && c.token === token)?.from ?? actual;
  };
}

/** เห็นเลขเต๋าได้หลังลูกเต๋าบนกระดานหยุดกลิ้งแล้ว */
function useSettled(rollSeq: number) {
  const [settled, setSettled] = useState(rollSeq);
  useEffect(() => {
    if (rollSeq === settled) return;
    const t = setTimeout(() => setSettled(rollSeq), ROLL_MS);
    return () => clearTimeout(t);
  }, [rollSeq]);
  return settled === rollSeq;
}

export function LudoGame({ players, meId }: GameProps) {
  const view = useStore((s) => s.game!.view) as LudoView;
  const now = useClock(200);
  const steps = useTokenSteps(view);
  const settled = useSettled(view.rollSeq);
  const [, relayout] = useState(0);
  const { canvas, scene, life, failed } = useScene((el) => new LudoScene(el, () => relayout((n) => n + 1)));

  const g = useMemo(() => boardGeometry(view.arms), [view.arms]);
  const info = (id: string) => players.find((p) => p.user.id === id);
  const colorOf = (id: string) => PLAYER_COLORS[info(id)?.color ?? 0];
  const me = view.players.find((p) => p.id === meId);
  const turn = view.players[view.turn];
  const myTurn = turn.id === meId;
  const act = (action: object) => send('game:action', { action }).catch(report);

  // หมุนกระดานให้บ้านของเราอยู่ใกล้ตัวเสมอ
  const target = view.arms === 4 ? (3 * Math.PI) / 4 : Math.PI / 2;
  const rotation = me ? target - (g.angleOf(me.arm) + Math.PI / view.arms) : 0;
  const armColors = Array.from({ length: view.arms }, (_, arm) => { const p = view.players.find((x) => x.arm === arm); return p && !p.left ? colorOf(p.id) : null; });

  const spots = new Map<string, number>();
  const tokens = view.players.flatMap((p) => (p.left ? [] : p.tokens.map((actual, i) => {
    const point = g.tokenPoint(p.arm, steps(p.id, i, actual), i, p.tokens.length);
    const key = `${point.x.toFixed(2)},${point.y.toFixed(2)}`;
    const nth = spots.get(key) ?? 0;
    spots.set(key, nth + 1);
    return { p, i, point, key, nth };
  }))).map((t) => {
    const many = spots.get(t.key)!, a = (t.nth / many) * Math.PI * 2, d = many > 1 ? 0.24 : 0;
    return {
      ...t, small: many > 1, point: { x: t.point.x + Math.cos(a) * d, y: t.point.y + Math.sin(a) * d },
      canMove: myTurn && settled && t.p.id === meId && view.phase === 'move' && view.movable.includes(t.i),
    };
  });

  const boardKey = `${rotation}|${armColors.join()}|${life}`;
  useEffect(() => { scene.current?.setBoard(view.arms, rotation, armColors, view.players[0].tokens.length); relayout((n) => n + 1); }, [boardKey]);
  const pawnKey = tokens.map((t) => `${t.p.id}${t.i}${t.point.x.toFixed(2)}${t.point.y.toFixed(2)}${t.canMove}`).join() + life;
  useEffect(() => { scene.current?.setPawns(tokens.map((t) => ({ key: `${t.p.id}-${t.i}`, point: t.point, color: colorOf(t.p.id), canMove: t.canMove, small: t.small }))); }, [pawnKey]);
  // เกมที่เพิ่งเปิดหน้าเข้ามา แสดงเต๋าลูกล่าสุดโดยไม่กลิ้งซ้ำ
  const [firstRoll] = useState(view.rollSeq);
  useEffect(() => { scene.current?.setDice(view.dice, view.rollSeq !== firstRoll); }, [view.rollSeq, life]);

  const canRoll = myTurn && view.phase === 'roll';
  const status = !settled ? 'กำลังทอย…'
    : myTurn ? (view.phase === 'roll' ? 'ตาคุณ ทอยเต๋าเลย' : view.phase === 'move' ? 'เลือกหมากที่จะเดิน' : 'เดินไม่ได้ ข้ามตานี้')
    : `ตาของ ${info(turn.id)?.user.displayName ?? ''}`;
  const plate = (arm: number) => {
    const c = g.yardCenter(arm), k = view.arms === 4 ? 1.66 : (Math.hypot(c.x, c.y) + g.yardRadius * 1.5) / Math.hypot(c.x, c.y);
    return scene.current?.project({ x: c.x * k, y: c.y * k }, 0);
  };

  if (failed) return <p className="splash">เบราว์เซอร์นี้เปิดกราฟิก 3 มิติไม่ได้ ลองอัปเดตเบราว์เซอร์หรือใช้เครื่องอื่น</p>;
  return (
    <div className="ludo">
      <div className="ludo-board">
        <canvas key={life} ref={canvas} role="img" aria-label={`กระดาน Ludo ${status}`} />
        {view.players.map((p) => {
          const at = plate(p.arm), u = info(p.id);
          return at && u && (
            <div key={p.id} className={`plate ${p === turn ? 'on' : ''} ${p.left || p.absent ? 'away' : ''}`} style={{ left: `clamp(34px, ${at.x}px, calc(100% - 34px))`, top: `clamp(26px, ${at.y}px, calc(100% - 34px))`, '--c': colorOf(p.id) } as React.CSSProperties}>
              <Avatar avatar={u.user.avatar} frame={u.user.look.frame} color={u.color} size={46} /><b>{p.id === meId ? 'คุณ' : u.user.displayName}</b>
            </div>
          );
        })}
        {tokens.filter((t) => t.canMove).map((t) => {
          const at = scene.current?.project(t.point, 0.6);
          return at && <button key={t.i} className="pick" style={{ left: at.x, top: at.y }} aria-label={`เดินหมากตัวที่ ${t.i + 1}`} onClick={() => act({ type: 'move', token: t.i })} />;
        })}
      </div>
      <div className="ludo-panel">
        <div className="ludo-turn" style={{ '--c': colorOf(turn.id) } as React.CSSProperties}>
          <strong aria-live="polite">{status}</strong>
          <div className="timer"><i style={{ width: `${Math.max(0, Math.min(1, (view.deadline - now) / TURN_MS)) * 100}%`, background: colorOf(turn.id) }} /></div>
          <button className="btn btn-go btn-big" disabled={!canRoll} onClick={() => act({ type: 'roll' })}>
            {view.dice && settled && !canRoll ? `ออก ${view.dice}` : 'ทอยเต๋า'}
          </button>
        </div>
        <ul className="ludo-players">
          {view.players.map((p) => {
            const u = info(p.id), home = p.tokens.filter((t) => t === goalStep(view.arms)).length;
            return (
              <li key={p.id} className={`${p === turn ? 'on' : ''} ${p.left || p.absent ? 'away' : ''}`}>
                <i style={{ background: colorOf(p.id) }} />
                <b>{p.id === meId ? 'คุณ' : u?.user.displayName ?? 'ผู้เล่นที่ออกไปแล้ว'}</b>
                <span>{p.left ? 'ออกแล้ว' : p.absent ? 'หลุด' : `ถึงบ้าน ${home}/${p.tokens.length}`}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
