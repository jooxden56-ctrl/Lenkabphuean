import { JUMP_MS, ROLL_MS, STEP_MS, jumpsOf, squareAt, type SnakeBoard, type SnakeMove } from '../../shared/snakes.ts';
import { hero, type Rig } from '../solo/runnerModels.ts';
import { Geo, chain, normalize, perspective, rgb, rotate, scale, sub, translate, type Mat4, type Paint, type Vec3 } from './geo.ts';
import { PROPS } from './hosModels.ts';
import { FACE_UP, diceGeo } from './ludoScene.ts';
import { Renderer, type Item, type Look, type Mesh } from './renderer.ts';
import { Sparks, around, billboard, clamp, easeOut, glow, gold, jade, kranok, lacquer, marble, matte, mix, petal, seeded, wood } from './sculpt.ts';

export interface Walker { id: string; pos: number; color: string; outfit?: string; away: boolean }
export type SnakesSound = 'roll' | 'step' | 'climb' | 'slide' | 'win';
interface Skin { look: Look; tiles: [Paint, Paint]; ink: [string, string]; frame: (g: Geo) => void; props: { x: number; z: number; build: (g: Geo) => void }[]; snakes: [string, string][]; rail: Paint; rung: Paint; dust: string }

const at = (n: number): Vec3 => { const { col, row } = squareAt(n); return n < 1 ? [-6.05, 0, 4.5] : [col - 4.5, 0, 4.5 - row]; };

// ── ตัวเลขบนช่อง เป็นเส้นหนาบนกรอบ 4 × 6 ────────────────────────────
const DIGITS: number[][][] = [
  [[1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0]], [[0.8, 1.2, 2.2, 0, 2.2, 6], [0.8, 6, 3.6, 6]], [[0, 1.2, 1, 0, 3, 0, 4, 1.2, 4, 2.2, 0, 6, 4, 6]], [[0, 0.6, 1, 0, 3, 0, 4, 1, 4, 2, 3, 2.9, 1.6, 2.9], [3, 2.9, 4, 3.9, 4, 5, 3, 6, 1, 6, 0, 5.3]],
  [[3, 6, 3, 0, 0, 4, 4, 4]], [[4, 0, 0.4, 0, 0, 2.8, 1, 2.4, 3, 2.4, 4, 3.4, 4, 5, 3, 6, 1, 6, 0, 5.2]], [[3.6, 0, 1.4, 0.6, 0, 3, 0, 5, 1, 6, 3, 6, 4, 5, 4, 3.8, 3, 2.9, 1, 2.9, 0, 3.8]], [[0, 0, 4, 0, 1.6, 6]],
  [[1, 0, 3, 0, 4, 1, 4, 2, 3, 2.9, 1, 2.9, 0, 2, 0, 1, 1, 0], [1, 2.9, 0, 3.9, 0, 5, 1, 6, 3, 6, 4, 5, 4, 3.9, 3, 2.9]], [[4, 2.2, 3, 3.1, 1, 3.1, 0, 2.2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 3, 2.6, 5.4, 0.6, 6]],
];
function numeral(g: Geo, n: number, x: number, z: number, size: number, p: Paint) {
  const text = [...String(n)], unit = size / 6, w = text.length * 5.6 - 1.6, half = 0.62 * unit;
  text.forEach((ch, i) => { for (const line of DIGITS[Number(ch)]) for (let k = 0; k + 3 < line.length; k += 2) {
    const ax = x + (i * 5.6 - w / 2 + line[k]) * unit, az = z + (line[k + 1] - 3) * unit, bx = x + (i * 5.6 - w / 2 + line[k + 2]) * unit, bz = z + (line[k + 3] - 3) * unit;
    const L = Math.hypot(bx - ax, bz - az), dx = ((bx - ax) / L) * half, dz = ((bz - az) / L) * half;
    g.flat([[ax - dx - dz, az - dz + dx], [bx + dx - dz, bz + dz + dx], [bx + dx + dz, bz + dz - dx], [ax - dx + dz, az - dz - dx]], 0.012, p);
  } });
}

