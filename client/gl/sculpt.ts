import { Geo, rotate, translate, type Paint } from './geo.ts';

/** เครื่องมือปั้นและจังหวะเคลื่อนไหวที่ใช้ร่วมกันทุกฉาก */
export const paint = (color: string, gloss = 0.6): Paint => ({ color, gloss });
export const glow = (color: string): Paint => ({ color, glow: true });
export const around = (n: number, f: (a: number, i: number) => void) => { for (let i = 0; i < n; i++) f((i / n) * Math.PI * 2, i); };

export function seeded(seed: number) { return () => (seed = (seed * 48271) % 2147483647) / 2147483647; }

export function rock(g: Geo, r: number, color: string, seed: number) {
  const rnd = seeded(seed + 3);
  for (let i = 0; i < 5; i++) g.at(translate((rnd() - 0.5) * r, (rnd() - 0.5) * r * 0.7, (rnd() - 0.5) * r), rotate('y', rnd() * 6), rotate('x', rnd() * 6)).box(r * (0.9 + rnd() * 0.5), r * (0.8 + rnd() * 0.4), r * (0.9 + rnd() * 0.4), paint(color, 0.15), r * 0.28, 1).end();
}
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
export function bounce(t: number) { if (t < 0.55) return 1 - (t / 0.55) ** 2; const k = (t - 0.55) / 0.45; return Math.sin(k * Math.PI) * 0.13 * (1 - k * 0.5); }
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
