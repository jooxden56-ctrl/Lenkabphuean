import { COOLDOWN, DROP_Y, FRUITS, HALF, LINE, RADII, SHAKE, dropX, type FruitState } from '../../shared/solo/fruit.ts';
import { Geo, chain, perspective, rgb, rotate, scale, translate, type Vec3 } from '../gl/geo.ts';
import { Renderer, type Item, type Mesh } from '../gl/renderer.ts';
import { Sparks, billboard, clamp, easeOut, mix } from '../gl/sculpt.ts';
import { fruitGeo, jarGeo, standGeo, tableGeo } from './fruitModels.ts';
import type { SoloFrame, SoloScene } from './scene.ts';

export type FruitSound = 'drop' | 'merge' | 'first' | 'shake' | 'spill';
export const FRUIT_COLORS = ['#B9D648', '#D2A05A', '#E23A4E', '#7A2B62', '#E8404A', '#FF9A2E', '#F0337E', '#C21F3A', '#9A6A40', '#4FA84E', '#C9BE45'];
const DEPTH = 1.98;

export class FruitScene implements SoloScene<FruitState> {
  private r: Renderer;
  private fruits: Mesh[]; private jar: Mesh; private stand: Mesh; private table: Mesh; private halo: Mesh; private beam: Mesh; private line: Mesh; private ring: Mesh;
  private sparks = new Sparks();
  private rings: { p: Vec3; size: number; start: number; color: Vec3 }[] = [];
  private pops = new Map<number, number>();
  private time = 0; private aimX = 0; private shake = 0; private danger = 0;
  private onSound: (s: FruitSound, n: number) => void;
  private onPop: (x: number, y: number, kind: number, chain: number) => void;
  private watcher: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, onSound: (s: FruitSound, n: number) => void, onPop: (x: number, y: number, kind: number, chain: number) => void = () => {}) {
    this.onSound = onSound;
    this.onPop = onPop;
    const r = this.r = new Renderer(canvas, { scenic: 8, top: '#3F9BFF', horizon: '#DDF2FF', skyLight: '#D5E4F5', groundLight: '#C09A72', fog: [500, 900], sun: [0.5, 0.95, 0.75] });
    this.fruits = FRUITS.map((_, k) => r.upload(fruitGeo(k)));
    this.jar = r.upload(jarGeo(HALF, LINE + 0.6, DEPTH));
    this.stand = r.upload(standGeo(HALF, LINE + 0.6, DEPTH));
    this.table = r.upload(tableGeo());
    this.halo = r.upload(new Geo().halo());
    this.beam = r.upload(new Geo().cylinder(0.035, 1, { color: '#FFFFFF', tint: true, glow: true }, 0.004, 8));
    this.ring = r.upload(new Geo().at(rotate('x', Math.PI / 2)).torus(1, 0.05, { color: '#FFFFFF', tint: true, glow: true }, 36).end());
    const dash = new Geo(); for (let i = 0; i < 17; i++) dash.at(translate(-HALF + 0.2 + i * ((HALF * 2 - 0.4) / 16), LINE, DEPTH - 0.1)).box(0.24, 0.055, 0.03, { color: '#FF2F4A', glow: true }, 0.01, 1).end();
    this.line = r.upload(dash);
    this.watcher = new ResizeObserver(() => r.resize(canvas.clientWidth, canvas.clientHeight, 2.2e6));
    this.watcher.observe(canvas);
    r.resize(canvas.clientWidth, canvas.clientHeight, 2.2e6);
  }
  /** ตำแหน่งนิ้วบนจอเป็นจุดเล็ง 0–1000 */
  aimAt(px: number, kind: number) {
    const a = this.r.project([-1, DROP_Y, 0]), b = this.r.project([1, DROP_Y, 0]);
    if (!a || !b) return 500;
    const x = -1 + ((px - a.x) / (b.x - a.x)) * 2, room = HALF - RADII[kind] - 0.02;
    return Math.round(clamp((x + room) / (room * 2)) * 1000);
  }

  render({ s, extra, dt, phase, aim }: SoloFrame<FruitState>) {
    this.r.adapt(dt);
    const now = (this.time += dt) / 1000, playing = phase === 'play' && !s.over;
    for (const e of s.events) this.react(e.type, e.x ?? 0, e.y ?? 0, e.z ?? 0, e.n ?? 0, s);
    this.shake *= Math.exp(-dt / 260);

    const aspect = this.r.width / this.r.height, fov = 0.5, half = Math.tan(fov / 2);
    // เห็นทั้งโถและลูกที่รอหย่อนเสมอ จอตั้งเผื่อแถบคะแนนด้านบน
    const tall = aspect < 0.8, dist = Math.max((tall ? 7.4 : 6.6) / half, (HALF + 0.75) / (half * aspect)) + DEPTH;
    const sway = phase === 'ready' ? Math.sin(now * 0.4) * 0.3 : Math.sin(now * 0.35) * 0.035, jolt = Math.sin(now * 55) * this.shake * 0.25;
    const target: Vec3 = [jolt, tall ? (phase === 'ready' ? -0.6 : 4.9) : 4.65, 0], eye: Vec3 = [Math.sin(sway) * dist + jolt, 4.65 + dist * 0.13, Math.cos(sway) * dist];
    const items: Item[] = [{ mesh: this.table }, { mesh: this.stand, model: translate(jolt, 0, 0), shadow: false }, { mesh: this.jar, model: translate(jolt, 0, 0), alpha: 0.13, shadow: false }];

    let highest = 0;
    for (const b of s.balls) {
      const q = phase === 'play' && !s.over ? extra : 1, x = mix(b.ox, b.x, q), y = mix(b.oy, b.y, q), a = mix(b.oa, b.a, q), pop = this.pops.get(b.id);
      if (b.age > 60) highest = Math.max(highest, b.y + b.r);
      let k = 1;
      if (pop !== undefined) { const p = (this.time - pop) / 380; if (p >= 1) this.pops.delete(b.id); else k = 1 + Math.sin(p * Math.PI * 2.5) * 0.16 * (1 - p); }
      const v = clamp(Math.abs(b.vy) / 26) * 0.1, size = b.r * k * 1.01;
      const warn = b.over > 25 ? Math.sin(now * 22) * 0.05 : 0;
      items.push({ mesh: this.fruits[b.kind], model: chain(translate(x + jolt, y, 0), scale(1 - v + warn, 1 + v + warn, 1), rotate('z', a), scale(size)) });
    }
    if (playing) {
      const kind = s.now, to = dropX(aim, kind);
      this.aimX += (to - this.aimX) * (1 - Math.exp(-dt / 45));
      const ready = 1 - s.wait / COOLDOWN, grow = easeOut(clamp(ready * 1.3));
      items.push({ mesh: this.fruits[kind], model: chain(translate(this.aimX, DROP_Y + Math.sin(now * 3) * 0.05 + (1 - grow) * 0.8, 0), rotate('z', Math.sin(now * 2) * 0.07), scale(RADII[kind] * Math.max(0.05, grow))) });
      let floor = 0;
      for (const b of s.balls) { const dx = Math.abs(b.x - this.aimX); if (dx < b.r) floor = Math.max(floor, b.y + Math.sqrt(b.r * b.r - dx * dx)); }
      const h = DROP_Y - RADII[kind] - floor;
      if (h > 0.1 && s.wait === 0) { items.push({ mesh: this.beam, model: chain(translate(this.aimX, floor, 0), scale(1, h, 1)), tint: [1, 0.95, 0.8], alpha: 0.4, glow: true }); items.push({ mesh: this.halo, model: billboard([this.aimX, floor, 0.3], 0.5, eye), tint: [1, 0.9, 0.6], alpha: 0.55, glow: true }); }
    }
    this.danger += ((highest > LINE - 1.3 ? 1 : 0) - this.danger) * (1 - Math.exp(-dt / 200));
    items.push({ mesh: this.line, model: translate(jolt, 0, 0), alpha: clamp(0.55 + this.danger * (0.25 + Math.sin(now * 9) * 0.3), 0, 0.99), shadow: false });
    this.rings = this.rings.filter((q) => this.time - q.start < 480);
    for (const q of this.rings) { const p = easeOut((this.time - q.start) / 480); items.push({ mesh: this.ring, model: chain(translate(...q.p), scale(q.size * (0.8 + p * 0.9))), tint: q.color, alpha: (1 - p) * 1.2, glow: true }, { mesh: this.halo, model: billboard(q.p, q.size * (1.6 + p), eye), tint: q.color, alpha: (1 - p) * 0.7, glow: true }); }
    this.sparks.draw(items, this.halo, eye, dt, 9);
    this.r.draw({ projection: perspective(fov, aspect, 1, 400), eye, target, shadowCenter: [0, 3.5, 0], shadowRadius: 10.5, items, time: now });
  }

  private react(type: string, x: number, y: number, kind: number, n: number, s: FruitState) {
    if (type === 'merge') {
      const color = rgb(FRUIT_COLORS[Math.min(kind, FRUITS.length - 1)]), size = RADII[Math.min(kind, FRUITS.length - 1)];
      this.rings.push({ p: [x, y, size * 0.6], size, start: this.time, color });
      this.sparks.burst([x, y, size * 0.7], 8 + kind * 3, 2 + kind * 0.4, color, 0.18 + kind * 0.02);
      const born = s.balls.filter((b) => b.kind === kind).sort((a, b) => b.id - a.id)[0];
      if (born) this.pops.set(born.id, this.time);
      if (kind >= 7) this.shake = 0.3 + (kind - 7) * 0.2;
      const at = this.r.project([x, y + size * 0.6, size]);
      if (at) this.onPop(at.x, at.y, kind, n);
      this.onSound('merge', kind);
    } else {
      if (type === 'shake') this.shake = 1.1;
      if (type === 'spill') { this.shake = 0.8; this.sparks.burst([x, y, 1], 40, 5, rgb('#FF5B6B'), 0.25); }
      this.onSound(type as FruitSound, n);
    }
  }
  dispose() { this.watcher.disconnect(); this.r.dispose(); }
}
export { SHAKE };
