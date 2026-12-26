import { DT, random, type SoloGame, type SoloState } from './core.ts';

export const LANE = 2.4;
/** ฉากเปลี่ยนทุกระยะเท่านี้ (เมตร) */
export const ZONE = 480;
export const RUN = { left: 1, right: 2, jump: 3, slide: 4 };
export const SLIDE_TICKS = 38;
export const POWER_TICKS = 480;
export const STUMBLE_TICKS = 420;

/** low กระโดดข้าม, high สไลด์ลอด, block ต้องหลบ, mover วิ่งสวนมา */
export type ObstacleKind = 'low' | 'high' | 'block' | 'mover';
export type PowerKind = 'magnet' | 'shield' | 'double';
export interface Obstacle { id: number; kind: ObstacleKind; lane: number; z: number; len: number; hit: boolean }
export interface Pickup { id: number; kind: 'coin' | PowerKind; lane: number; y: number; z: number; got: boolean }
export interface RunnerState extends SoloState {
  z: number; v: number; lane: number; from: number; x: number; y: number; vy: number;
  slide: number; buffer: number; coins: number; magnet: number; shield: number; double: number; stumble: number;
  obstacles: Obstacle[]; pickups: Pickup[]; nextRow: number; nextPower: number; ids: number;
}

const LEN = { low: 0.8, high: 0.6, block: 5, mover: 3.4 };
const GRAVITY = 32, JUMP = 11;
const speedAt = (z: number) => 11 + (16 * z) / (z + 1400);
const laneOf = (s: RunnerState) => Math.floor(random(s) * 3) - 1;

function addRow(s: RunnerState) {
  const z = s.nextRow, hard = Math.min(1, z / 2600), v = speedAt(z);
  const free = laneOf(s), open: ObstacleKind | null = random(s) < 0.35 + hard * 0.35 ? (random(s) < 0.5 ? 'low' : 'high') : null;
  let end = 0;
  for (let lane = -1; lane <= 1; lane++) {
    const r = random(s), swap = random(s);
    let kind: ObstacleKind | null = open;
    if (lane !== free) kind = r < 0.42 + hard * 0.2 ? (z > 420 && swap < 0.3 ? 'mover' : 'block') : r < 0.72 ? 'low' : r < 0.86 ? 'high' : null;
    if (!kind) continue;
    s.obstacles.push({ id: ++s.ids, kind, lane, z, len: LEN[kind], hit: false });
    end = Math.max(end, LEN[kind]);
  }
  // เหรียญพาไปหาเลนที่ผ่านได้
  if (random(s) < 0.72) {
    const arc = open === 'low';
    for (let i = 0; i < 6; i++) {
      const at = arc ? z + 0.4 + (i - 2.5) * 1.5 : z - 11 + i * 1.6, up = (i - 2.5) / 2.5;
      if (at > 12) s.pickups.push({ id: ++s.ids, kind: 'coin', lane: free, y: arc ? 1 + 1.35 * (1 - up * up) : 0.9, z: at, got: false });
    }
  }
  const gap = v * (1.2 - 0.3 * hard) + random(s) * v * 0.5;
  s.nextRow = z + end + gap;
  if (z > s.nextPower) {
    const r = random(s);
    s.pickups.push({ id: ++s.ids, kind: r < 0.36 ? 'magnet' : r < 0.68 ? 'shield' : 'double', lane: laneOf(s), y: 1.1, z: z + end + gap * 0.5, got: false });
    s.nextPower = z + 190 + random(s) * 130;
  }
}

function crash(s: RunnerState, o: Obstacle, side: boolean) {
  o.hit = true;
  if (s.shield > 0) {
    s.shield = 0;
    s.events.push({ type: 'smash', x: o.lane * LANE, z: o.z, n: o.id });
    return;
  }
  if (side && s.stumble === 0) {
    s.lane = s.from;
    s.stumble = STUMBLE_TICKS;
    s.events.push({ type: 'stumble' });
    return;
  }
  s.over = side ? 'ยักษ์จับได้' : 'ชนเต็มแรง';
  s.events.push({ type: 'crash' });
}

