import { START_SIZE, sliding, type Floor, type TowerState } from '../../shared/solo/tower.ts';
import { DT } from '../../shared/solo/core.ts';
import { Geo, chain, perspective, rgb, rotate, scale, translate, type Paint, type Vec3 } from '../gl/geo.ts';
import { Renderer, type Item, type Mesh, type Tone } from '../gl/renderer.ts';
import { Sparks, jade, TAU, around, billboard, clamp, easeOut, glow, gold, kranok, lacquer, marble, matte, mix, mix3, seeded, wood } from '../gl/sculpt.ts';
import type { SoloFrame, SoloScene } from './scene.ts';

export type TowerSound = 'place' | 'perfect' | 'miss' | 'stage';
const H = 1.15;
/** ตึกเปลี่ยนแบบทุก 10 ชั้น */
export const STAGES = ['เรือนไม้ริมคลอง', 'ตึกแถวเมืองเก่า', 'หอคำทอง', 'ตึกกระจก', 'สวนลอยฟ้า', 'สถานีอวกาศ'];
const STAGE = 10;
const stageOf = (n: number) => Math.min(STAGES.length - 1, Math.floor((n - 1) / STAGE));

/** ธีมจากร้าน: เค้กวันเกิด */
function cakeFloor(n: number, w: number, d: number, plain: boolean) {
  const g = new Geo(), rnd = seeded(n * 53 + 3), h = H, sponge = ['#8A4A2A', '#F2C98A', '#E88AA8', '#7FB87A'][n % 4], cream = ['#FFF4E0', '#FFD6E6', '#FFFFFF', '#FFE9A8'][(n >> 1) % 4];
  g.at(translate(0, -0.12, 0)).box(w, h - 0.34, d, matte(sponge, 0.1), 0.06, 2).end();
  g.at(translate(0, -0.14, 0)).box(w + 0.03, 0.12, d + 0.03, matte(cream, 0.5), 0.05, 2).end();
  g.at(translate(0, h / 2 - 0.17, 0)).box(w + 0.08, 0.26, d + 0.08, matte(cream, 0.7), 0.1, 3).end();
  if (plain) return g;
  for (const [a, b, r] of [[w, d, 0], [d, w, Math.PI / 2], [w, d, Math.PI], [d, w, -Math.PI / 2]]) {
    g.at(rotate('y', r)); const m = Math.max(1, Math.round(a / 0.34));
    for (let i = 0; i < m; i++) { const x = ((i + 0.5) / m - 0.5) * a, L = 0.12 + rnd() * 0.3; g.at(translate(x, h / 2 - 0.24 - L, b / 2 + 0.01)).lathe([[0, -0.07], [0.06, -0.05], [0.075, 0.02], [0.06, L]], matte(cream, 0.7), 9).end(); if (n % 3 === 0 && i % 2 === 0) g.at(translate(x, -0.4, b / 2 + 0.03)).sphere(0.07, lacquer(['#E5354A', '#FFC928', '#5AC8FF', '#8FD65C'][Math.floor(rnd() * 4)]), 8).end(); }
    if (n % 2) for (let i = 0; i < m; i++) g.at(translate(((i + 0.5) / m - 0.5) * a, -h / 2 + 0.07, b / 2 + 0.02)).sphere(0.1, matte('#FFFFFF', 0.6), 8).end();
    g.end();
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) if (w > 0.8 && d > 0.8) { g.at(translate(x * (w / 2 - 0.2), h / 2 - 0.05, z * (d / 2 - 0.2)));
    if (n % 5 === 0) g.cylinder(0.04, 0.4, matte(['#FF6FB5', '#5AC8FF', '#FFC928'][n % 3], 0.6), 0.01, 8).at(translate(0, 0.42, 0)).lathe([[0, 0], [0.04, 0.05], [0, 0.17]], glow('#FFC247'), 8).end();
    else g.at(rotate('x', Math.PI)).cone(0.12, 0.2, lacquer('#E5354A'), 12).end().at(translate(0, 0.02, 0)).star(0.12, 0.02, matte('#4FA84E')).end(); g.end(); }
  return g;
}
/** ธีมจากร้าน: ปราสาทน้ำแข็ง */
function iceFloor(n: number, w: number, d: number, plain: boolean) {
  const g = new Geo(), rnd = seeded(n * 37 + 9), h = H, ice = jade(['#7CC8F5', '#9ADCF8', '#6FB0F0'][n % 3]), snow = matte('#FFFFFF', 0.5);
  g.box(w, h - 0.1, d, ice, 0.07, 2);
  g.at(translate(0, h / 2 - 0.1, 0)).box(w + 0.1, 0.16, d + 0.1, snow, 0.07, 3).end();
  if (plain) return g;
  for (const [a, b, r] of [[w, d, 0], [d, w, Math.PI / 2], [w, d, Math.PI], [d, w, -Math.PI / 2]]) {
    g.at(rotate('y', r)); const m = Math.max(1, Math.round(a / 0.9)), step = a / m;
    for (let i = 0; i < m && a > 0.5; i++) { g.at(translate((i + 0.5) * step - a / 2, -0.08, b / 2)); if (n % 2) { g.box(0.34, 0.5, 0.06, rnd() > 0.45 ? glow('#D8F6FF') : { color: '#2A5AA8', gloss: 1 }, 0.02, 1); g.at(translate(0, 0.25, 0), rotate('x', Math.PI / 2)).cylinder(0.17, 0.035, glow('#EAFBFF'), 0.005, 14).end(); } else g.at(rotate('x', Math.PI / 2)).star(0.24, 0.02, snow).end(); g.end(); }
    for (let i = 0; i < Math.round(a / 0.26); i++) g.at(translate((rnd() - 0.5) * a, h / 2 - 0.16, b / 2 + 0.03), rotate('x', Math.PI)).cone(0.05, 0.14 + rnd() * 0.34, { color: '#DDF6FF', gloss: 1 }, 6).end();
    g.end();
  }
  if (w > 0.7 && d > 0.7) for (const x of [-1, 1]) for (const z of [-1, 1]) g.at(translate(x * w / 2, -h / 2, z * d / 2)).lathe([[0.13, 0], [0.13, h - 0.05], [0.18, h], [0.15, h + 0.06]], snow, 8).end();
  return g;
}