// ── เส้นทางของบันไดและงู ใช้ทั้งปั้นและพาตัวเดินไปตามทาง ───────────────
function snakePath(from: number, to: number): (t: number) => Vec3 {
  const a = at(from), b = at(to), dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L, waves = Math.max(1, Math.round(L / 2.6)), amp = Math.min(0.62, 0.16 * L);
  return (t) => { const s = Math.sin(t * Math.PI * waves) * amp * Math.sin(Math.PI * clamp(t * 1.15 + 0.03)) ** 0.6; return [a[0] + dx * t + nx * s, 0.2 + 0.42 * (1 - clamp(t / 0.12)) ** 2, a[2] + dz * t + nz * s]; };
}
const ladderAt = (from: number, to: number) => (t: number): Vec3 => { const a = at(from), b = at(to); return [mix(a[0], b[0], t), 0.12 + Math.sin(Math.PI * clamp(t)) * 0.5, mix(a[2], b[2], t)]; };

function snakeGeo(g: Geo, from: number, to: number, [skin, belly]: [string, string]) {
  const path = snakePath(from, to), a = at(from), b = at(to), L = Math.hypot(b[0] - a[0], b[2] - a[2]), thick = (t: number) => (0.175 - 0.02 * Math.abs(t - 0.4)) * (t > 0.6 ? 1 - ((t - 0.6) / 0.4) ** 1.6 * 0.86 : 1) * (0.85 + 0.15 * clamp(t * 14));
  g.tube(path, thick, jade(skin), Math.round(L * 16), 12);
  const n = Math.round(L * 3.2);
  for (let i = 1; i < n; i++) { const t = i / n, p = path(t), q = path(t + 0.004), yaw = Math.atan2(-(q[2] - p[2]), q[0] - p[0]); g.at(translate(p[0], p[1] + thick(t) * 0.86, p[2]), rotate('y', yaw), rotate('z', -0.3)); if (t < 0.72) kranok(g, 0.17 * (1 - t * 0.5), 0.02, gold()); g.end(); g.at(translate(p[0], p[1] + thick(t) * 0.55, p[2]), rotate('y', yaw), scale(0.9, 0.62, 1)).torus(thick(t) * 0.93, 0.016, { color: belly, gloss: 0.8 }, 14).end(); }
  // หัวหันออกจากลำตัว
  const h = path(0), k = path(0.03), yaw = Math.atan2(-(h[2] - k[2]), h[0] - k[0]);
  g.at(translate(h[0], h[1] + 0.05, h[2]), rotate('y', yaw));
  g.at(scale(1.35, 0.85, 1)).sphere(0.2, jade(skin), 18).end().at(translate(0.2, -0.04, 0), scale(1.25, 0.6, 0.85)).sphere(0.15, jade(skin), 14).end().at(translate(0.17, -0.11, 0), rotate('z', -0.22), scale(1.3, 0.35, 0.75)).sphere(0.14, { color: belly, gloss: 0.8 }, 12).end();
  for (const s of [1, -1]) { g.at(translate(0.12, 0.1, s * 0.13)).sphere(0.052, glow('#FFF27A'), 10).end().at(translate(0.155, 0.11, s * 0.15)).sphere(0.024, lacquer('#160A20'), 8).end(); g.at(translate(0.3, -0.07, s * 0.07), rotate('x', Math.PI)).cone(0.02, 0.09, matte('#FFFFFF', 0.8), 7).end(); g.at(translate(-0.1, 0.02, s * 0.15), rotate('y', s * -0.5), rotate('z', 1.0)); kranok(g, 0.3, 0.03, gold()); g.end(); }
  for (const [x, z, r] of [[0.06, 0.3, 0.25], [-0.04, 0.4, 0.05], [-0.14, 0.3, 0.45]]) { g.at(translate(x, 0.14, 0), rotate('z', r)); kranok(g, z, 0.035, gold('#FFD777')); g.end(); }
  g.tube((t) => [0.36 + t * 0.2, -0.09 - t * 0.03, Math.max(0, t - 0.6) * 0.16], () => 0.013, lacquer('#E5354A'), 8, 5).tube((t) => [0.36 + t * 0.2, -0.09 - t * 0.03, Math.max(0, t - 0.6) * -0.16], () => 0.013, lacquer('#E5354A'), 8, 5);
  g.end();
}
function ladderGeo(g: Geo, from: number, to: number, rail: Paint, rung: Paint) {
  const path = ladderAt(from, to), a = at(from), b = at(to), L = Math.hypot(b[0] - a[0], b[2] - a[2]), nx = -(b[2] - a[2]) / L, nz = (b[0] - a[0]) / L, W = 0.22;
  for (const s of [1, -1]) { g.tube((t) => { const p = path(mix(-0.02, 1.02, t)); return [p[0] + nx * W * s, p[1], p[2] + nz * W * s]; }, () => 0.05, rail, Math.round(L * 5) + 8, 9); for (const t of [0, 1]) { const p = path(t); g.at(translate(p[0] + nx * W * s, p[1], p[2] + nz * W * s)).sphere(0.075, gold('#FFD777'), 10).end(); } }
  const n = Math.round(L * 2.7);
  for (let i = 1; i < n; i++) { const p = path(i / n); g.tube((t) => [p[0] + nx * W * (t * 2 - 1), p[1] + 0.02, p[2] + nz * W * (t * 2 - 1)], () => 0.037, rung, 2, 7); }
}

