import { DT, HZ } from '../../shared/solo/core.ts';
import { LANE, STUMBLE_TICKS, ZONE, type ObstacleKind, type PowerKind, type RunnerState } from '../../shared/solo/runner.ts';
import { Geo, chain, perspective, rgb, rotate, scale, translate, type Mat4, type Vec3 } from '../gl/geo.ts';
import { Renderer, type Item, type Mesh, type Tone } from '../gl/renderer.ts';
import { Sparks, billboard, clamp, easeOut, mix, mix3 } from '../gl/sculpt.ts';
import { CHUNK, CHUNKS, coinGeo, gate, hero, obstacleGeo, powerGeos, yaksha, type Rig } from './runnerModels.ts';
import type { SoloFrame, SoloScene } from './scene.ts';

export type RunnerSound = 'jump' | 'land' | 'slide' | 'dodge' | 'coin' | 'power' | 'smash' | 'stumble' | 'crash' | 'zone';
const tone = (top: string, horizon: string, skyLight: string, groundLight: string, mood: Vec3): Tone => ({ top: rgb(top), horizon: rgb(horizon), skyLight: rgb(skyLight), groundLight: rgb(groundLight), mood });
const TONES = [
  tone('#2E8BFF', '#D9F0FF', '#BFDCFF', '#A89878', [0, 0, 0]),
  tone('#5A55C8', '#FFC489', '#FFD9B8', '#C58E62', [0, 1, 0]),
  tone('#071038', '#1E7C86', '#8FCBE8', '#3E8C92', [1, 0, 0]),
];
const KINDS: ObstacleKind[] = ['low', 'high', 'block', 'mover'];
const zoneAt = (z: number) => Math.floor(Math.max(0, z) / ZONE) % 3;
interface RigMesh { rig: Rig; body: Mesh; arm: Mesh; thigh: Mesh; shin: Mesh }
interface Pose { phase: number; stride: number; lean: number; arms?: number; legs?: number; knees?: number }