/** หนึ่งชั้น กว้าง w ลึก d จุดกลางอยู่ที่ศูนย์ จำนวนหน้าต่างเปลี่ยนตามความกว้างจริง ลายจึงไม่ยืด */
export function floorGeo(theme: string | undefined, n: number, w: number, d: number, plain = false) {
  if (theme === 'tower-cake') return cakeFloor(n, w, d, plain);
  if (theme === 'tower-ice') return iceFloor(n, w, d, plain);
  const g = new Geo(), k = stageOf(n), rnd = seeded(n * 91 + 7), h = H;
  const walls = [
    ['#B5764A', '#A5673E', '#C48858'], ['#F2B84B', '#EF7F6B', '#7CC6B8', '#F5E3C0', '#8FB4E8'], ['#A3142A', '#8F1527'], ['#2E6FB0', '#2A83A8', '#3A5FB8'], ['#F4F7F2', '#E6F0E6'], ['#DDE4F2', '#C9D3EA'],
  ][k];
  const color = walls[Math.floor(rnd() * walls.length)];
  const body: Paint = k === 0 ? wood(color, 0.4) : k === 2 ? lacquer(color) : k === 3 ? { color, gloss: 1 } : k === 5 ? { color, gloss: 0.9, finish: 'metal' } : matte(color, 0.35);
  g.box(w, h - 0.1, d, body, 0.04, 1);
  const trim: Paint = [wood('#7A4A2A', 0.4), matte('#FFFFFF', 0.4), gold(), gold('#C9D6EE'), matte('#D9E6D6', 0.3), gold('#8FA3D0')][k];
  g.at(translate(0, -h / 2 + 0.06, 0)).box(w + (k === 5 ? 0.02 : 0.1), 0.12, d + (k === 5 ? 0.02 : 0.1), trim, 0.03, 1).end();
  if (Math.min(w, d) > 0.7) { const roof: Paint = [wood('#D9A66B', 0.4), marble('#F2E3C6', 0.4), gold('#E8B040'), { color: '#7FB2E8', gloss: 1 }, matte('#7CC25A'), { color: '#8FA3D0', gloss: 1 }][k]; g.at(translate(0, h / 2 - 0.05, 0)).box(w - 0.34, 0.05, d - 0.34, roof, 0.015, 1).end(); }
  if (plain) return g;
  const lit = () => rnd() < (k === 5 ? 0.8 : 0.4);
  const face = (along: number, depth: number, front: boolean) => {
    const cells = Math.max(1, Math.round(along / 0.82)), step = along / cells;
    if (along < 0.35) return;
    for (let i = 0; i < cells; i++) {
      g.at(translate((i + 0.5) * step - along / 2, 0, depth));
      const ww = Math.min(0.46, step * 0.62);
      if (k === 0) {
        g.at(translate(0, 0.02, 0)).box(ww, 0.62, 0.06, lit() ? glow('#FFD98A') : matte('#3A2418'), 0.01, 1).end();
        for (const s of [1, -1]) g.at(translate(s * (ww / 2 + 0.07), 0.02, 0.05), rotate('y', s * -0.5)).box(0.16, 0.62, 0.035, wood('#2F8F86'), 0.01, 1).end();
        if (front && i % 2 === 0) { g.at(translate(0, -0.36, 0.1)).box(ww + 0.12, 0.13, 0.17, wood('#7A4A2A'), 0.02, 1).end(); for (let f = 0; f < 4; f++) g.at(translate((f - 1.5) * 0.12, -0.26, 0.12)).sphere(0.062, matte(['#FF6FB5', '#FFD23F', '#FF5B5B', '#FFFFFF'][(f + n) % 4], 0.3), 6).end(); }
      } else if (k === 1) {
        g.at(translate(0, -0.02, 0)).box(ww + 0.1, 0.72, 0.05, matte('#FFFFFF', 0.4), 0.02, 1).end();
        g.at(translate(0, 0.32, 0), rotate('x', Math.PI / 2)).cylinder(ww / 2 + 0.05, 0.03, matte('#FFFFFF', 0.4), 0.005, 14).end();
        g.at(translate(0, -0.04, 0.02)).box(ww, 0.6, 0.05, lit() ? glow('#FFE3A0') : matte('#2B4A66', 1), 0.01, 1).end();
        g.at(translate(0, -0.04, 0.045)).box(0.03, 0.62, 0.02, matte('#FFFFFF'), 0.005, 1).end();
        if (front && (i + n) % 3 === 0) for (let f = 0; f < 5; f++) g.at(translate((f - 2) * 0.12, 0.42, 0.14), rotate('x', 0.55)).box(0.125, 0.03, 0.34, matte(f & 1 ? '#FFFFFF' : ['#E5354A', '#17B26A', '#2F7BFF'][n % 3], 0.3), 0.01, 1).end();
        if ((i + n) % 4 === 1) g.at(translate(0, -0.4, 0.09)).box(0.34, 0.2, 0.16, matte('#EDEFF5', 0.4), 0.03, 1).end();
      } else if (k === 2) {
        g.at(translate(0, -0.05, 0)).box(ww, 0.66, 0.05, lit() ? glow('#FFD36B') : lacquer('#3B0710'), 0.02, 1).end();
        g.at(translate(0, 0.28, 0.02)); kranok(g, 0.2, 0.05, gold('#FFD777')); g.at(scale(-1, 1, 1)); kranok(g, 0.2, 0.05, gold('#FFD777')); g.end().end();
        for (const s of [1, -1]) g.at(translate(s * step * 0.46, -0.5, 0.04)).cylinder(0.045, 0.98, gold(), 0.01, 8).end();
      } else if (k === 3) {
        for (const y of [-0.24, 0.2]) g.at(translate(0, y, 0.005)).box(step * 0.9, 0.4, 0.03, lit() ? glow(rnd() > 0.5 ? '#FFE9B0' : '#BFEBFF') : { color: '#0F2C52', gloss: 1 }, 0.01, 1).end();
      } else if (k === 4) {
        g.at(translate(0, 0.05, 0)).box(step * 0.82, 0.7, 0.03, { color: '#9FD8DC', gloss: 1 }, 0.01, 1).end();
        for (let f = 0; f < 3; f++) g.at(translate((f - 1) * step * 0.28, -0.36 + rnd() * 0.08, 0.1), scale(1, 0.8, 0.8)).sphere(0.16 + rnd() * 0.05, matte(['#4FA84E', '#6CC25A', '#3E8F4A'][f], 0.2), 8).end();
        if (rnd() > 0.4) g.tube((t) => [Math.sin(t * 5) * 0.05, -0.35 - t * (0.4 + (i % 3) * 0.2), 0.12], (t) => 0.035 * (1 - t * 0.6), matte('#57B955'), 6, 5);
        if (rnd() > 0.5) g.at(translate((rnd() - 0.5) * 0.4, -0.25, 0.2)).sphere(0.06, matte('#FF6FB5'), 6).end();
      } else {
        g.at(rotate('x', Math.PI / 2)).torus(ww * 0.42, 0.04, gold('#8FA3D0'), 18).at(translate(0, -0.02, 0)).cylinder(ww * 0.4, 0.05, lit() ? glow('#7CF0FF') : { color: '#0B1640', gloss: 1 }, 0.01, 18).end().end();
        g.at(translate(0, -0.42, 0.01)).box(step * 0.8, 0.045, 0.03, glow(n & 1 ? '#FF6FD8' : '#5AE8FF'), 0.01, 1).end();
      }
      g.end();
    }
  };
  for (const [a, b, r] of [[w, d, 0], [d, w, Math.PI / 2], [w, d, Math.PI], [d, w, -Math.PI / 2]]) { g.at(rotate('y', r)); face(a, b / 2, r === 0 || r === Math.PI / 2); g.end(); }
  if (k === 2 && w > 0.6 && d > 0.6) for (const [x, z, r] of [[1, 1, 0], [-1, 1, Math.PI / 2 * 3], [-1, -1, Math.PI], [1, -1, Math.PI / 2]]) { g.at(translate(x * w / 2, h / 2 - 0.14, z * d / 2), rotate('y', r - Math.PI / 4)); kranok(g, 0.34, 0.05, gold('#FFD777')); g.end(); }
  if (k === 5 && n % 4 === 0) for (const s of [1, -1]) g.at(translate(s * (w / 2 + 0.85), 0, 0)).box(1.5, 0.05, 0.62, { color: '#1B3FA8', gloss: 1 }, 0.01, 1).at(translate(0, 0.03, 0)).box(1.4, 0.02, 0.02, gold('#D7DCE6'), 0.005, 1).end().end();
  return g;
}