const edge = (g: Geo, f: () => void) => around(4, (a) => { g.at(rotate('y', a)); f(); g.end(); });
const SKINS: Record<SnakeBoard, Skin> = {
  river: {
    look: { scenic: 8, top: '#2E8BFF', horizon: '#D9F0FF', skyLight: '#C8E0FF', groundLight: '#9FA878', fog: [500, 900], sun: [-0.5, 0.95, 0.45] }, dust: '#FFFFFF',
    tiles: [matte('#FFF3D6', 0.5), matte('#6CC7B8', 0.6)], ink: ['#1F7F75', '#FFFFFF'], rail: wood('#C99A4E', 0.6), rung: wood('#E8C07A', 0.6), snakes: [['#23A06B', '#FFE79A'], ['#2F7BE0', '#D8F0FF'], ['#E0662E', '#FFE3B0'], ['#8B4BD9', '#F3D9FF']],
    frame(g) {
      g.at(translate(0, -0.3, 0)).box(11.3, 0.4, 11.3, wood('#8A5A34', 0.6), 0.12, 2).end();
      edge(g, () => { g.at(translate(5.4, -0.05, 0)).box(0.62, 0.34, 11.4, wood('#A8703E', 0.7), 0.13, 3).end(); for (let k = -5; k <= 5; k++) { g.at(translate(5.4, 0.13, k)); around(6, (a) => { g.at(rotate('y', a)); petal(g, jade(k & 1 ? '#FF8FD0' : '#FFD6EE'), 0.02, 0.17, 0, 0.13, 0.075, -0.05, 0.6); g.end(); }); g.at(translate(0, 0.06, 0)).sphere(0.05, glow('#FFE88A'), 8).end().end(); } });
      g.at(translate(0, -0.75, 0)).box(12.4, 0.35, 12.4, wood('#6B4528', 0.4), 0.1, 2).end();
      const rnd = seeded(6); for (let i = 0; i < 46; i++) { const a = rnd() * 6.28, d = 8.2 + rnd() * 9, x = Math.cos(a) * d, z = Math.sin(a) * d; g.at(translate(x, -1.05, z)).cylinder(0.5 + rnd() * 0.4, 0.03, matte('#3F9E48', 0.5), 0.01, 14).end(); if (i % 3 === 0) { g.at(translate(x, -1.02, z), scale(1.7)); around(8, (b) => { g.at(rotate('y', b)); petal(g, jade(i & 1 ? '#FF8FD0' : '#FFFFFF'), 0.03, 0.22, 0, 0.26, 0.1, 0); g.end(); }); g.at(translate(0, 0.1, 0)).sphere(0.06, gold(), 8).end().end(); } }
    }, props: [],
  },
  temple: {
    look: { scenic: 5, top: '#000000', horizon: '#6A2430', skyLight: '#E8B9A8', groundLight: '#B5613A', fog: [500, 900], sun: [-0.5, 0.9, 0.4] }, dust: '#FFD98A',
    tiles: [marble('#F6EAD2', 0.8), matte('#B3283C', 0.7)], ink: ['#A3142A', '#FFE3A0'], rail: gold('#E8B040'), rung: gold('#FFD777'), snakes: [['#1F9A5C', '#FFE79A'], ['#2A6FD0', '#FFE79A'], ['#7A3FC8', '#FFE79A'], ['#D9632A', '#FFE79A']],
    frame(g) {
      g.at(translate(0, -0.35, 0)).box(11.4, 0.5, 11.4, gold('#D99A2E'), 0.1, 2).end();
      edge(g, () => { g.at(translate(5.38, -0.03, 0)).box(0.5, 0.32, 11.3, lacquer('#7A1022'), 0.12, 3).end(); for (let k = -10; k <= 10; k++) { g.at(translate(5.62, -0.2, k * 0.53), rotate('z', -0.35)); petal(g, gold(k & 1 ? '#FFC247' : '#FFD777'), 0, 0.1, 0, 0.42, 0.2, 0, 1); g.end(); } g.at(translate(5.5, -0.85, 0)).box(1.6, 0.6, 12.6, lacquer('#5E0B19'), 0.1, 2).end(); });
    }, props: PROPS.royal,
  },
  cave: {
    look: { scenic: 7, top: '#000000', horizon: '#0A3A44', skyLight: '#8FD8E8', groundLight: '#3A7A86', fog: [500, 900], sun: [-0.35, 0.95, 0.4] }, dust: '#9CFFE8',
    tiles: [marble('#D6EDE4', 0.8), marble('#2E6A7C', 0.8)], ink: ['#1C5A6C', '#C8FFF2'], rail: jade('#7CF5E0'), rung: glow('#BFFFF2'), snakes: [['#FF5A8A', '#FFE3EF'], ['#8F7BFF', '#E8E0FF'], ['#FF8A3D', '#FFE9C8'], ['#3FE07A', '#F0FFD8']],
    frame(g) {
      g.at(translate(0, -0.13, 0)).box(10.1, 0.14, 10.1, glow('#3FE6C8'), 0.02, 1).end();
      edge(g, () => { g.at(translate(5.42, -0.1, 0)).box(0.7, 0.46, 11.5, marble('#5E7F86', 0.4), 0.16, 3).end(); for (let k = -5; k <= 5; k++) g.at(translate(5.42, 0.13, k), rotate('y', Math.PI / 4)).box(0.22, 0.04, 0.22, glow(k & 1 ? '#7CF5E0' : '#FFD36B'), 0.01, 1).end(); });
      g.at(translate(0, -0.5, 0)).lathe([[0, -5], [2, -3.6], [4.5, -2], [7, -0.7], [8.2, -0.1], [7.9, 0.1], [0, 0.2]], marble('#42535E', 0.2), 17).end();
      const rnd = seeded(23); for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.28, d = 7.1 + rnd() * 0.6; if (Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) * d < 6.1) continue; g.at(translate(Math.cos(a) * d, -0.45, Math.sin(a) * d), rotate('y', a), rotate('z', (rnd() - 0.5) * 0.6)).lathe([[0.1, 0], [0.18, 0.6], [0.18, 0.6], [0, 1 + rnd()]], jade(['#8F7BFF', '#3FE0E8', '#FF7FC4'][i % 3]), 6).end(); }
    }, props: PROPS.himmapan,
  },
};

