import { useEffect, useRef, useState } from 'react';
import {
  TICK_MS, lapOf, stepCar, trackById,
  type CarInput, type CarState, type RacingCarView, type RacingInput, type RacingView, type Track,
} from '../../shared/racing.ts';
import type { GameUpdate } from '../../shared/types.ts';
import { getState, serverNow, socket } from '../store.ts';
import { PLAYER_COLORS } from '../ui/kit.tsx';
import type { GameProps } from '../pages/Room.tsx';

/** รถคันอื่นแสดงช้ากว่าความจริงเท่านี้ เพื่อให้มีข้อมูลสองจุดไว้เคลื่อนที่ลื่น ๆ */
const INTERPOLATION_MS = 130;
const TAU = Math.PI * 2;
const shortAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Pose { x: number; y: number; angle: number }
interface Hud { place: number; total: number; lap: number; laps: number; nitro: number; count: string; done: string; closing: number | null }
type Control = 'left' | 'right' | 'gas' | 'brake' | 'nitro';

const KEYS: Record<string, Control> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'nitro',
};

function scenery(track: Track) {
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const props: { x: number; y: number; s: number }[] = [];
  for (let i = 0; i < 420 && props.length < 110; i++) {
    const p = { x: rnd() * (track.size.w + 600) - 300, y: rnd() * (track.size.h + 600) - 300, s: 0.7 + rnd() * 0.7 };
    if (track.points.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > track.width / 2 + 52)) props.push(p);
  }
  return props.sort((a, b) => a.y - b.y);
}

function drawProp(c: CanvasRenderingContext2D, kind: Track['prop'], p: { x: number; y: number; s: number }) {
  c.save();
  c.translate(p.x, p.y);
  c.scale(p.s, p.s);
  c.fillStyle = 'rgba(27,22,80,.18)';
  c.beginPath(); c.ellipse(6, 8, 30, 22, 0, 0, TAU); c.fill();
  if (kind === 'tree') {
    c.fillStyle = '#2FA84F'; c.beginPath(); c.arc(0, 0, 28, 0, TAU); c.fill();
    c.fillStyle = '#45C264'; c.beginPath(); c.arc(-6, -7, 18, 0, TAU); c.fill();
  } else if (kind === 'cactus') {
    c.strokeStyle = '#2C9C5E'; c.lineCap = 'round'; c.lineWidth = 15;
    c.beginPath(); c.moveTo(0, 14); c.lineTo(0, -24); c.moveTo(0, 2); c.lineTo(19, 2); c.lineTo(19, -12); c.moveTo(0, -4); c.lineTo(-18, -4); c.lineTo(-18, -17); c.stroke();
  } else {
    c.fillStyle = '#7BF0FF'; c.beginPath(); c.moveTo(0, -34); c.lineTo(17, -6); c.lineTo(8, 16); c.lineTo(-10, 16); c.lineTo(-17, -6); c.fill();
    c.fillStyle = '#D6FBFF'; c.beginPath(); c.moveTo(0, -34); c.lineTo(3, 16); c.lineTo(-10, 16); c.lineTo(-17, -6); c.fill();
  }
  c.restore();
}

function drawCar(c: CanvasRenderingContext2D, p: Pose, color: string, boosting: boolean, t: number) {
  c.save();
  c.translate(p.x, p.y);
  c.rotate(p.angle);
  c.fillStyle = 'rgba(27,22,80,.28)'; c.beginPath(); c.roundRect(-20, -9, 42, 24, 8); c.fill();
  if (boosting) {
    const f = 18 + Math.sin(t / 25) * 6;
    c.fillStyle = '#FF8A1F'; c.beginPath(); c.moveTo(-20, -8); c.lineTo(-22 - f, 0); c.lineTo(-20, 8); c.fill();
    c.fillStyle = '#FFE36B'; c.beginPath(); c.moveTo(-20, -4); c.lineTo(-20 - f * 0.6, 0); c.lineTo(-20, 4); c.fill();
  }
  c.fillStyle = '#1B1650';
  for (const [x, y] of [[-15, -14], [7, -14], [-15, 9], [7, 9]]) { c.beginPath(); c.roundRect(x, y, 10, 5, 2); c.fill(); }
  c.fillStyle = color; c.beginPath(); c.roundRect(-21, -11, 43, 22, 8); c.fill();
  c.fillStyle = '#1B1650'; c.beginPath(); c.roundRect(1, -7, 9, 14, 3); c.fill();
  c.fillStyle = 'rgba(255,255,255,.9)'; c.fillRect(-15, -2.5, 13, 5);
  c.fillRect(-23, -12, 4, 24);
  c.restore();
}

