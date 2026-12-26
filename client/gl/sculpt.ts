import { Geo, cross, normalize, rotate, scale, sub, translate, type Mat4, type Paint, type Vec3 } from './geo.ts';
import type { Item, Mesh } from './renderer.ts';

/** เครื่องมือปั้นและจังหวะเคลื่อนไหวที่ใช้ร่วมกันทุกฉาก */
export const paint = (color: string, gloss = 0.6): Paint => ({ color, gloss });
export const glow = (color: string): Paint => ({ color, glow: true });
export const matte = (color: string, gloss = 0.12): Paint => ({ color, gloss });
export const around = (n: number, f: (a: number, i: number) => void) => { for (let i = 0; i < n; i++) f((i / n) * Math.PI * 2, i); };

export function seeded(seed: number) { return () => (seed = (seed * 48271) % 2147483647) / 2147483647; }

export function rock(g: Geo, r: number, color: string, seed: number) {
  const rnd = seeded(seed + 3);
  for (let i = 0; i < 5; i++) g.at(translate((rnd() - 0.5) * r, (rnd() - 0.5) * r * 0.7, (rnd() - 0.5) * r), rotate('y', rnd() * 6), rotate('x', rnd() * 6)).box(r * (0.9 + rnd() * 0.5), r * (0.8 + rnd() * 0.4), r * (0.9 + rnd() * 0.4), paint(color, 0.15), r * 0.28, 1).end();
}
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
export function bounce(t: number) { if (t < 0.55) return 1 - (t / 0.55) ** 2; const k = (t - 0.55) / 0.45; return Math.sin(k * Math.PI) * 0.13 * (1 - k * 0.5); }
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// ── วัสดุและลายไทย ──
export type Profile = [number, number][];
export const TAU = Math.PI * 2;
export const gold = (color = '#FFC247'): Paint => ({ color, gloss: 1, finish: 'metal' });
export const lacquer = (color: string): Paint => ({ color, gloss: 1 });
export const wood = (color: string, gloss = 0.35): Paint => ({ color, gloss, finish: 'wood' });
export const marble = (color: string, gloss = 0.9): Paint => ({ color, gloss, finish: 'marble' });
export const jade = (color: string): Paint => ({ color, gloss: 1, finish: 'jade' });

/** ลายกระหนก หนึ่งตัวสูงราว 1 หน่วย */
const KRANOK: Profile = [[0, 0.04], [0.16, 0], [0.3, 0.1], [0.34, 0.26], [0.24, 0.42], [0.31, 0.56], [0.22, 0.76], [0.02, 1], [0.05, 0.78], [-0.06, 0.62], [-0.02, 0.48], [-0.17, 0.36], [-0.13, 0.22], [-0.2, 0.1]];
export const kranok = (g: Geo, size: number, depth: number, p: Paint) => g.at(scale(size, size, 1)).prism(KRANOK, depth, p).end();

/** กลีบบัวหนึ่งกลีบ โค้งออกแล้วงุ้มปลาย หันไปทาง +x */
export function petal(g: Geo, p: Paint, r0: number, r1: number, y0: number, h: number, width: number, curl = 0.05, pointed = 1) {
  g.surface(6, 7, p, (u, v) => {
    const s = u * 2 - 1, w = Math.sin(Math.PI * (0.1 + 0.9 * v) ** (0.75 + pointed * 0.25)) * width * (1 - v * 0.15) * (v > 0.98 ? 0.1 : 1);
    const r = r0 + (r1 - r0) * Math.sin(v * Math.PI * 0.62) - curl * v ** 4;
    return [r - s * s * w * 0.55, y0 + h * v, s * w];
  }, (_u, v) => [0, y0 + h * v - 0.2, 0]);
}

/** แผ่นแสงฟุ้งหันเข้าหากล้องเสมอ */
export function billboard(p: Vec3, size: number, eye: Vec3): Mat4 {
  const f = normalize(sub(eye, p)), r = normalize(cross([0, 1, 0], f)), u = cross(f, r);
  return new Float32Array([r[0] * size, r[1] * size, r[2] * size, 0, u[0] * size, u[1] * size, u[2] * size, 0, f[0], f[1], f[2], 0, p[0], p[1], p[2], 1]);
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** ละอองที่กระเด็นแล้วจางไป */
export class Sparks {
  private list: { p: Vec3; v: Vec3; color: Vec3; life: number; max: number; size: number }[] = [];
  burst(p: Vec3, n: number, power: number, color: Vec3, size = 0.16) {
    for (let i = 0; i < n && this.list.length < 180; i++) {
      const a = Math.random() * TAU, k = power * (0.35 + Math.random()), life = 380 + Math.random() * 520;
      this.list.push({ p: [...p], v: [Math.cos(a) * k, (Math.random() * 1.6 - 0.2) * power, Math.sin(a) * k], color: i % 4 ? color : [1, 0.95, 0.8], life, max: life, size: size * (0.6 + Math.random()) });
    }
  }
  draw(items: Item[], mesh: Mesh, eye: Vec3, dt: number, gravity = 5) {
    const s = dt / 1000, drag = Math.exp(-s * 1.4);
    this.list = this.list.filter((p) => (p.life -= dt) > 0);
    for (const p of this.list) {
      p.v[1] -= gravity * s;
      for (let i = 0; i < 3; i++) { p.v[i] *= drag; p.p[i] += p.v[i] * s; }
      items.push({ mesh, model: billboard(p.p, p.size * (0.5 + p.life / p.max), eye), tint: p.color, alpha: Math.min(1, (p.life / p.max) * 1.6), glow: true });
    }
  }
}