export class RunnerScene implements SoloScene<RunnerState> {
  private r: Renderer;
  private chunks = new Map<string, Mesh>();
  private obstacles = new Map<string, Mesh>();
  private hero: RigMesh; private giant: RigMesh;
  private coin: Mesh; private powers: Record<PowerKind, Mesh>; private gate: Mesh; private halo: Mesh; private bubble: Mesh;
  private sparks = new Sparks();
  private flying: { p: Vec3; start: number }[] = [];
  private tint: Vec3;
  private onSound: (s: RunnerSound) => void;
  private time = 0;
  private turn = 0;
  private stride = 0;
  private lean = 0;
  private overAt = 0;
  private shake = 0;
  private giantGap = 3.4;
  private camX = 0;
  private lastZone = 0;
  private watcher: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, tint: string, outfit: string | undefined, onSound: (s: RunnerSound) => void) {
    this.tint = rgb(tint);
    this.onSound = onSound;
    const r = this.r = new Renderer(canvas, { scenic: 8, top: '#2E8BFF', horizon: '#D9F0FF', skyLight: '#BFDCFF', groundLight: '#A89878', fog: [70, 150], sun: [-0.55, 0.95, 0.5] });
    const rig = (g: Rig): RigMesh => ({ rig: g, body: r.upload(g.body), arm: r.upload(g.arm), thigh: r.upload(g.thigh), shin: r.upload(g.shin) });
    this.hero = rig(hero(outfit));
    this.giant = rig(yaksha());
    this.coin = r.upload(coinGeo());
    this.powers = { magnet: r.upload(powerGeos.magnet()), shield: r.upload(powerGeos.shield()), double: r.upload(powerGeos.double()) };
    this.gate = r.upload(gate());
    this.halo = r.upload(new Geo().halo());
    this.bubble = r.upload(new Geo().sphere(1, { color: '#7CC8FF', gloss: 1 }, 26));
    for (const v of [0, 1]) this.chunk(0, v);
    for (const k of KINDS) this.obstacle(k, 0);
    this.watcher = new ResizeObserver(() => r.resize(canvas.clientWidth, canvas.clientHeight, 2e6));
    this.watcher.observe(canvas);
    r.resize(canvas.clientWidth, canvas.clientHeight, 2e6);
  }
  // ปั้นเมื่อต้องใช้ครั้งแรก เปิดเกมจะได้เร็ว
  private chunk(zone: number, v: number) { const k = `${zone}${v}`; let m = this.chunks.get(k); if (!m) this.chunks.set(k, m = this.r.upload(CHUNKS[zone](v))); return m; }
  private obstacle(kind: ObstacleKind, zone: number) { const k = kind + zone; let m = this.obstacles.get(k); if (!m) this.obstacles.set(k, m = this.r.upload(obstacleGeo(kind, zone))); return m; }
  /** เตรียมฉากถัดไปทีละชิ้นล่วงหน้า ภาพจะได้ไม่สะดุดตอนเปลี่ยนฉาก */
  private prepare(z: number) {
    const next = (zoneAt(z) + 1) % 3;
    for (const v of [0, 1]) if (!this.chunks.has(`${next}${v}`)) return void this.chunk(next, v);
    for (const k of KINDS) if (!this.obstacles.has(k + next)) return void this.obstacle(k, next);
  }

  private drawRig(items: Item[], m: RigMesh, base: Mat4, p: Pose, tint?: Vec3) {
    const { rig } = m, bob = Math.abs(Math.cos(p.phase)) * 0.07 * p.stride;
    const body = chain(base, translate(0, bob, 0), rotate('x', p.lean), rotate('y', Math.sin(p.phase) * 0.12 * p.stride));
    items.push({ mesh: m.body, model: body, tint });
    for (const s of [1, -1]) {
      const wave = Math.sin(p.phase) * s, lift = Math.max(0, Math.cos(p.phase) * s);
      items.push({ mesh: m.arm, model: chain(body, translate(s * rig.shoulder[0], rig.shoulder[1], 0), rotate('z', s * 0.22), rotate('x', p.arms ?? wave * 0.95 * p.stride)), tint });
      const thigh = chain(body, translate(s * rig.hipX, rig.hip, 0), rotate('x', (p.legs ?? -wave * 0.95 * p.stride) - p.lean * 0.6));
      items.push({ mesh: m.thigh, model: thigh, tint }, { mesh: m.shin, model: chain(thigh, translate(0, -rig.knee, 0), rotate('x', p.knees ?? 0.12 + (lift * 1.35 + Math.max(0, wave) * 0.35) * p.stride)), tint });
    }
  }

  render({ s, extra, dt, phase }: SoloFrame<RunnerState>) {
    this.r.adapt(dt);
    const now = (this.time += dt) / 1000, sec = dt / 1000, playing = phase === 'play', running = !s.over;
    const z = s.z + (playing && running ? s.v * DT * extra : 0), y = Math.max(0, s.y + (s.y > 0 && playing ? s.vy * DT * extra : 0));
    const tx = s.lane * LANE, x = s.x === tx ? tx : s.x + clamp(tx - s.x, -15 * DT * extra, 15 * DT * extra);
    for (const e of s.events) this.react(e.type, [e.x ?? x, e.y ?? 0.8, -(e.z ?? z)], s);
    this.prepare(z);

    const idle = phase === 'ready';
    if (dt) this.stride += sec * (idle ? 9 : running ? 7.5 + s.v * 0.42 : 0);
    this.turn += ((idle ? 0 : 1) - this.turn) * (1 - Math.exp(-dt / 330));
    this.lean += (clamp((tx - x) * 0.35, -0.4, 0.4) - this.lean) * (1 - Math.exp(-dt / 60));
    this.shake *= Math.exp(-dt / 170);
    if (s.over && !this.overAt) this.overAt = this.time;
    if (!s.over) this.overAt = 0;
    const fall = s.over ? (this.time - this.overAt) / 1000 : 0;

    // สีฟ้าและแสงไล่จากฉากหนึ่งไปอีกฉาก
    const k = Math.floor(z / ZONE), into = z - k * ZONE, t = clamp((into - ZONE + 70) / 70);
    const a = TONES[k % 3], b = TONES[(k + 1) % 3];
    this.r.setTone({ top: mix3(a.top, b.top, t), horizon: mix3(a.horizon, b.horizon, t), skyLight: mix3(a.skyLight, b.skyLight, t), groundLight: mix3(a.groundLight, b.groundLight, t), mood: mix3(a.mood, b.mood, t) });
    if (k !== this.lastZone) { if (k > this.lastZone) this.onSound('zone'); this.lastZone = k; }

    // กล้อง: หน้าตัวละครตอนรอ แล้ววนไปอยู่ข้างหลังเมื่อเริ่มวิ่ง
    const aspect = this.r.width / this.r.height, tall = aspect < 1;
    this.camX += (x * 0.72 - this.camX) * (1 - Math.exp(-dt / 90));
    const swing = this.turn * this.turn * (3 - 2 * this.turn), pan = 0.42 + Math.sin(now * 0.5) * 0.12, angle = mix(pan, Math.PI, swing) - easeOut(clamp(fall / 1.4)) * 0.75;
    const back = mix(tall ? 6.6 : 4.6, tall ? 7.4 : 6.3, swing), up = mix(1.35, tall ? 4.5 : 3.7, swing) - fall * 0.35 * clamp(1 - fall / 2);
    const rattle = this.shake * Math.sin(now * 71) * 0.22, cx = this.camX * swing;
    const eye: Vec3 = [cx + Math.sin(angle) * back + rattle, up + y * 0.25 + rattle * 0.6, -z - Math.cos(angle) * back];
    const ahead = mix(0, tall ? 6.5 : 7, swing * (1 - clamp(fall / 0.8))), target: Vec3 = [cx * mix(1, 1.05, swing), mix(tall ? 1.35 : 1.15, 1.25, swing) + y * 0.2 - (tall ? mix(2.5, clamp(fall / 1.2) * 2.6, swing) : 0), -z - ahead]; // จอตั้งดันภาพขึ้น หลบการ์ดด้านล่าง
    const items: Item[] = [];
    for (let i = Math.floor((z - 24) / CHUNK); i <= Math.floor((z + 150) / CHUNK); i++) items.push({ mesh: this.chunk(zoneAt(i * CHUNK), Math.abs(i) & 1), model: translate(0, 0, -i * CHUNK), shadow: i * CHUNK < z + 45 });
    for (let i = Math.max(1, Math.floor((z - 20) / ZONE)); i * ZONE < z + 150; i++) items.push({ mesh: this.gate, model: translate(0, 0, -i * ZONE) });

    for (const o of s.obstacles) {
      if (o.z > z + 145 || o.z + o.len < z - 9 || (o.hit && !s.over && s.stumble === 0)) continue;
      const zone = zoneAt(o.z), slide = o.kind === 'mover' && playing && running && o.z - z < 32 ? 7 * DT * extra : 0, at: Vec3 = [o.lane * LANE, 0, -(o.z - slide)];
      const roll = o.kind === 'mover' && zone === 2;
      items.push({ mesh: this.obstacle(o.kind, zone), model: roll ? chain(translate(at[0], 1.08, at[2] - 1.5), rotate('x', o.z * 0.95)) : chain(translate(...at), translate(0, o.kind === 'mover' ? Math.abs(Math.sin(now * 19)) * 0.03 : 0, 0)), shadow: o.z < z + 45 });
    }
    for (const p of s.pickups) {
      if (p.got || p.z > z + 110) continue;
      const at: Vec3 = [p.lane * LANE, p.y + (p.kind === 'coin' ? 0 : Math.sin(now * 3) * 0.1), -p.z];
      items.push({ mesh: p.kind === 'coin' ? this.coin : this.powers[p.kind], model: chain(translate(...at), rotate('y', now * 3.2 + p.z * 0.35), scale(p.kind === 'coin' ? 1 : 1.5)), shadow: p.z < z + 30 });
      if (p.kind !== 'coin') items.push({ mesh: this.halo, model: billboard(at, 1.5, eye), tint: rgb(p.kind === 'magnet' ? '#FF6A7A' : p.kind === 'shield' ? '#5AA8FF' : '#FFD36B'), alpha: 0.6, glow: true });
    }
    // เหรียญที่ถูกดูดเข้าหาตัว
    this.flying = this.flying.filter((f) => this.time - f.start < 190);
    for (const f of this.flying) { const q = (this.time - f.start) / 190; items.push({ mesh: this.coin, model: chain(translate(mix(f.p[0], x, q), mix(f.p[1], y + 1, q), mix(f.p[2], -z, q)), rotate('y', now * 12), scale(1 - q * 0.6)), shadow: false }); }

    // ตัวเอก
    const slide = s.slide > 0 && s.y === 0, air = s.y > 0, tumble = easeOut(clamp(fall / 0.55));
    const flash = s.stumble > STUMBLE_TICKS - 50 && Math.sin(now * 40) > 0;
    const pose: Pose = s.over ? { phase: 0.6, stride: 0.5, lean: -0.2, arms: -2.4 * tumble, legs: -0.9 * tumble }
      : slide ? { phase: 0, stride: 0, lean: -0.95, arms: 1.1, legs: -1.05, knees: 0.25 }
      : air ? { phase: this.stride * 0.3, stride: 0.75, lean: 0.12, arms: -2.2 } : { phase: this.stride, stride: 1, lean: 0.2 };
    const base = s.over ? chain(translate(x, Math.sin(clamp(fall / 0.6) * Math.PI) * 0.9 + 0.14 * tumble, -z + tumble * 1.5), rotate('y', Math.PI), rotate('x', -1.45 * tumble))
      : chain(translate(x, y - (slide ? 0.36 : 0), -z), rotate('y', Math.PI - this.lean * 0.9), rotate('z', this.lean * 0.35));
    if (!flash) this.drawRig(items, this.hero, base, pose, this.tint);
    if (s.shield > 0 && !s.over) items.push({ mesh: this.bubble, model: chain(translate(x, y + 0.95, -z), scale(1.15 + Math.sin(now * 5) * 0.03)), alpha: s.shield < 90 && Math.sin(now * 24) > 0 ? 0.08 : 0.26, shadow: false });
    if (s.magnet > 0) for (let i = 0; i < 3; i++) { const q = (now * 1.6 + i / 3) % 1; items.push({ mesh: this.halo, model: billboard([x, y + 1, -z], 2.4 * (1 - q), eye), tint: rgb('#FF5A6E'), alpha: q * 0.3, glow: true }); }
    if (s.double > 0) items.push({ mesh: this.halo, model: billboard([x, y + 1, -z], 1.9, eye), tint: rgb('#FFC247'), alpha: 0.3 + Math.sin(now * 8) * 0.08, glow: true });

    // ยักษ์: โผล่ตอนเริ่มและตอนเราสะดุด
    const want = s.over ? 1.9 : idle ? 2.6 : s.stumble > 0 ? 1.7 : s.z < 26 ? 3.6 + s.z * 0.12 : 11;
    if (dt) this.giantGap += (want - this.giantGap) * (1 - Math.exp(-dt / (want < this.giantGap ? 240 : 900)));
    if (this.giantGap < 9.5) {
      const stop = s.over && this.giantGap < 2.3, gx = idle ? x - 2.1 : x + (x > 0.6 ? -1.7 : 1.7);
      this.drawRig(items, this.giant, chain(translate(gx, 0, -z + this.giantGap), rotate('y', Math.PI + (idle ? 0.12 : 0)), scale(1.55)),
        stop ? { phase: now * 2, stride: 0.12, lean: 0.12, arms: -2.5 + Math.sin(now * 7) * 0.35, legs: 0, knees: 0 } : { phase: this.stride * 0.62, stride: 1, lean: 0.26 });
    }
    if (running && !idle && s.y === 0 && playing && Math.random() < dt / 90) this.sparks.burst([x, 0.08, -z + 0.25], 1, 0.7, zoneAt(z) === 2 ? [0.3, 1, 0.85] : [0.8, 0.7, 0.55], 0.1);
    if (t > 0.5 ? k % 3 === 1 : k % 3 === 2) for (let i = 0; i < 26; i++) { const cell = Math.floor(z / 26) + (i % 2), h = (n: number) => { const q = Math.sin((i * 12.9 + cell * 78.2) * n) * 43758.5; return q - Math.floor(q); }; items.push({ mesh: this.halo, model: billboard([(h(1) - 0.5) * 16, 0.4 + h(2) * 4 + Math.sin(now + i) * 0.4, -(cell + h(3)) * 26], 0.12 + h(4) * 0.12, eye), tint: rgb(i & 1 ? '#9CFFE8' : '#FFE79A'), alpha: 0.5 + 0.4 * Math.sin(now * 2.4 + i * 1.7), glow: true }); }
    this.sparks.draw(items, this.halo, eye, dt);
    this.r.draw({ projection: perspective(tall ? 1.12 : 0.98, aspect, 0.2, 420), eye, target, shadowCenter: [0, 0, -z - (swing > 0.5 ? 9 : 0)], shadowRadius: 19, items, time: now, bend: 0.0011 * swing });
  }

  private react(type: string, at: Vec3, s: RunnerState) {
    if (type === 'coin') { this.onSound('coin'); if (s.magnet > 0) this.flying.push({ p: at, start: this.time }); else this.sparks.burst(at, 5, 1.6, rgb('#FFD36B'), 0.13); return; }
    if (type === 'power') this.sparks.burst(at, 26, 3, rgb('#9CD8FF'));
    if (type === 'smash') { this.shake = 0.7; this.sparks.burst([at[0], 1, at[2]], 40, 4.5, rgb('#7CC8FF'), 0.22); }
    if (type === 'stumble') { this.shake = 0.8; this.sparks.burst([at[0], 1, at[2]], 16, 2.5, rgb('#FFB36B')); }
    if (type === 'crash') { this.shake = 1.5; this.sparks.burst([at[0], 1, at[2]], 34, 4, rgb('#FFE79A'), 0.22); }
    this.onSound(type as RunnerSound);
  }
  dispose() { this.watcher.disconnect(); this.r.dispose(); }
}
export const seconds = (ticks: number) => Math.ceil(ticks / HZ);