function groundGeo() {
  const g = new Geo(), rnd = seeded(21), W = START_SIZE;
  g.at(translate(0, -1.36, 0)).cylinder(46, 0.3, matte('#7CC25A', 0), 0.05, 60).end();
  g.at(translate(0, -1.02, 0)).box(9, 0.2, 9, marble('#EDE4D2', 0.5), 0.06, 1).end().at(translate(0, -0.8, 0)).box(6.4, 0.42, 6.4, marble('#D9CDB6', 0.5), 0.08, 1).end();
  // ฐานตึกและประตูทางเข้า
  g.box(W, H - 0.1, W, wood('#8A5A34', 0.4), 0.05, 1);
  for (const r of [0, 1, 2, 3]) { g.at(rotate('y', (r * Math.PI) / 2), translate(0, 0, W / 2)); g.at(translate(0, -0.08, 0.02)).box(0.9, 0.85, 0.08, lacquer('#A3142A'), 0.03, 1).end(); for (const s of [1, -1]) { g.at(translate(s * 0.62, -0.5, 0.12)).cylinder(0.08, 1, gold(), 0.02, 10).end(); g.at(translate(s * 1.35, 0, 0.02)).box(0.55, 0.6, 0.06, glow('#FFD98A'), 0.02, 1).end(); g.at(translate(s * 2.6, -0.78, 0.7)).lathe([[0.2, 0], [0.28, 0.3], [0.24, 0.36]], lacquer('#7A4526'), 12).at(translate(0, 0.62, 0)).sphere(0.36, matte('#4FA84E'), 10).end().end(); } g.end(); }
  for (const a of [0, 1, 2, 3]) { g.at(rotate('y', (a * Math.PI) / 2)); g.flat([[-0.9, 4.4], [0.9, 4.4], [0.9, 40], [-0.9, 40]], -1.19, matte('#E8D7B2', 0)); g.end(); }
  // คลอง แปลงนา และถนนวงรอบเมือง
  const band = (r0: number, r1: number, y: number, p: Paint, from = 0, to = TAU, steps = 48) => { for (let i = 0; i < steps; i++) { const a = from + ((to - from) * i) / steps, b = from + ((to - from) * (i + 1)) / steps; g.flat([[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1], [Math.cos(b) * r1, Math.sin(b) * r1], [Math.cos(b) * r0, Math.sin(b) * r0]], y, p); } };
  band(11.6, 14.2, -1.19, matte('#E8D7B2', 0)); band(12.1, 13.7, -1.18, { color: '#3FA7D8', gloss: 1 });
  band(25, 26.4, -1.19, matte('#E8D7B2', 0));
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + 0.12; band(27.4, 37, -1.185, matte(['#A8D65C', '#C9DE6A', '#8CCB55', '#E3D873'][i % 4], 0), a, a + 0.3, 5); }
  // บ้านและต้นไม้รอบเมือง
  for (let i = 0; i < 110; i++) {
    const a = rnd() * TAU, d = [7.5 + rnd() * 3, 15.5 + rnd() * 8.5, 15.5 + rnd() * 8.5][i % 3 === 0 ? 0 : 1 + (i % 2)], x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (Math.min(Math.abs(x), Math.abs(z)) < 1.9 || Math.max(Math.abs(x), Math.abs(z)) < 6.6) continue;
    g.at(translate(x, -1.2, z), rotate('y', Math.round(rnd() * 4) * (Math.PI / 2)));
    if (i % 3) {
      const w = 1.7 + rnd() * 1.5, h = 1.3 + rnd() * 2.6 * (d > 16 ? 1.5 : 0.7), l = 1.7 + rnd();
      g.at(translate(0, h / 2, 0)).box(w, h, l, matte(['#F5E3C0', '#EF9A7B', '#8FD0C2', '#F2C45B', '#B7C9F0'][i % 5], 0.2), 0.04, 1).end();
      g.at(translate(0, h, 0)).prism([[0, 0.8], [-w / 2 - 0.2, 0], [w / 2 + 0.2, 0]], l + 0.3, matte(['#C2442F', '#2F8F6A', '#A3552F'][i % 3], 0.3)).end();
      for (let y = 0.6; y < h - 0.3; y += 0.85) for (const s of [-1, 1]) for (const f of [1, -1]) g.at(translate(s * w * 0.24, y, f * (l / 2 + 0.01))).box(0.34, 0.4, 0.04, rnd() > 0.5 ? glow('#FFE3A0') : matte('#33506B', 1), 0.01, 1).end();
    } else { g.cylinder(0.12, 0.9, wood('#7A5232'), 0.02, 7); for (const [p, q, r] of [[0, 1.4, 0.7], [0.35, 1.1, 0.5], [-0.35, 1.15, 0.5]]) g.at(translate(p, q, 0)).sphere(r, matte(i & 1 ? '#3F9E48' : '#5CB84F', 0.1), 9).end(); }
    g.end();
  }
  for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU; g.at(translate(Math.cos(a) * 45, -2.4, Math.sin(a) * 45), scale(1, 0.5, 1)).sphere(6 + rnd() * 4, matte(i & 1 ? '#4FA84E' : '#68B85A', 0), 12).end(); }
  return g;
}
const cloudGeo = () => { const g = new Geo(), rnd = seeded(5); for (let i = 0; i < 9; i++) g.at(translate((i - 4) * 0.75, rnd() * 0.5 - Math.abs(i - 4) * 0.12, (rnd() - 0.5) * 0.9), scale(1, 0.72, 0.9)).sphere(0.7 + rnd() * 0.5, matte('#FFFFFF', 0), 16).end(); return g; };
const balloonGeo = () => { const g = new Geo(), c = ['#FF5B5B', '#FFC928', '#2F7BFF', '#17B26A']; for (let i = 0; i < 12; i++) g.at(rotate('y', (i / 12) * TAU)).surface(2, 14, matte(c[i % 4], 0.5), (u, v) => { const a = (u - 0.5) * (TAU / 12), b = v * Math.PI, r = Math.sin(b) * (v > 0.6 ? 1.35 - (v - 0.6) * 0.5 : 1.35); return [Math.cos(a) * r, Math.cos(b) * 1.5 + 1.6, Math.sin(a) * r]; }, () => [0, 1.6, 0]).end(); g.at(translate(0, -0.65, 0)).box(0.6, 0.45, 0.6, wood('#B07A48'), 0.06, 1).end(); for (const x of [-0.25, 0.25]) for (const z of [-0.25, 0.25]) g.at(translate(x, -0.45, z)).cylinder(0.018, 0.75, wood('#5A3820'), 0.003, 5).end(); return g; };
const birdGeo = () => new Geo().at(scale(1, 0.8, 2)).sphere(0.12, matte('#FFFFFF'), 8).end().at(translate(0, 0, 0.26), rotate('x', Math.PI / 2)).cone(0.035, 0.12, matte('#FF9E1F'), 6).end();
const wingGeo = () => new Geo().prism([[0, 0.02], [0.35, 0.1], [0.72, 0], [0.35, -0.12], [0, -0.1]], 0.02, matte('#F0F4FF'));
const planetGeo = () => { const g = new Geo().at(rotate('z', 0.35)); g.sphere(3, { color: '#E8A05A', gloss: 0.2, finish: 'marble' }, 34); for (const [R, c] of [[4.1, '#F6D9A8'], [4.6, '#C9A27A'], [5.05, '#F6E6CC']] as const) g.at(scale(1, 0.05, 1)).torus(R, 0.22, matte(c, 0.3), 50).end(); return g.end(); };
const rocketGeo = () => { const g = new Geo(); g.lathe([[0.2, 0], [0.38, 0.4], [0.42, 1], [0.34, 1.7], [0.15, 2.2], [0, 2.35]], lacquer('#F7F8FF'), 20).lathe([[0.3, 1.78], [0.16, 2.21], [0, 2.38]], lacquer('#E5354A'), 20); g.at(translate(0, 1.2, 0.36), rotate('x', Math.PI / 2)).torus(0.15, 0.04, gold(), 16).cylinder(0.13, 0.03, glow('#7CF0FF'), 0.01, 14).end(); around(3, (a) => g.at(rotate('y', a), translate(0.42, 0.3, 0)).prism([[0, 0.55], [0.35, -0.2], [0.3, -0.45], [-0.08, 0]], 0.07, lacquer('#E5354A')).end()); g.at(translate(0, -0.7, 0)).lathe([[0, 0], [0.17, 0.4], [0.18, 0.7]], glow('#FFB03A'), 10).end(); return g; };