interface RigMesh { rig: Rig; body: Mesh; arm: Mesh; thigh: Mesh; shin: Mesh }
interface Token { pos: number; color: Vec3; outfit: string; away: boolean; move: SnakeMove | null; start: number; heard: number; spot: [number, number] }

export class SnakesScene {
  private r: Renderer; private skin: Skin;
  private board: Mesh; private halo: Mesh; private dice: Mesh; private ring: Mesh;
  private props: { mesh: Mesh; x: number; z: number }[];
  private rigs = new Map<string, RigMesh>();
  private tokens = new Map<string, Token>();
  private sparks = new Sparks();
  private roll: { dice: number[]; start: number } | null = null;
  private turn = ''; private winner: string | null = null; private boardId: SnakeBoard;
  private frame = 0; private last = performance.now(); private started = performance.now(); private zoom = 1.3;
  private yaw = 0; private yawTo = 0; private pitch = 0.35; private pitchTo = 1.02;
  private focus: Vec3 = [0, 0, 0];
  private watcher: ResizeObserver;
  private onSound: (s: SnakesSound) => void;

  constructor(canvas: HTMLCanvasElement, board: SnakeBoard, onSound: (s: SnakesSound) => void) {
    this.onSound = onSound;
    this.boardId = board;
    const skin = this.skin = SKINS[board], r = this.r = new Renderer(canvas, skin.look), g = new Geo();
    for (let n = 1; n <= 100; n++) { const [x, , z] = at(n), dark = (squareAt(n).col + squareAt(n).row) & 1, last = n === 100; g.at(translate(x, -0.09, z)).box(0.965, 0.18, 0.965, last ? gold() : skin.tiles[dark], 0.05, 2).end(); numeral(g, n, x - 0.25 + (n > 99 ? 0.07 : 0), z - 0.31, 0.2, matte(last ? '#7A1022' : skin.ink[dark], 0.1)); }
    g.at(translate(-6.05, -0.1, 4.5)).box(1.05, 0.2, 1.3, gold('#E8B040'), 0.09, 3).end(); // จุดเริ่ม
    { const [x, , z] = at(100); g.at(translate(x + 0.1, 0, z + 0.12)).star(0.27, 0.03, glow('#FFF3B0')).end(); }
    skin.frame(g);
    let i = 0;
    for (const [from, to] of Object.entries(jumpsOf(board))) if (to > Number(from)) ladderGeo(g, Number(from), to, skin.rail, skin.rung); else snakeGeo(g, Number(from), to, skin.snakes[i++ % 4]);
    this.board = r.upload(g);
    this.props = skin.props.map((p) => { const q = new Geo().at(translate(p.x * 1.12, 0, p.z * 1.12)); p.build(q); return { mesh: r.upload(q), x: p.x * 1.12, z: p.z * 1.12 }; });
    this.halo = r.upload(new Geo().halo());
    this.dice = r.upload(diceGeo());
    this.ring = r.upload(new Geo().torus(0.42, 0.045, { color: '#FFFFFF', tint: true, glow: true }, 32));
    this.watcher = new ResizeObserver(() => r.resize(canvas.clientWidth, canvas.clientHeight, 2.2e6));
    this.watcher.observe(canvas);
    r.resize(canvas.clientWidth, canvas.clientHeight, 2.2e6);
    const loop = (now: number) => { this.frame = requestAnimationFrame(loop); const dt = Math.min(100, now - this.last); this.last = now; r.adapt(dt); this.draw(now, dt); };
    this.frame = requestAnimationFrame(loop);
  }
  private rig(outfit: string) { let m = this.rigs.get(outfit); if (!m) { const g = hero(outfit); this.rigs.set(outfit, m = { rig: g, body: this.r.upload(g.body), arm: this.r.upload(g.arm), thigh: this.r.upload(g.thigh), shin: this.r.upload(g.shin) }); } return m; }

