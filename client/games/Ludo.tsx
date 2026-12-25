import { useEffect, useMemo, useState } from 'react';
import { boardGeometry, CELLS_PER_ARM, goalStep, isSafeCell, ringSize, START_CELL, type LudoView, type Point } from '../../shared/ludo.ts';
import { report, send, useStore } from '../store.ts';
import { Avatar, PLAYER_COLORS, useClock } from '../ui/kit.tsx';
import type { GameProps } from '../pages/Room.tsx';

const TURN_MS = 20_000;
const HOP_MS = 130;
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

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

export function LudoGame({ players, meId }: GameProps) {
  const view = useStore((s) => s.game!.view) as LudoView;
  const now = useClock(200);
  const steps = useTokenSteps(view);
  const g = useMemo(() => boardGeometry(view.arms), [view.arms]);
  const info = (id: string) => players.find((p) => p.user.id === id);
  const colorOf = (id: string) => PLAYER_COLORS[info(id)?.color ?? 0];
  const me = view.players.find((p) => p.id === meId);
  const turn = view.players[view.turn];
  const myTurn = turn.id === meId;

  // หมุนกระดานให้บ้านของเราอยู่ล่างเสมอ
  const half = Math.PI / view.arms;
  const target = view.arms === 4 ? (3 * Math.PI) / 4 : Math.PI / 2;
  const rot = me ? target - (g.angleOf(me.arm) + half) : 0;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const turnPoint = (p: Point): Point => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos });
  const armColor = (arm: number) => { const p = view.players.find((x) => x.arm === arm); return p ? colorOf(p.id) : '#B9C6EA'; };
  const armDeg = (arm: number) => ((g.angleOf(arm) + rot) * 180) / Math.PI;
  const act = (action: object) => send('game:action', { action }).catch(report);

  const tokens = view.players.flatMap((p) => p.left ? [] : p.tokens.map((actual, i) => {
    const step = steps(p.id, i, actual);
    return { p, i, step, point: turnPoint(g.tokenPoint(p.arm, step, i, p.tokens.length)) };
  }));
  // หมากที่ยืนช่องเดียวกันขยับออกจากกันเล็กน้อย
  const spots = new Map<string, number>();
  const placed = tokens.map((t) => {
    const key = `${t.point.x.toFixed(2)},${t.point.y.toFixed(2)}`;
    const nth = spots.get(key) ?? 0;
    spots.set(key, nth + 1);
    return { ...t, key, nth };
  });
  const r = g.radius;
  const canMove = (id: string, i: number) => myTurn && id === meId && view.phase === 'move' && view.movable.includes(i);
  const status = myTurn
    ? view.phase === 'roll' ? 'ตาคุณ ทอยเต๋าเลย' : view.phase === 'move' ? 'เลือกหมากที่จะเดิน' : 'เดินไม่ได้ ข้ามตานี้'
    : `ตาของ ${info(turn.id)?.user.displayName ?? ''}`;

  return (
    <div className="ludo">
      <svg className="ludo-board" viewBox={`${-r} ${-r} ${r * 2} ${r * 2}`} role="img" aria-label={`กระดาน Ludo ${status}`}>
        {Array.from({ length: view.arms }, (_, arm) => {
          const c = turnPoint(g.yardCenter(arm));
          const owner = view.players.find((p) => p.arm === arm);
          const active = owner && owner === turn;
          return (
            <g key={arm}>
              <circle cx={c.x} cy={c.y} r={g.yardRadius} fill={armColor(arm)} opacity={owner && !owner.left ? 1 : 0.35} />
              {active && <circle cx={c.x} cy={c.y} r={g.yardRadius + 0.16} className="yard-active" />}
              {owner && !owner.left && owner.tokens.map((_, i) => {
                const y = turnPoint(g.yardPoint(arm, i, owner.tokens.length));
                return <circle key={i} cx={y.x} cy={y.y} r={0.5} fill="#fff" opacity=".85" />;
              })}
            </g>
          );
        })}
        <polygon points={Array.from({ length: view.arms }, (_, i) => {
          const R = g.apothem / Math.cos(half);
          const p = turnPoint({ x: Math.cos(g.angleOf(i) + half) * R, y: Math.sin(g.angleOf(i) + half) * R });
          return `${p.x},${p.y}`;
        }).join(' ')} fill="#fff" />
        {Array.from({ length: view.arms }, (_, arm) => {
          const R = g.apothem / Math.cos(half);
          const a = turnPoint({ x: Math.cos(g.angleOf(arm) - half) * R, y: Math.sin(g.angleOf(arm) - half) * R });
          const b = turnPoint({ x: Math.cos(g.angleOf(arm) + half) * R, y: Math.sin(g.angleOf(arm) + half) * R });
          return <polygon key={arm} points={`0,0 ${a.x},${a.y} ${b.x},${b.y}`} fill={armColor(arm)} stroke="#fff" strokeWidth=".06" />;
        })}
        {Array.from({ length: ringSize(view.arms) }, (_, cell) => {
          const p = turnPoint(g.ringPoint(cell));
          const arm = Math.floor(cell / CELLS_PER_ARM);
          const start = cell % CELLS_PER_ARM === START_CELL;
          return (
            <g key={cell} transform={`translate(${p.x} ${p.y}) rotate(${armDeg(arm)})`}>
              <rect x="-.46" y="-.46" width=".92" height=".92" rx=".18" fill={start ? armColor(arm) : '#fff'} />
              {isSafeCell(cell) && !start && <path transform={`rotate(${-armDeg(arm)}) scale(.032)`} d="M0-11l3.3 7.2 7.7.9-5.7 5.3 1.5 7.8L0 6.3l-6.8 3.9 1.5-7.8L-11-2.9l7.7-.9z" fill="#8FA3DA" />}
            </g>
          );
        })}
        {Array.from({ length: view.arms }, (_, arm) => [0, 1, 2, 3, 4].map((i) => {
          const p = turnPoint(g.homePoint(arm, i));
          return <rect key={`${arm}-${i}`} transform={`translate(${p.x} ${p.y}) rotate(${armDeg(arm)})`} x="-.46" y="-.46" width=".92" height=".92" rx=".18" fill={armColor(arm)} />;
        }))}
        {placed.map(({ p, i, point, key, nth }) => {
          const many = spots.get(key)!;
          const a = (nth / many) * Math.PI * 2;
          const d = many > 1 ? 0.2 : 0;
          const can = canMove(p.id, i);
          return (
            <g key={`${p.id}-${i}`} className={can ? 'token can' : 'token'} style={{ transform: `translate(${point.x + Math.cos(a) * d}px, ${point.y + Math.sin(a) * d}px)` }}
              {...(can ? { role: 'button', tabIndex: 0, 'aria-label': `เดินหมากตัวที่ ${i + 1}`, onClick: () => act({ type: 'move', token: i }), onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') act({ type: 'move', token: i }); } } : {})}>
              {can && <circle r=".85" className="token-hit" />}
              <g transform={many > 1 ? 'scale(.85)' : 'scale(1.12)'}>
                <ellipse cy=".3" rx=".36" ry=".14" fill="#1B1650" opacity=".3" />
                <path d="M-.34 .28q.06-.44.2-.56h.28q.14.12.2.56-.34.15-.68 0z" fill={colorOf(p.id)} stroke="#1B1650" strokeWidth=".055" />
                <circle cy="-.38" r=".26" fill={colorOf(p.id)} stroke="#1B1650" strokeWidth=".055" />
              </g>
            </g>
          );
        })}
      </svg>
      <div className="ludo-panel">
        <div className="ludo-turn">
          <button className="dice" key={view.rollSeq} data-rolled={view.rollSeq > 0 || undefined} disabled={!myTurn || view.phase !== 'roll'} onClick={() => act({ type: 'roll' })}
            aria-label={view.dice ? `เต๋าออก ${view.dice}` : 'ทอยเต๋า'} style={{ borderColor: colorOf(turn.id) }}>
            <svg viewBox="-2 -2 4 4">{(PIPS[view.dice ?? 0] ?? []).map(([x, y]) => <circle key={`${x}${y}`} cx={x * 0.95} cy={y * 0.95} r=".38" />)}
              {!view.dice && <text y=".55" textAnchor="middle" fontSize="1.4">ทอย</text>}</svg>
          </button>
          <div><strong aria-live="polite">{status}</strong>
            <div className="timer"><i style={{ width: `${Math.max(0, Math.min(1, (view.deadline - now) / TURN_MS)) * 100}%`, background: colorOf(turn.id) }} /></div>
          </div>
        </div>
        <ul className="ludo-players">
          {view.players.map((p) => {
            const u = info(p.id);
            const home = p.tokens.filter((t) => t === goalStep(view.arms)).length;
            return (
              <li key={p.id} className={`${p === turn ? 'on' : ''} ${p.left || p.absent ? 'away' : ''}`}>
                {u && <Avatar avatar={u.user.avatar} color={u.color} size={32} />}
                <b>{p.id === meId ? 'คุณ' : u?.user.displayName}</b>
                <span>{p.left ? 'ออกแล้ว' : p.absent ? 'หลุด' : `ถึงบ้าน ${home}/${p.tokens.length}`}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