const tone = (top: string, horizon: string, sky: string, ground: string, mood: Vec3): Tone => ({ top: rgb(top), horizon: rgb(horizon), skyLight: rgb(sky), groundLight: rgb(ground), mood });
/** สีฟ้าตามจำนวนชั้น mood = [อวกาศ, ทะเลเมฆด้านล่าง, ความสูง] */
const SKY: [number, Tone][] = [
  [0, tone('#3F9BFF', '#D6F0FF', '#C4DEFF', '#9FB07A', [0, 0, 0])], [12, tone('#2F86F5', '#E6F5FF', '#C8E0FF', '#B7C6D8', [0, 0.55, 0.15])],
  [24, tone('#4A62D8', '#FFC79A', '#FFD9C0', '#D9A08A', [0.05, 1, 0.35])], [38, tone('#2A2F8E', '#FF9FB0', '#D9B8F0', '#B77AA8', [0.35, 1, 0.55])],
  [52, tone('#0B0F3C', '#4A4FB8', '#A9B4F5', '#5A5FB8', [0.8, 1, 0.8])], [70, tone('#03041A', '#161A55', '#9FB0F0', '#3A4390', [1, 0.7, 1])],
];

export class TowerScene implements SoloScene<TowerState> {
  private r: Renderer;
  private ground: Mesh; private cloud: Mesh; private balloon: Mesh; private bird: Mesh; private wing: Mesh; private planet: Mesh; private rocket: Mesh; private halo: Mesh; private ring: Mesh; private frame: Mesh;
  private built: (Mesh | null)[] = [null];
  private floors: Floor[] = [];
  private current: { mesh: Mesh; key: string } | null = null;
  private falling: { mesh: Mesh; p: Vec3; v: Vec3; spin: Vec3; a: number; life: number }[] = [];
  private rings: { p: Vec3; w: number; d: number; start: number; color: Vec3 }[] = [];
  private sparks = new Sparks();
  private theme?: string;
  private time = 0; private height = 0; private yaw = Math.PI / 4; private pull = 0; private squash = 0; private center: [number, number] = [0, 0];
  private onSound: (s: TowerSound, n: number) => void;
  private watcher: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, theme: string | undefined, onSound: (s: TowerSound, n: number) => void) {
    this.onSound = onSound;
    this.theme = theme;
    const r = this.r = new Renderer(canvas, { scenic: 9, top: '#3F9BFF', horizon: '#D6F0FF', skyLight: '#C4DEFF', groundLight: '#9FB07A', fog: [60, 190], sun: [0.75, 0.9, 0.35] });
    this.ground = r.upload(groundGeo());
    this.cloud = r.upload(cloudGeo()); this.balloon = r.upload(balloonGeo()); this.bird = r.upload(birdGeo()); this.wing = r.upload(wingGeo()); this.planet = r.upload(planetGeo()); this.rocket = r.upload(rocketGeo());
    this.halo = r.upload(new Geo().halo());
    const edge = new Geo(); for (const [x, z, w, d] of [[0, 0.5, 1.06, 0.045], [0, -0.5, 1.06, 0.045], [0.5, 0, 0.045, 1.06], [-0.5, 0, 0.045, 1.06]]) edge.flat([[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]], 0, { color: '#FFFFFF', tint: true, glow: true });
    this.frame = r.upload(edge);
    this.ring = this.frame;
    this.watcher = new ResizeObserver(() => r.resize(canvas.clientWidth, canvas.clientHeight, 2.2e6));
    this.watcher.observe(canvas);
    r.resize(canvas.clientWidth, canvas.clientHeight, 2.2e6);
  }
  private reset() {
    this.built.forEach((m) => m && this.r.remove(m));
    this.falling.forEach((f) => this.r.remove(f.mesh));
    this.built = [null]; this.falling = []; this.rings = []; this.floors = []; this.pull = 0;
    this.height = 0;
  }

  render({ s, extra, dt, phase }: SoloFrame<TowerState>) {
    this.r.adapt(dt);
    const now = (this.time += dt) / 1000, sec = dt / 1000, n = s.floors.length;
    if (n < this.floors.length || (n === 1 && this.built.length > 1)) this.reset();
    for (let i = this.built.length; i < n; i++) { const f = s.floors[i]; this.built.push(this.r.upload(floorGeo(this.theme, i, f.w, f.d))); }
    const events = s.events, before = this.floors;
    for (const e of events) this.react(e.type, e.n ?? 0, s, before);
    this.floors = s.floors.slice();

    // ตึกสูงขึ้น กล้องลอยตาม จบเกมแล้วถอยออกมาให้เห็นทั้งตึก
    const top = s.floors[n - 1], over = phase === 'over';
    this.height += ((n - 1) * H - this.height) * (1 - Math.exp(-dt / 260));
    this.pull += ((over ? 1 : 0) - this.pull) * (1 - Math.exp(-dt / (over ? 900 : 200)));
    this.squash *= Math.exp(-dt / 110);
    this.center[0] += (top.x - this.center[0]) * (1 - Math.exp(-dt / 350)); this.center[1] += (top.z - this.center[1]) * (1 - Math.exp(-dt / 350));
    if (phase === 'ready' || over) this.yaw += sec * 0.16;
    else this.yaw += (Math.PI / 4 + Math.round((this.yaw - Math.PI / 4) / TAU) * TAU - this.yaw) * (1 - Math.exp(-dt / 400));
    const level = this.height / H, hi = SKY.findIndex(([at]) => at > level), j = hi < 0 ? SKY.length - 1 : hi, i = Math.max(0, j - 1), q = clamp((level - SKY[i][0]) / Math.max(1, SKY[j][0] - SKY[i][0])), a = SKY[i][1], b = SKY[j][1];

    const aspect = this.r.width / this.r.height, fov = 0.62, half = Math.tan(fov / 2);
    const near = Math.max(4.9 / half, 5.3 / (half * aspect)), far = Math.min(150, Math.max(near, (this.height + 9) / ((aspect < 1 ? 1.05 : 1.55) * half))), dist = mix(near, far, this.pull);
    const pitch = mix(0.52, mix(0.5, 0.2, clamp(this.height / 26)), this.pull), look = mix(this.height - 0.6 - (aspect < 1 && phase === 'ready' ? half * dist * 0.5 : 0), aspect < 1 ? this.height + 2 - half * dist * 0.72 : this.height * 0.5 + 0.6, this.pull);
    const cx = this.center[0] * 0.6, cz = this.center[1] * 0.6, target: Vec3 = [cx, look, cz];
    const eye: Vec3 = [cx + Math.sin(this.yaw) * Math.cos(pitch) * dist, look + Math.sin(pitch) * dist, cz + Math.cos(this.yaw) * Math.cos(pitch) * dist];
    this.r.setTone({ top: mix3(a.top, b.top, q), horizon: mix3(a.horizon, b.horizon, q), skyLight: mix3(a.skyLight, b.skyLight, q), groundLight: mix3(a.groundLight, b.groundLight, q), mood: mix3(a.mood, b.mood, q), fog: [dist + 25, dist + 170] });
    const items: Item[] = [];
    if (this.height < 34 || this.pull > 0.02) items.push({ mesh: this.ground });
    const lowest = this.pull > 0.02 ? 1 : Math.max(1, n - 16);
    for (let k = lowest; k < n; k++) { const f = s.floors[k], m = this.built[k]; if (m) items.push({ mesh: m, model: chain(translate(f.x, k * H, f.z), k === n - 1 ? scale(1 + this.squash * 0.05, 1 - this.squash * 0.16, 1 + this.squash * 0.05) : translate(0, 0, 0)) }); }
    if (!s.over) {
      const c = sliding(s, phase === 'play' ? extra : 0), key = `${n}:${top.w.toFixed(3)}:${top.d.toFixed(3)}`;
      if (this.current?.key !== key) { if (this.current) this.r.remove(this.current.mesh); this.current = { mesh: this.r.upload(floorGeo(this.theme, n, top.w, top.d)), key }; }
      const y = n * H + (phase === 'ready' ? 0 : Math.max(0, 1 - s.since * DT * 6) * 0.5);
      items.push({ mesh: this.current.mesh, model: translate(c.x, y, c.z) });
      items.push({ mesh: this.frame, model: chain(translate(top.x, (n - 0.5) * H + 0.03, top.z), scale(top.w, 1, top.d)), tint: rgb('#FFE79A'), alpha: 0.55 + Math.sin(now * 5) * 0.2, glow: true });
    }
    this.falling = this.falling.filter((f) => { f.life -= dt; if (f.life <= 0) this.r.remove(f.mesh); return f.life > 0; });
    for (const f of this.falling) { f.v[1] -= 15 * sec; for (let k = 0; k < 3; k++) f.p[k] += f.v[k] * sec; f.a += sec * 2.2; items.push({ mesh: f.mesh, model: chain(translate(...f.p), rotate('x', f.a * f.spin[0]), rotate('z', f.a * f.spin[2])) }); }
    this.rings = this.rings.filter((x) => this.time - x.start < 620);
    for (const x of this.rings) { const p = easeOut((this.time - x.start) / 620); items.push({ mesh: this.ring, model: chain(translate(...x.p), scale(x.w + p * 2.2, 1, x.d + p * 2.2)), tint: x.color, alpha: (1 - p) * 1.4, glow: true }); }
    this.world(items, now, eye, s, (x, z) => mix(clamp(((x - cx) * -Math.sin(this.yaw) + (z - cz) * -Math.cos(this.yaw) - 2) / 4), 1, this.pull));
    this.sparks.draw(items, this.halo, eye, dt, 3);
    this.r.draw({ projection: perspective(fov, aspect, 0.5, 420), eye, target, shadowCenter: [cx, this.height - mix(3, this.height * 0.5, this.pull), cz], shadowRadius: mix(11, Math.max(11, this.height * 0.6 + 6), this.pull), items, time: now });
  }

  /** ของที่ลอยอยู่ตามความสูง */
  private world(items: Item[], now: number, eye: Vec3, s: TowerState, behind: (x: number, z: number) => number) {
    const base = this.height, seen = (y: number) => Math.abs(y - base) < 24 || this.pull > 0.02;
    for (let i = 0; i < 26; i++) { const y = 9 + i * 2.5, a = i * 2.4 + now * 0.012 * (i & 1 ? 1 : -1), d = 13 + (i % 4) * 5; const x = Math.cos(a) * d, z = Math.sin(a) * d, alpha = behind(x, z) * 0.86; if (y > 74 || alpha < 0.02 || !seen(y)) continue; items.push({ mesh: this.cloud, model: chain(translate(x, y, z), rotate('y', -a + 1.57), scale(1.2 + (i % 3) * 0.5)), alpha, shadow: false }); }
    for (let i = 0; i < 5; i++) { const y = 12 + i * 6 + Math.sin(now * 0.5 + i) * 0.6, a = i * 1.9 + now * 0.03, alpha = behind(Math.cos(a) * 12, Math.sin(a) * 12); if (alpha > 0.02 && seen(y)) items.push({ mesh: this.balloon, model: chain(translate(Math.cos(a) * (12 + i * 2), y, Math.sin(a) * (12 + i * 2)), rotate('y', i), scale(1.1)), alpha, shadow: false }); }
    for (let i = 0; i < 6; i++) { const y = 5 + i * 4.4, a = -now * 0.35 + i * 1.05, d = 9 + (i % 3) * 2; if (!seen(y) || behind(Math.cos(a) * d, Math.sin(a) * d) < 0.3) continue; const m = chain(translate(Math.cos(a) * d, y + Math.sin(now + i) * 0.5, Math.sin(a) * d), rotate('y', Math.PI - a)); items.push({ mesh: this.bird, model: m, shadow: false }); for (const k of [1, -1]) items.push({ mesh: this.wing, model: chain(m, rotate('y', k > 0 ? 0 : Math.PI), rotate('z', Math.sin(now * 9 + i * 2) * 0.6), rotate('x', Math.PI / 2)), shadow: false }); }
    if (seen(72)) items.push({ mesh: this.planet, model: chain(translate(-22, 74, -16), rotate('y', now * 0.05)), shadow: false });
    for (let i = 0; i < 3; i++) { const y = 62 + i * 14, a = now * 0.22 + i * 2.1, alpha = behind(Math.cos(a) * 11, Math.sin(a) * 11); if (alpha > 0.02 && seen(y)) items.push({ mesh: this.rocket, model: chain(translate(Math.cos(a) * 11, y, Math.sin(a) * 11), rotate('y', -a), rotate('x', Math.PI / 2)), alpha, shadow: false }); }
    if (s.combo >= 3 && !s.over) { const f = s.floors[s.floors.length - 1]; for (let i = 0; i < 12; i++) { const a = now * 2.2 + (i / 12) * TAU; items.push({ mesh: this.halo, model: billboard([f.x + Math.cos(a) * (f.w * 0.5 + 0.9), (s.floors.length - 0.8) * H + Math.sin(now * 3 + i) * 0.35, f.z + Math.sin(a) * (f.d * 0.5 + 0.9)], 0.2, eye), tint: rgb('#FFD36B'), alpha: 0.8, glow: true }); } }
  }

  private react(type: string, n: number, s: TowerState, before: Floor[]) {
    const k = s.floors.length - 1, f = s.floors[k], y = (k - 0.5) * H + 0.05;
    if (type === 'miss') {
      if (this.current) { const m = this.current.mesh; this.current = null; this.falling.push({ mesh: m, p: [s.events.find((e) => e.type === 'miss')!.x!, (k + 1) * H, s.events.find((e) => e.type === 'miss')!.z!], v: [0, 0, 0], spin: [0.4, 0, 0.5], a: 0, life: 2600 }); }
      this.onSound('miss', 0);
      return;
    }
    this.squash = 1;
    if (type === 'perfect') {
      const hot = n >= 3, color = rgb(hot ? '#FFC247' : '#9CF0FF');
      this.rings.push({ p: [f.x, y, f.z], w: f.w, d: f.d, start: this.time, color });
      if (hot) this.rings.push({ p: [f.x, y, f.z], w: f.w * 0.7, d: f.d * 0.7, start: this.time + 90, color });
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) this.sparks.burst([f.x + (a * f.w) / 2, y, f.z + (b * f.d) / 2], hot ? 9 : 5, 2, color);
      this.onSound('perfect', n);
    } else {
      const old = before[k - 1] ?? s.floors[k - 1], alongX = f.w !== old.w, size = alongX ? old.w - f.w : old.d - f.d, dir = Math.sign(n);
      if (size > 0.03) {
        const w = alongX ? size : f.w, d = alongX ? f.d : size;
        const p: Vec3 = alongX ? [f.x + dir * (f.w + size) / 2, k * H, f.z] : [f.x, k * H, f.z + dir * (f.d + size) / 2];
        this.falling.push({ mesh: this.r.upload(floorGeo(this.theme, k, w, d, Math.min(w, d) < 0.35)), p, v: alongX ? [dir * 1.7, 0.6, 0] : [0, 0.6, dir * 1.7], spin: alongX ? [0, 0, -dir] : [dir, 0, 0], a: 0, life: 2400 });
      }
      this.sparks.burst([f.x, y, f.z], 6, 2, [0.9, 0.85, 0.75]);
      this.onSound('place', k);
    }
    if (k > 1 && (k - 1) % STAGE === 0) this.onSound('stage', stageOf(k));
  }
  dispose() { this.watcher.disconnect(); this.r.dispose(); }
}
export { stageOf };