  /** first คือภาพแรกหลังเปิดหน้า ไม่ต้องเล่นการเดินครั้งล่าสุดซ้ำ */
  setState(list: Walker[], turn: string, move: SnakeMove | null, winner: string | null, first: boolean) {
    const now = performance.now();
    list.forEach((w) => {
      const old = this.tokens.get(w.id), t: Token = old ?? { pos: w.pos, color: rgb(w.color), outfit: '', away: false, move: null, start: 0, heard: 0, spot: [0, 0] };
      t.color = rgb(w.color); t.outfit = w.outfit ?? ''; t.away = w.away;
      if (move?.by === w.id && !first && t.move?.seq !== move.seq && move.seq > 0 && old) { t.move = move; t.start = now; t.heard = 0; this.roll = { dice: move.dice, start: now }; this.onSound('roll'); }
      t.pos = w.pos;
      this.tokens.set(w.id, t);
    });
    for (const id of this.tokens.keys()) if (!list.some((w) => w.id === id)) this.tokens.delete(id);
    // หลายคนในช่องเดียวกันยืนเรียงเป็นวง
    const by = new Map<number, Token[]>();
    for (const t of this.tokens.values()) by.set(t.pos, [...(by.get(t.pos) ?? []), t]);
    for (const group of by.values()) group.forEach((t, i) => { const a = (i / group.length) * 6.28 + 0.6, d = group.length > 1 ? (t.pos ? 0.27 : 0.4) : 0; t.spot = [Math.cos(a) * d, Math.sin(a) * d + 0.08]; });
    if (move && !this.roll) this.roll = { dice: move.dice, start: -1e9 };
    this.turn = turn;
    if (winner && !this.winner) { this.onSound('win'); for (let k = 0; k < 5; k++) setTimeout(() => this.sparks.burst([(Math.random() - 0.5) * 8, 2, (Math.random() - 0.5) * 8], 30, 3.4, rgb(['#FFD36B', '#FF6FB5', '#5AC8FF'][k % 3]), 0.2), k * 350); }
    this.winner = winner;
  }
  orbit(dx: number, dy: number) { this.yawTo = clamp(this.yawTo - dx * 0.005, -0.9, 0.9); this.pitchTo = clamp(this.pitchTo + dy * 0.004, 0.35, 1.4); }
  resetCamera() { this.yawTo = 0; this.pitchTo = 1.02; }