export function RacingGame({ players, meId }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const held = useRef(new Set<Control>());
  const roster = useRef(players);
  roster.current = players;
  const [hud, setHud] = useState<Hud | null>(null);
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches);

  useEffect(() => {
    const el = canvas.current!;
    const c = el.getContext('2d')!;
    const first = getState().game!;
    let view = first.view as RacingView;
    const track = trackById(view.trackId);
    const props = scenery(track);
    const path = new Path2D();
    track.points.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
    path.closePath();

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

    let width = 0, height = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      width = el.clientWidth; height = el.clientHeight;
      el.width = Math.round(width * dpr); el.height = Math.round(height * dpr);
    };
    const watcher = new ResizeObserver(resize);
    watcher.observe(el);
    resize();

    let frame = 0, last = performance.now(), acc = 0, lastHud = 0;
    const cam = mine ? { x: (mine as CarState).x, y: (mine as CarState).y } : { x: track.points[0].x, y: track.points[0].y };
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
      const poses = view.cars.filter((x) => !x.left).flatMap((x) => {
        const ahead = driving ? acc / 1000 : 0;
        const pose = x.id === meId && mine
          ? { x: mine.x + mine.vx * ahead + error.x, y: mine.y + mine.vy * ahead + error.y, angle: mine.angle + error.angle }
          : poseAt(x.id, now - INTERPOLATION_MS);
        return pose ? [{ car: x, pose, boost: x.id === meId && mine ? mine.boost > 0 : x.boost > 0 }] : [];
      });
      const focus = poses.find((p) => p.car.id === meId) ?? poses[0];
      const zoom = Math.max(0.62, Math.min(1.35, Math.min(width, height) / 640));
      if (focus) {
        const k = 1 - Math.exp(-dt / 140);
        cam.x += (focus.pose.x + Math.cos(focus.pose.angle) * 70 - cam.x) * k;
        cam.y += (focus.pose.y + Math.sin(focus.pose.angle) * 70 - cam.y) * k;
      }

      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = track.ground;
      c.fillRect(0, 0, width, height);
      c.translate(width / 2, height / 2);
      c.scale(zoom, zoom);
      c.translate(-cam.x, -cam.y);
      const box = { l: cam.x - width / 2 / zoom, t: cam.y - height / 2 / zoom, r: cam.x + width / 2 / zoom, b: cam.y + height / 2 / zoom };
      c.fillStyle = track.groundAlt;
      for (let gx = Math.floor(box.l / 160); gx * 160 < box.r; gx++) {
        for (let gy = Math.floor(box.t / 160); gy * 160 < box.b; gy++) if ((gx + gy) & 1) c.fillRect(gx * 160, gy * 160, 160, 160);
      }
      c.lineJoin = 'round';
      c.strokeStyle = '#fff'; c.lineWidth = track.width + 18; c.stroke(path);
      c.strokeStyle = '#FF5B5B'; c.setLineDash([34, 34]); c.stroke(path); c.setLineDash([]);
      c.strokeStyle = '#4A457F'; c.lineWidth = track.width; c.stroke(path);
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 5; c.setLineDash([30, 34]); c.stroke(path); c.setLineDash([]);

      const s0 = track.points[0];
      c.save(); c.translate(s0.x, s0.y); c.rotate(s0.angle);
      const n = 10, size = track.width / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) & 1 ? '#1B1650' : '#fff'; c.fillRect(j * size, -track.width / 2 + i * size, size, size); }
      c.restore();
      for (const pad of track.pads) {
        const p = track.points[pad];
        c.save(); c.translate(p.x, p.y); c.rotate(p.angle);
        c.fillStyle = '#FFC928'; c.beginPath(); c.roundRect(-26, -track.width / 2 + 14, 52, track.width - 28, 10); c.fill();
        c.strokeStyle = '#FF5B5B'; c.lineWidth = 9; c.lineCap = 'round';
        for (const x of [-11, 9]) { c.beginPath(); c.moveTo(x - 8, -22); c.lineTo(x + 8, 0); c.lineTo(x - 8, 22); c.stroke(); }
        c.restore();
      }
      c.lineCap = 'butt';
      for (const p of props) if (p.x > box.l - 50 && p.x < box.r + 50 && p.y > box.t - 50 && p.y < box.b + 50) drawProp(c, track.prop, p);
      for (const p of poses) drawCar(c, p.pose, colors.get(p.car.id) ?? '#999', p.boost, t);
      c.font = `600 ${14 / zoom}px Anuphan, sans-serif`;
      c.textAlign = 'center';
      c.lineWidth = 4 / zoom;
      for (const p of poses) {
        if (p.car.id === meId) continue;
        const name = roster.current.find((x) => x.user.id === p.car.id)?.user.displayName ?? '';
        c.strokeStyle = '#1B1650'; c.strokeText(name, p.pose.x, p.pose.y - 28);
        c.fillStyle = '#fff'; c.fillText(name, p.pose.x, p.pose.y - 28);
      }

      // แผนที่ย่อ
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const mw = Math.min(170, width * 0.28), ms = mw / track.size.w;
      c.translate(width - mw - 14, 66);
      c.scale(ms, ms);
      c.strokeStyle = 'rgba(27,22,80,.75)'; c.lineWidth = 150; c.stroke(path);
      c.strokeStyle = '#fff'; c.lineWidth = 80; c.stroke(path);
      for (const p of poses) {
        c.fillStyle = colors.get(p.car.id) ?? '#999'; c.strokeStyle = '#1B1650'; c.lineWidth = 22;
        c.beginPath(); c.arc(p.pose.x, p.pose.y, p.car.id === meId ? 80 : 58, 0, TAU); c.fill(); c.stroke();
      }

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
  }, [meId, touch]);

  const pad = (control: Control, label: string, icon: React.ReactNode, className = '') => (
    <button className={`pad ${className}`} aria-label={label} onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); held.current.add(control); }}
      onPointerUp={() => held.current.delete(control)} onPointerCancel={() => held.current.delete(control)}>{icon}</button>
  );
  return (
    <div className="racing">
      <canvas ref={canvas} aria-label="สนามแข่ง" />
      {hud && <div className="race-hud"><strong>{hud.place}<small>/{hud.total}</small></strong><span>รอบ {hud.lap}/{hud.laps}</span><span aria-label={`ไนโตรเหลือ ${hud.nitro}`} className="nitro">{[0, 1, 2].map((i) => <i key={i} className={i < hud.nitro ? 'full' : ''} />)}</span></div>}
      {hud?.count && <div className="race-count" key={hud.count}>{hud.count}</div>}
      {hud && (hud.done || hud.closing !== null) && <div className="race-note" role="status">{hud.done || 'มีคนเข้าเส้นชัยแล้ว'}{hud.closing !== null && <span>จบการแข่งใน {hud.closing} วินาที</span>}</div>}
      {touch
        ? <div className="pads"><div>{pad('left', 'เลี้ยวซ้าย', <svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>)}{pad('right', 'เลี้ยวขวา', <svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg>)}</div><div>{pad('brake', 'เบรก', 'เบรก')}{pad('nitro', 'ใช้ไนโตร', 'ไนโตร', 'pad-nitro')}</div></div>
        : hud?.count && <p className="race-keys">ลูกศรหรือ W A S D เพื่อขับ กด Space ใช้ไนโตร</p>}
    </div>
  );
}