export const runner: SoloGame<RunnerState> = {
  create(seed) {
    const s: RunnerState = {
      t: 0, rng: seed, score: 0, over: null, events: [], z: 0, v: 11, lane: 0, from: 0, x: 0, y: 0, vy: 0, slide: 0, buffer: 0,
      coins: 0, magnet: 0, shield: 0, double: 0, stumble: 0, obstacles: [], pickups: [], nextRow: 44, nextPower: 90, ids: 0,
    };
    while (s.nextRow < 170) addRow(s);
    return s;
  },
  act(s, code) {
    if (code === RUN.left || code === RUN.right) {
      const to = s.lane + (code === RUN.left ? -1 : 1);
      if (to < -1 || to > 1) return;
      s.from = s.lane;
      s.lane = to;
      s.events.push({ type: 'dodge' });
    } else if (code === RUN.jump) s.buffer = 9;
    else if (code === RUN.slide) {
      s.slide = SLIDE_TICKS;
      s.buffer = 0;
      if (s.y > 0) s.vy = -20;
      s.events.push({ type: 'slide' });
    }
  },
  step(s) {
    s.t++;
    s.v = speedAt(s.z);
    s.z += s.v * DT;
    const tx = s.lane * LANE, move = 15 * DT;
    s.x = Math.abs(tx - s.x) <= move ? tx : s.x + (tx > s.x ? move : -move);
    if (s.buffer > 0 && s.y === 0) {
      s.vy = JUMP;
      s.slide = 0;
      s.buffer = 0;
      s.y = 0.001;
      s.events.push({ type: 'jump' });
    } else if (s.buffer > 0) s.buffer--;
    if (s.y > 0) {
      s.vy -= GRAVITY * DT;
      s.y += s.vy * DT;
      if (s.y <= 0) { s.y = 0; s.vy = 0; s.events.push({ type: 'land' }); }
    } else if (s.slide > 0) s.slide--;
    for (const k of ['magnet', 'shield', 'double', 'stumble'] as const) if (s[k] > 0) s[k]--;

    const top = s.y + (s.slide > 0 ? 0.75 : 1.7);
    for (const o of s.obstacles) {
      if (o.kind === 'mover' && o.z - s.z < 32) o.z -= 7 * DT;
      if (o.hit || s.over || s.z + 0.3 < o.z || s.z - 0.3 > o.z + o.len || Math.abs(s.x - o.lane * LANE) > 1.35) continue;
      if (o.kind === 'low' ? s.y > 0.8 : o.kind === 'high' ? top < 1.2 : false) continue;
      crash(s, o, (o.kind === 'block' || o.kind === 'mover') && s.z > o.z + 0.75);
    }
    for (const p of s.pickups) {
      if (p.got) continue;
      const dz = p.z - s.z, near = dz < 0.7 && dz > -0.9 && Math.abs(s.x - p.lane * LANE) < 1.2 && Math.abs(s.y + 0.9 - p.y) < 1.3;
      if (!near && !(p.kind === 'coin' && s.magnet > 0 && dz < 3 && dz > -0.9)) continue;
      p.got = true;
      if (p.kind === 'coin') s.coins += s.double > 0 ? 2 : 1;
      else s[p.kind] = POWER_TICKS;
      s.events.push({ type: p.kind === 'coin' ? 'coin' : 'power', x: p.lane * LANE, y: p.y, z: p.z });
    }
    if ((s.t & 31) === 0) {
      s.obstacles = s.obstacles.filter((o) => o.z + o.len > s.z - 12);
      s.pickups = s.pickups.filter((p) => !p.got && p.z > s.z - 6);
    }
    while (s.nextRow < s.z + 170) addRow(s);
    s.score = Math.floor(s.z) + s.coins * 5;
  },
  detail: (s) => `${Math.floor(s.z).toLocaleString('en-US')} เมตร ${s.coins} เหรียญ`,
};