  /** ตำแหน่ง ทิศ และท่าทางของตัวเดิน ณ เวลานี้ */
  private pose(t: Token, now: number): { p: Vec3; yaw: number; act: 'idle' | 'walk' | 'climb' | 'slide'; k: number } {
    const home = at(t.pos), rest: Vec3 = [home[0] + t.spot[0], 0, home[2] + t.spot[1]], m = t.move, ms = now - t.start - ROLL_MS;
    if (!m) return { p: rest, yaw: 0, act: 'idle', k: 0 };
    const stops = [m.path[0] - 1, ...m.path];
    if (ms < 0) return { p: at(stops[0]), yaw: 0, act: 'idle', k: 0 };
    const step = Math.floor(ms / STEP_MS);
    if (step < m.path.length) {
      if (t.heard <= step) { t.heard = step + 1; this.onSound('step'); }
      const k = (ms % STEP_MS) / STEP_MS, a = at(stops[step]), b = at(stops[step + 1]);
      return { p: [mix(a[0], b[0], k), Math.sin(k * Math.PI) * 0.34, mix(a[2], b[2], k)], yaw: Math.atan2(b[0] - a[0], b[2] - a[2]), act: 'walk', k };
    }
    const after = ms - m.path.length * STEP_MS - 160;
    if (m.jump && after < JUMP_MS) {
      const k = clamp(after / (JUMP_MS - 200)), up = m.jump.to > m.jump.from, path = up ? ladderAt(m.jump.from, m.jump.to) : snakePath(m.jump.from, m.jump.to);
      if (after > 0 && t.heard < 99) { t.heard = 99; this.onSound(up ? 'climb' : 'slide'); }
      const e = up ? k : k * k * (3 - 2 * k), p = path(e), q = path(Math.min(1, e + 0.02)), d = normalize(sub(q, p));
      return { p: [p[0], p[1] + (up ? 0.03 : 0.12) * clamp(Math.min(k, 1 - k) * 12), p[2]], yaw: Math.atan2(d[0], d[2]), act: up ? 'climb' : 'slide', k };
    }
    const end = at(m.jump?.to ?? m.path.at(-1)!), s = easeOut(clamp((after - (m.jump ? JUMP_MS : 0)) / 260));
    return { p: [mix(end[0], rest[0], s), 0, mix(end[2], rest[2], s)], yaw: 0, act: 'idle', k: s };
  }

