import { useEffect, useMemo, useRef, useState } from 'react';
import {
  TICK_MS, lapOf, stepCar, trackById,
  type CarInput, type CarState, type RacingCarView, type RacingInput, type RacingView,
} from '../../shared/racing.ts';
import type { GameUpdate } from '../../shared/types.ts';
import { getState, serverNow, socket } from '../store.ts';
import { RacingScene, type CarPose } from '../gl/racingScene.ts';
import { useScene } from './useScene.ts';
import { PLAYER_COLORS } from '../ui/kit.tsx';
import type { GameProps } from '../pages/Room.tsx';

/** รถคันอื่นแสดงช้ากว่าความจริงเท่านี้ เพื่อให้มีข้อมูลสองจุดไว้เคลื่อนที่ลื่น ๆ */
const INTERPOLATION_MS = 130;
const clock = (ms: number) => `${String(Math.floor(ms / 60_000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const shortAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Pose { x: number; y: number; angle: number }
interface Hud { place: number; total: number; lap: number; laps: number; nitro: number; count: string; done: string; closing: number | null; speed: number; time: string }
type Control = 'left' | 'right' | 'gas' | 'brake' | 'nitro';

const KEYS: Record<string, Control> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'nitro',
};

export function RacingGame({ players, meId }: GameProps) {
  const track = useMemo(() => trackById((getState().game!.view as RacingView).trackId), []);
  const { canvas, scene, life, failed } = useScene((el) => new RacingScene(el, track));
  const labels = useRef<HTMLDivElement>(null);
  const dots = useRef<SVGGElement>(null);
  const outline = useMemo(() => `M${track.points.filter((_, i) => i % 4 === 0).map((q) => `${q.x.toFixed(0)} ${q.y.toFixed(0)}`).join('L')}Z`, [track]);
  const held = useRef(new Set<Control>());
  const roster = useRef(players);
  roster.current = players;
  const [hud, setHud] = useState<Hud | null>(null);
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches);

  useEffect(() => {
    const el = canvas.current;
    if (!el || failed) return;
    const first = getState().game!;
    let view = first.view as RacingView;
    const turning = new Map<string, { angle: number; steer: number }>();

    let shots: { now: number; cars: Map<string, RacingCarView> }[] = [];
    let mine: CarState | null = null;
    let pending: { seq: number; input: CarInput }[] = [];
    let seq = 0;
    // ส่วนต่างระหว่างที่คาดไว้กับที่เซิร์ฟเวอร์ตัดสิน ค่อย ๆ ลดลงแทนการกระตุก
    const error = { x: 0, y: 0, angle: 0 };

    const receive = (u: GameUpdate) => {
      if (u.gameId !== 'racing') return;
      view = u.view as RacingView;
      shots = [...shots, { now: u.now, cars: new Map(view.cars.map((x) => [x.id, x])) }].slice(-12);
      const s = view.cars.find((x) => x.id === meId);
      if (!s) return;
      const next: CarState = { x: s.x, y: s.y, angle: s.angle, vx: s.vx, vy: s.vy, idx: s.idx, progress: s.progress, boost: s.boost, nitro: s.nitro, nitroHeld: s.nitroHeld };
      if (s.finishMs === null) {
        pending = pending.filter((p) => p.seq > s.ack).slice(-45);
        for (const p of pending) stepCar(next, p.input, track);
      }
      if (mine) {
        const dx = mine.x + error.x - next.x, dy = mine.y + error.y - next.y;
        const far = Math.hypot(dx, dy) > 160;
        error.x = far ? 0 : dx;
        error.y = far ? 0 : dy;
        error.angle = far ? 0 : shortAngle(mine.angle + error.angle - next.angle);
      }
      mine = next;
    };
    receive(first);
    socket.on('game:state', receive);

    const read = (): CarInput => {
      const h = held.current;
      return {
        throttle: h.has('brake') ? -1 : h.has('gas') || touch ? 1 : 0,
        steer: Number(h.has('right')) - Number(h.has('left')),
        nitro: h.has('nitro'),
      };
    };
    const poseAt = (id: string, time: number): Pose | null => {
      let a = shots[0], b = shots[0];
      for (const s of shots) { if (s.now <= time) a = s; b = s; if (s.now > time) break; }
      const p = a?.cars.get(id), q = b?.cars.get(id);
      if (!p || !q) return null;
      const t = b.now > a.now ? Math.max(0, Math.min(1, (time - a.now) / (b.now - a.now))) : 0;
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, angle: p.angle + shortAngle(q.angle - p.angle) * t };
    };

    const watcher = new ResizeObserver(() => scene.current?.resize(el.clientWidth, el.clientHeight));
    watcher.observe(el);
    scene.current?.resize(el.clientWidth, el.clientHeight);

    let frame = 0, last = performance.now(), acc = 0, lastHud = 0;
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      const dt = Math.min(250, t - last);
      last = t;
      const now = serverNow();
      const server = view.cars.find((x) => x.id === meId);
      const driving = now >= view.startAt && server?.finishMs === null;
      if (driving && mine) {
        acc += dt;
        while (acc >= TICK_MS) {
          acc -= TICK_MS;
          const input = read();
          seq++;
          const packet: RacingInput = [seq, input.throttle, input.steer, input.nitro ? 1 : 0];
          socket.volatile.emit('game:input', packet);
          pending.push({ seq, input });
          stepCar(mine, input, track);
        }
      } else acc = 0;
      const fade = Math.exp(-dt / 110);
      error.x *= fade; error.y *= fade; error.angle *= fade;

      const colors = new Map(roster.current.map((p) => [p.user.id, PLAYER_COLORS[p.color]]));
      const skins = new Map(roster.current.map((p) => [p.user.id, p.user.look.kart]));
      const poses = view.cars.filter((x) => !x.left).flatMap((x) => {
        const ahead = driving ? acc / 1000 : 0;
        const pose = x.id === meId && mine
          ? { x: mine.x + mine.vx * ahead + error.x, y: mine.y + mine.vy * ahead + error.y, angle: mine.angle + error.angle }
          : poseAt(x.id, now - INTERPOLATION_MS);
        return pose ? [{ car: x, pose, boost: x.id === meId && mine ? mine.boost > 0 : x.boost > 0 }] : [];
      });
      const cars = poses.map(({ car, pose, boost }): CarPose => {
        const old = turning.get(car.id) ?? { angle: pose.angle, steer: 0 };
        const rate = (shortAngle(pose.angle - old.angle) / Math.max(dt, 1)) * 1000;
        const steer = Math.max(-1, Math.min(1, old.steer * 0.8 + (rate / 2) * 0.2));
        turning.set(car.id, { angle: pose.angle, steer });
        const own = car.id === meId && mine ? mine : car;
        return { id: car.id, ...pose, steer, boosting: boost, color: colors.get(car.id) ?? '#999999', skin: skins.get(car.id), speed: own.vx * Math.cos(pose.angle) + own.vy * Math.sin(pose.angle) };
      });
      scene.current?.render(cars, meId, dt, t);
      cars.forEach((car, i) => {
        const tag = labels.current?.children[i] as HTMLElement | undefined;
        const at = car.id === meId ? null : scene.current?.label(car.x, car.y);
        if (tag) {
          tag.hidden = !at || at.depth > 900;
          if (at) {
            tag.textContent = roster.current.find((x) => x.user.id === car.id)?.user.displayName ?? '';
            tag.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%) scale(${Math.max(0.6, Math.min(1, 260 / at.depth)).toFixed(2)})`;
          }
        }
        const dot = dots.current?.children[i];
        dot?.setAttribute('cx', car.x.toFixed(0));
        dot?.setAttribute('cy', car.y.toFixed(0));
        dot?.setAttribute('fill', car.color);
        dot?.setAttribute('r', car.id === meId ? '95' : '68');
      });
      for (let i = cars.length; i < 8; i++) { labels.current?.children[i]?.setAttribute('hidden', ''); dots.current?.children[i]?.setAttribute('r', '0'); }

      if (t - lastHud > 90 && server) {
        lastHud = t;
        const order = view.cars.filter((x) => !x.left).sort((a, b) => (a.finishMs ?? Infinity) - (b.finishMs ?? Infinity) || b.progress - a.progress);
        const wait = view.startAt - now;
        setHud({
          place: order.findIndex((x) => x.id === meId) + 1, total: order.length,
          lap: Math.max(1, Math.min(view.laps, lapOf(mine?.progress ?? 0, track) + 1)), laps: view.laps,
          nitro: mine?.nitro ?? 0,
          count: wait > 0 ? String(Math.min(3, Math.ceil(wait / 1000))) : wait > -900 ? 'ไป!' : '',
          done: server.finishMs === null ? '' : `เข้าเส้นชัยที่ ${order.findIndex((x) => x.id === meId) + 1} เวลา ${(server.finishMs / 1000).toFixed(2)} วินาที`,
          speed: Math.round(Math.hypot(mine?.vx ?? 0, mine?.vy ?? 0) * 0.36),
          time: clock(server.finishMs ?? Math.max(0, now - view.startAt)),
          closing: view.closeAt === null ? null : Math.max(0, Math.ceil((view.closeAt - now) / 1000)),
        });
      }
    };
    frame = requestAnimationFrame(loop);

    const key = (on: boolean) => (e: KeyboardEvent) => {
      const control = KEYS[e.code];
      if (!control || e.target instanceof HTMLInputElement) return;
      e.preventDefault();
      if (on) held.current.add(control); else held.current.delete(control);
    };
    const down = key(true), up = key(false);
    const release = () => held.current.clear();
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', release);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      socket.off('game:state', receive);
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', release);
    };
  }, [meId, touch, life, failed]);

  const pad = (control: Control, label: string, icon: React.ReactNode, className = '') => (
    <button className={`pad ${className}`} aria-label={label} onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); held.current.add(control); }}
      onPointerUp={() => held.current.delete(control)} onPointerCancel={() => held.current.delete(control)}>{icon}</button>
  );
  if (failed) return <p className="splash">เบราว์เซอร์นี้เปิดกราฟิก 3 มิติไม่ได้ ลองอัปเดตเบราว์เซอร์หรือใช้เครื่องอื่น</p>;
  const rocket = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3c4 0 8 0 8 0s0 4 0 8c-1 4-5 6-8 8l-1-4-3-3-4-1c2-3 4-7 8-8z" /><path d="M7 15c-3 1-3 6-3 6s5 0 6-3" /><circle cx="15.5" cy="8.5" r="1.8" /></svg>;
  return (
    <div className="racing">
      <canvas key={life} ref={canvas} aria-label="สนามแข่ง" />
      <div className="race-names" ref={labels} aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <span key={i} hidden />)}</div>
      {hud && (
        <div className="race-hud">
          <strong><small>อันดับ</small> {hud.place}<small>/{hud.total}</small></strong><span>รอบ {hud.lap}/{hud.laps}</span><span className="race-time">{hud.time}</span>
        </div>
      )}
      <svg className="race-map" viewBox={`-100 -100 ${track.size.w + 200} ${track.size.h + 200}`} aria-hidden="true">
        <path d={outline} stroke="#1B1650" strokeWidth="190" /><path d={outline} stroke="#fff" strokeWidth="100" />
        <g ref={dots} stroke="#1B1650" strokeWidth="26">{Array.from({ length: 8 }, (_, i) => <circle key={i} r="0" />)}</g>
      </svg>
      {hud?.count && <div className="race-count" key={hud.count}>{hud.count}</div>}
      {hud && (hud.done || hud.closing !== null) && <div className="race-note" role="status">{hud.done || 'มีคนเข้าเส้นชัยแล้ว'}{hud.closing !== null && <span>จบการแข่งใน {hud.closing} วินาที</span>}</div>}
      {hud && (
        <div className="speed">
          <svg viewBox="0 0 100 62" aria-hidden="true"><path d="M10 55a40 40 0 0 1 80 0" /><path d="M10 55a40 40 0 0 1 80 0" className="speed-fill" strokeDasharray={`${Math.min(1, hud.speed / 190) * 125.7} 200`} /></svg>
          <b>{hud.speed}</b><span>กม./ชม.</span>
        </div>
      )}
      <div className="pads">
        <div>{touch && <>{pad('left', 'เลี้ยวซ้าย', <svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>)}{pad('right', 'เลี้ยวขวา', <svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg>)}</>}</div>
        <div>{touch && pad('brake', 'เบรก', 'เบรก')}{pad('nitro', `ใช้ไนโตร เหลือ ${hud?.nitro ?? 0} ครั้ง`, <>{rocket}<em>{hud?.nitro ?? 0}</em></>, 'pad-nitro')}</div>
      </div>
      {!touch && hud?.count && <p className="race-keys">ลูกศรหรือ W A S D เพื่อขับ กด Space ใช้ไนโตร</p>}
    </div>
  );
}
