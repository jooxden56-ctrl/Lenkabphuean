import {
  CAR_RADIUS, COUNTDOWN_MS, TICK_MS, TRACKS, gridCar, lapOf, stepCar, trackById,
  type CarInput, type CarState, type RacingView,
} from '../../shared/racing.ts';
import { UserError } from '../errors.ts';
import { rank, type GameModule } from './module.ts';

const CLOSE_AFTER_FIRST_MS = 30_000;
const MAX_RACE_MS = 5 * 60_000;
const MAX_QUEUE = 8;
/** ไม่ได้รับคำสั่งนานเท่านี้ (เช่น สลับแอปบนมือถือ) ถือว่าปล่อยคันเร่ง */
const STARVED_TICKS = 15;

interface Racer {
  id: string; car: CarState; queue: { seq: number; input: CarInput }[];
  last: CarInput; ack: number; seen: number; starved: number; finishMs: number | null; away: boolean; left: boolean;
}
interface RacingState {
  trackId: string; laps: number; startAt: number; closeAt: number | null; over: boolean; racers: Racer[];
}

const IDLE: CarInput = { throttle: 0, steer: 0, nitro: false };
const round = (n: number, k = 100) => Math.round(n * k) / k;

export const racing: GameModule<RacingState> = {
  meta: {
    id: 'racing',
    name: 'Mini Racing',
    tagline: 'แข่งรถจิ๋ว ดริฟต์โค้ง เบียดกันเข้าเส้น',
    howTo: [
      'คอมพิวเตอร์: ลูกศรหรือ W A S D เพื่อขับ และ Space เพื่อใช้ไนโตร',
      'มือถือ: รถเร่งให้เอง แตะปุ่มซ้ายขวาเพื่อเลี้ยว',
      'ไนโตรมีสามครั้งต่อการแข่ง ส่วนแผ่นลูกศรบนถนนเร่งความเร็วฟรี',
      'ออกนอกถนนแล้วรถจะช้าลงมาก',
    ],
    mode: 'real-time',
    minPlayers: 2,
    maxPlayers: 8,
    options: [
      { key: 'track', label: 'สนาม', default: 'meadow', choices: TRACKS.map((t) => ({ value: t.id, label: t.name })) },
      { key: 'laps', label: 'จำนวนรอบ', default: 3, choices: [{ value: 1, label: '1 รอบ' }, { value: 3, label: '3 รอบ' }, { value: 5, label: '5 รอบ' }] },
    ],
  },
  tickMs: TICK_MS,
  broadcastEvery: 2,
  sharedView: true,
  resumable: false,

  create(ids, options, _prepared, ctx) {
    const track = trackById(String(options.track));
    const order = [...ids];
    for (let i = order.length - 1; i > 0; i--) {
      const j = ctx.random(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    return {
      trackId: track.id, laps: Number(options.laps), startAt: ctx.now + COUNTDOWN_MS, closeAt: null, over: false,
      racers: order.map((id, slot) => ({
        id, car: gridCar(track, slot), queue: [], last: IDLE, ack: 0, seen: 0, starved: 0, finishMs: null, away: false, left: false,
      })),
    };
  },

  action(s, playerId, action) {
    const r = s.racers.find((x) => x.id === playerId);
    if (!r || r.left) throw new UserError('คุณไม่ได้อยู่ในการแข่งนี้');
    if (!Array.isArray(action) || action.length !== 4 || !action.every((n) => Number.isFinite(n))) {
      throw new UserError('ข้อมูลการควบคุมไม่ถูกต้อง');
    }
    const [seq, throttle, steer, nitro] = action as number[];
    if (seq <= r.seen) return;
    r.seen = seq;
    const clamp = (n: number) => Math.max(-1, Math.min(1, n));
    r.queue.push({ seq, input: { throttle: clamp(throttle), steer: clamp(steer), nitro: nitro === 1 } });
    if (r.queue.length > MAX_QUEUE) r.queue.shift();
  },

  advance(s, ctx) {
    if (s.over) return;
    const track = trackById(s.trackId);
    const racing = ctx.now >= s.startAt;
    for (const r of s.racers) {
      if (r.left) continue;
      // ใช้คำสั่งได้ครั้งละหนึ่งต่อ tick การส่งถี่ขึ้นจึงไม่ทำให้รถเร็วขึ้น
      const next = r.queue.shift();
      if (next) {
        r.last = next.input;
        r.ack = next.seq;
        r.starved = 0;
      } else if (++r.starved > STARVED_TICKS) r.last = IDLE;
      if (!racing) continue;
      stepCar(r.car, r.finishMs !== null || r.away ? IDLE : r.last, track);
      if (r.finishMs === null && lapOf(r.car.progress, track) >= s.laps) {
        r.finishMs = Math.round(ctx.now - s.startAt);
        s.closeAt ??= ctx.now + CLOSE_AFTER_FIRST_MS;
      }
    }
    if (!racing) return;

    const active = s.racers.filter((r) => !r.left && r.finishMs === null);
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i].car, b = active[j].car;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= CAR_RADIUS * 2 || d === 0) continue;
        const nx = dx / d, ny = dy / d, push = (CAR_RADIUS * 2 - d) / 2;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const k = rel * 0.8;
          a.vx += k * nx; a.vy += k * ny;
          b.vx -= k * nx; b.vy -= k * ny;
        }
      }
    }
    s.over = active.length === 0
      || (s.closeAt !== null && ctx.now >= s.closeAt)
      || ctx.now >= s.startAt + MAX_RACE_MS;
  },

  setPresence(s, playerId, presence) {
    const r = s.racers.find((x) => x.id === playerId);
    if (!r) return;
    r.away = presence !== 'here';
    if (r.away) r.queue = [];
    // เปิดหน้าใหม่แล้วลำดับคำสั่งเริ่มนับใหม่
    else r.seen = r.ack = 0;
    if (presence === 'left') r.left = true;
  },

  view: (s): RacingView => ({
    trackId: s.trackId, laps: s.laps, startAt: s.startAt, closeAt: s.closeAt,
    cars: s.racers.map((r) => ({
      id: r.id, x: round(r.car.x), y: round(r.car.y), angle: round(r.car.angle, 1e4),
      vx: round(r.car.vx), vy: round(r.car.vy), idx: r.car.idx, progress: r.car.progress,
      boost: r.car.boost, nitro: r.car.nitro, nitroHeld: r.car.nitroHeld,
      ack: r.ack, finishMs: r.finishMs, left: r.left,
    })),
  }),

  isOver: (s) => s.over,

  standings(s) {
    const items = s.racers.map((r) => ({ ...r, score: Math.max(0, r.car.progress) }));
    return rank(items, (a, b) => {
      if (a.finishMs !== null && b.finishMs !== null) return a.finishMs - b.finishMs;
      if (a.finishMs !== null) return -1;
      if (b.finishMs !== null) return 1;
      return b.car.progress - a.car.progress;
    }).map((r) => ({
      playerId: r.id, placement: r.placement, score: r.score,
      detail: r.left ? 'ออกกลางเกม' : r.finishMs !== null ? `${(r.finishMs / 1000).toFixed(2)} วินาที` : 'ไม่เข้าเส้นชัย',
    }));
  },
};