  private draw(now: number, dt: number) {
    if (!this.r.width) return;
    const t = (now - this.started) / 1000, aspect = this.r.width / this.r.height, ease = 1 - Math.exp(-dt / 150);
    this.yaw += (this.yawTo + Math.sin(t * 0.25) * 0.03 + (this.winner ? Math.sin(t * 0.5) * 0.4 : 0) - this.yaw) * ease;
    this.pitch += (this.pitchTo - this.pitch) * (t < 2.5 ? 1 - Math.exp(-dt / 600) : ease);
    this.zoom += (1 - this.zoom) * (1 - Math.exp(-dt / 500));
    const active = this.tokens.get(this.turn), pose = active ? this.pose(active, now) : null, moving = !!pose && pose.act !== 'idle';
    // เข้าใกล้คนที่กำลังเดินเล็กน้อย
    const want: Vec3 = moving ? [pose.p[0] * 0.3, 0, pose.p[2] * 0.3] : [0, 0, 0];
    for (let i = 0; i < 3; i++) this.focus[i] += (want[i] - this.focus[i]) * (1 - Math.exp(-dt / 420));
    const fov = 0.6, lift = aspect < 0.8 ? 0.16 : 0, pitch = Math.min(1.42, this.pitch + lift), half = Math.tan(fov / 2), dist = Math.max(6.6 / (half * aspect) + 2.6, (5.9 * Math.sin(pitch) + 1.6) / half * 1.12 + 2.4) * this.zoom * (1 - 0.06 * Math.hypot(...this.focus) / 1.5);
    const target: Vec3 = [this.focus[0] - 0.3, -0.2, this.focus[2] + (aspect < 0.8 ? 0.4 : 0.6)], eye: Vec3 = [target[0] + Math.sin(this.yaw) * Math.cos(pitch) * dist, target[1] + Math.sin(pitch) * dist, target[2] + Math.cos(this.yaw) * Math.cos(pitch) * dist];
    const f = normalize(sub(target, eye)), items: Item[] = [{ mesh: this.board }];
    for (const p of this.props) { const a = clamp(((p.x - eye[0]) * f[0] - eye[1] * f[1] + (p.z - eye[2]) * f[2] - (dist - 7)) / 3); if (a > 0.02) items.push({ mesh: p.mesh, alpha: a, shadow: false }); }

    for (const [id, tok] of this.tokens) {
      const { p, yaw, act, k } = this.pose(tok, now), m = this.rig(tok.outfit), size = act === 'idle' && Math.hypot(...tok.spot) > 0.15 ? 0.62 : 0.78, party = this.winner === id;
      const ph = act === 'walk' ? k * 6.28 : t * 3 + tok.pos, stride = act === 'walk' ? 0.9 : act === 'climb' ? 0.7 : 0.04, y = p[1] + (party ? Math.abs(Math.sin(t * 6)) * 0.35 : 0);
      const lie = act === 'slide' ? -1.15 : act === 'climb' ? 0.55 : 0, base: Mat4 = chain(translate(p[0], y, p[2]), rotate('y', yaw + (party ? t * 3 : 0)), scale(size * (tok.away ? 0.85 : 1)));
      const wave = act === 'climb' ? now / 70 : ph, body = chain(base, translate(0, act === 'slide' ? -0.35 : 0, 0), rotate('x', lie)), tint = tok.color, alpha = tok.away ? 0.45 : undefined;
      items.push({ mesh: m.body, model: body, tint, alpha });
      for (const s of [1, -1]) {
        const w = Math.sin(wave) * s, armX = party || act === 'slide' ? -2.6 : act === 'climb' ? -2.1 + w * 0.6 : w * stride;
        items.push({ mesh: m.arm, model: chain(body, translate(s * m.rig.shoulder[0], m.rig.shoulder[1], 0), rotate('z', s * 0.25), rotate('x', armX)), tint, alpha });
        const thigh = chain(body, translate(s * m.rig.hipX, m.rig.hip, 0), rotate('x', act === 'slide' ? -0.35 : -w * stride - lie * 0.5));
        items.push({ mesh: m.thigh, model: thigh, tint, alpha }, { mesh: m.shin, model: chain(thigh, translate(0, -m.rig.knee, 0), rotate('x', act === 'walk' || act === 'climb' ? 0.2 + Math.max(0, w) * 0.9 : 0.06)), tint, alpha });
      }
      if (act === 'idle' && !party) { const on = id === this.turn && !this.winner, w = on ? 1 + Math.sin(t * 5) * 0.08 : size; items.push({ mesh: this.ring, model: chain(translate(p[0], on ? 0.05 : 0.03, p[2]), scale(w, 0.6, w)), tint, alpha, shadow: false }); }
      if (act === 'slide' && Math.random() < dt / 40) this.sparks.burst([p[0], p[1] + 0.1, p[2]], 1, 0.8, [0.9, 1, 0.8], 0.12);
      if (act === 'climb' && Math.random() < dt / 50) this.sparks.burst([p[0], p[1] + 0.2, p[2]], 1, 0.7, rgb('#FFD36B'), 0.12);
    }
    if (this.roll) this.roll.dice.forEach((v, i) => {
      const q = clamp((now - this.roll!.start) / (ROLL_MS - 150)), left = (1 - q) ** 2, x = this.roll!.dice.length > 1 ? (i ? 0.75 : -0.75) : 0;
      const model = chain(translate(x + left * 4, 0.55 + Math.abs(Math.cos(q * 7.85)) * left * 4, 6.75 - left * 3), rotate('y', 0.4 + i + left * 9), rotate('x', left * 14), rotate('z', left * 11), scale(0.95), FACE_UP[v]);
      items.push({ mesh: this.dice, model });
    });
    const rnd = seeded(77), dust = rgb(this.skin.dust);
    for (let i = 0; i < 24; i++) { const a = rnd() * 6.28, d = 4 + rnd() * 9, y = (rnd() * 8 + t * 0.14 * (0.5 + rnd())) % 8; items.push({ mesh: this.halo, model: billboard([Math.cos(a) * d + Math.sin(t * 0.4 + i) * 0.5, y, Math.sin(a) * d], 0.06 + rnd() * 0.09, eye), tint: dust, alpha: (0.3 + rnd() * 0.5) * (0.6 + 0.4 * Math.sin(t * 2 + i)), glow: true }); }
    this.sparks.draw(items, this.halo, eye, dt);
    this.r.draw({ projection: perspective(fov, aspect, 0.5, 500), eye, target, shadowCenter: [0, 0, 0], shadowRadius: 9.6, items, time: t });
  }
  dispose() { cancelAnimationFrame(this.frame); this.watcher.disconnect(); this.r.dispose(); }
}
