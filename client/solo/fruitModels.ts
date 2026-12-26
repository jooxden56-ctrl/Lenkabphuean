import { Geo, rotate, scale, translate, type Paint, type Vec3 } from '../gl/geo.ts';
import { TAU, around, glow, gold, jade, lacquer, matte, petal, seeded, wood } from '../gl/sculpt.ts';

/** ผลไม้ทุกลูกปั้นที่รัศมี 1 หน้าหันมาทาง +z แล้วย่อขยายตอนวาด */
function face(g: Geo, r: number, mood: number, skin: number) {
  const ink = lacquer('#2B1420'), y = 0.02;
  g.at(translate(0, -0.03, 0));
  const on = (x: number, h: number, lift = 0): Vec3 => [x * r, h * r, Math.sqrt(Math.max(0, 1 - x * x - h * h)) * r + lift];
  for (const s of [1, -1]) {
    const e = on(s * 0.3, 0.08 + y);
    g.at(translate(...e), rotate('y', s * 0.3), scale(0.85, 1.15, 0.45)).sphere(0.115, ink, 14).end();
    g.at(translate(e[0] - 0.03, e[1] + 0.05, e[2] + 0.045)).sphere(0.036, glow('#FFFFFF'), 8).end();
    g.at(translate(e[0] + 0.03, e[1] - 0.05, e[2] + 0.04)).sphere(0.018, glow('#FFFFFF'), 6).end();
    if (skin) g.at(translate(...on(s * 0.5, -0.13 + y)), rotate('y', s * 0.55), scale(1, 0.62, 0.3)).sphere(0.1, matte('#FF7A8A', 0.2), 10).end();
  }
  if (mood === 0) g.tube((t) => { const a = (t - 0.5) * 2.2; return on(Math.sin(a) * 0.13, -0.06 - Math.cos(a) * 0.09 + y, 0.012); }, (t) => 0.024 * Math.sin(Math.PI * (0.15 + t * 0.7)), ink, 14, 7);
  else if (mood === 1) { g.at(translate(...on(0, -0.15 + y)), scale(1.15, 1, 0.35)).sphere(0.1, ink, 12).end(); g.at(translate(...on(0, -0.2 + y, 0.025)), scale(1, 0.6, 0.35)).sphere(0.066, matte('#FF6A7A', 0.3), 10).end(); }
  else for (const s of [1, -1]) g.tube((t) => { const a = (t - 0.5) * 2.4; return on(s * 0.075 + Math.sin(a) * 0.08, -0.09 - Math.cos(a) * 0.055 + y, 0.012); }, () => 0.021, ink, 10, 6);
  g.end();
}
const stem = (g: Geo, y: number, h: number, r = 0.05, c = '#6B4A2A') => g.tube((t) => [Math.sin(t * 1.6) * h * 0.3, y + t * h, 0], (t) => r * (1 - t * 0.25), wood(c), 8, 7);
function leaf(g: Geo, y: number, a: number, L: number, w: number, color = '#4FA84E', tilt = 0.35) {
  g.at(translate(0, y, 0), rotate('y', a), rotate('z', tilt)).surface(4, 8, matte(color, 0.5), (u, v) => { const s = u * 2 - 1, k = Math.sin(Math.PI * Math.min(1, v * 0.96 + 0.04)) * w; return [v * L, Math.sin(v * 2.6) * 0.1 * L - Math.abs(s) * k * 0.25, s * k]; }, (_u, _v, p) => [p[0], p[1] - 1, p[2]]).end();
}
/** จุดกระจายสม่ำเสมอบนทรงกลม */
const spread = (n: number, f: (p: Vec3, a: number, b: number, i: number) => void) => { for (let i = 0; i < n; i++) { const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.399963, r = Math.sqrt(1 - y * y); f([Math.cos(a) * r, y, Math.sin(a) * r], a, Math.acos(y), i); } };
const facing = (p: Vec3, wide = 0.62) => p[2] > 0 && Math.hypot(p[0] * 0.92, p[1] - 0.0) < wide;
const bumpy = (g: Geo, p: Paint, f: (a: number, b: number) => number, nu = 44, nv = 26) => g.surface(nu, nv, p, (u, v) => { const a = u * TAU, b = v * Math.PI, r = f(a, b); return [Math.sin(b) * Math.sin(a) * r, Math.cos(b) * r, Math.sin(b) * Math.cos(a) * r]; }, () => [0, 0, 0]);

const MAKE: ((g: Geo) => void)[] = [
  (g) => { bumpy(g, jade('#B9D648'), (a, b) => 0.95 - 0.08 * Math.abs(Math.sin(a * 3)) * Math.sin(b) ** 0.5 + 0.02, 48, 18); stem(g, 0.86, 0.34, 0.07, '#7A9A3A'); face(g, 0.93, 0, 1); },
  (g) => { bumpy(g, matte('#D2A05A', 0.25), (a, b) => 0.985 + 0.012 * Math.sin(a * 13) * Math.sin(b * 11), 30, 20); stem(g, 0.94, 0.3, 0.07); g.at(translate(0, 0.95, 0), scale(1, 0.35, 1)).sphere(0.17, wood('#7A5232'), 10).end(); face(g, 0.98, 2, 1); },
  (g) => { g.sphere(0.93, matte('#E23A4E', 0.35), 30); spread(170, (p, a, b, i) => { if (!facing(p)) g.at(translate(p[0] * 0.9, p[1] * 0.9, p[2] * 0.9), rotate('y', -a + Math.PI / 2), rotate('x', b)).cone(0.105, 0.13, matte(i % 5 ? '#E8485A' : '#F07A6A', 0.35), 6).end(); }); stem(g, 0.9, 0.36, 0.07); leaf(g, 0.98, 0.4, 0.8, 0.22); leaf(g, 0.98, 2.6, 0.7, 0.2, '#6CC25A'); face(g, 0.95, 1, 1); },
  (g) => { g.sphere(0.97, lacquer('#5B1E4A'), 34); for (let i = 0; i < 4; i++) { g.at(translate(0, 0.86, 0), rotate('y', (i * Math.PI) / 2 + 0.4), rotate('z', -0.18), scale(1, 0.42, 1), translate(0.36, 0, 0)).sphere(0.34, matte('#7DB84A', 0.4), 14).end(); } g.at(translate(0, 0.95, 0)).cylinder(0.1, 0.3, matte('#5E8A36', 0.3), 0.03, 10).end(); around(7, (a) => { g.at(translate(0, -0.95, 0), rotate('y', a), translate(0.13, 0, 0), scale(1, 0.4, 0.7)).sphere(0.09, matte('#8A5A78', 0.3), 8).end(); }); face(g, 0.98, 0, 1); },
  (g) => { g.sphere(0.88, matte('#D92B3A', 0.35), 30); const rnd = seeded(3); spread(190, (p, _a, _b, i) => { if (facing(p, 0.56)) return; const w = 0.12 + rnd() * 0.1, tip = rnd() * TAU; const at = (t: number): Vec3 => [p[0] * (0.84 + t * 0.32) + Math.cos(tip) * w * t * t, p[1] * (0.84 + t * 0.32) + 0.09 * t * t - 0.02, p[2] * (0.84 + t * 0.32) + Math.sin(tip) * w * t * t]; g.tube(at, (t) => 0.036 * (1 - t * 0.85), matte(i % 3 ? '#E8404A' : i % 2 ? '#F2A04A' : '#C9DE5A', 0.3), 4, 3); }); stem(g, 0.85, 0.35, 0.07); leaf(g, 0.98, 1, 0.75, 0.2); face(g, 0.9, 1, 1); },
  (g) => { bumpy(g, matte('#FF9A2E', 0.7), (a, b) => 0.985 + 0.007 * Math.sin(a * 23 + b * 9) * Math.sin(b * 21) - 0.05 * Math.exp(-((b * 5) ** 2)), 56, 34); g.at(translate(0, 0.93, 0), rotate('x', -Math.PI / 2)).at(rotate('x', Math.PI / 2)).star(0.15, 0.03, matte('#6BA53A', 0.4)).end().end(); stem(g, 0.92, 0.2, 0.05, '#5E8A36'); leaf(g, 1.0, 0.3, 0.72, 0.21, '#3F9E48'); face(g, 0.985, 2, 1); },
  (g) => { g.at(scale(1, 1, 1)).sphere(0.95, matte('#F0337E', 0.5), 34).end(); for (let row = 0; row < 5; row++) around(row === 0 || row === 4 ? 5 : 8, (a, i) => { const b = 0.38 + row * 0.56, p: Vec3 = [Math.sin(b) * Math.cos(a + row * 0.4), Math.cos(b), Math.sin(b) * Math.sin(a + row * 0.4)]; if (facing(p, 0.66)) return; g.at(translate(p[0] * 0.9, p[1] * 0.9, p[2] * 0.9), rotate('y', -(a + row * 0.4)), rotate('z', -b * 0.75 + 0.1)); petal(g, matte(i % 2 ? '#8CCB45' : '#6FBF4A', 0.4), 0.02, 0.16, -0.04, 0.42, 0.17, -0.12, 0.9); petal(g, matte('#F0508E', 0.4), 0, 0.12, -0.06, 0.26, 0.2, -0.05, 0.9); g.end(); }); around(6, (a) => { g.at(translate(0, 0.88, 0), rotate('y', a)); petal(g, matte('#6FBF4A', 0.4), 0.05, 0.24, 0, 0.5, 0.13, -0.16); g.end(); }); face(g, 0.96, 0, 1); },
  (g) => { bumpy(g, lacquer('#C21F3A'), (a, b) => 0.97 + 0.025 * Math.cos(a * 6) * Math.sin(b) ** 2, 48, 30); g.at(translate(0, 0.9, 0)).lathe([[0.3, 0], [0.24, 0.12], [0.26, 0.24]], matte('#D9553D', 0.4), 18); around(6, (a) => { g.at(rotate('y', a)); petal(g, matte('#E07A45', 0.4), 0.2, 0.34, 0.18, 0.28, 0.12, -0.05); g.end(); }); around(9, (a) => g.at(rotate('y', a), translate(0.1, 0.18, 0)).cylinder(0.02, 0.16, matte('#F6D36B'), 0.004, 5).end()); g.end(); face(g, 0.98, 1, 1); },
  (g) => { bumpy(g, wood('#8A5A34', 0.15), (a, b) => 0.97 + 0.02 * Math.sin(a * 17 + Math.sin(b * 9) * 2), 56, 26); const rnd = seeded(9); for (let i = 0; i < 90; i++) { const a = rnd() * TAU, b = 0.25 + rnd() * 2.5, L = 0.2 + rnd() * 0.3; const p = (t: number): Vec3 => { const q = b + (t - 0.5) * L; return [Math.sin(q) * Math.sin(a) * 1.0, Math.cos(q) * 1.0, Math.sin(q) * Math.cos(a) * 1.0]; }; if (!facing(p(0.5), 0.6)) g.tube(p, () => 0.013, matte(i & 1 ? '#C99A62' : '#6B4224', 0.1), 5, 4); } g.at(translate(0, 0.9, 0)).cylinder(0.42, 0.12, matte('#FFF9EA', 0.5), 0.04, 24).at(translate(0, 0.09, 0)).cylinder(0.33, 0.045, { color: '#DDF3F0', gloss: 1 }, 0.01, 24).end().at(translate(0.14, 0.05, 0), rotate('z', -0.3)).cylinder(0.05, 0.75, lacquer('#FF4F6D'), 0.01, 9).end().end(); around(8, (a) => { g.at(translate(-0.24, 1.22, 0), rotate('z', 0.3), rotate('y', a)); g.flat([[0, 0], [0.34, -0.12], [0.34, 0.12]], 0.02, matte(Math.round((a / TAU) * 8) & 1 ? '#FFD23F' : '#FF5B8A', 0.3)); g.end(); }); g.at(translate(-0.24, 1.02, 0), rotate('z', 0.3)).cylinder(0.02, 0.24, matte('#C99A5B'), 0.004, 5).end(); face(g, 0.99, 2, 1); },
  (g) => { for (let i = 0; i < 20; i++) { const a0 = (i / 20) * TAU, a1 = ((i + 1) / 20) * TAU, edge = (a: number, b: number, k: number) => a + 0.075 * Math.sin(b * 11 + k * 2.1) * Math.sin(b); g.surface(3, 24, matte(i & 1 ? '#6CC24A' : '#1F6B34', 0.75), (u, v) => { const b = v * Math.PI, a = edge(a0, b, i % 20) * (1 - u) + (i === 19 ? edge(0, b, 0) + TAU : edge(a1, b, i + 1)) * u; return [Math.sin(b) * Math.sin(a) * 0.985, Math.cos(b) * 0.985, Math.sin(b) * Math.cos(a) * 0.985]; }, () => [0, 0, 0]); } g.tube((t) => [Math.sin(t * 9) * 0.1 * t, 0.96 + t * 0.26, Math.cos(t * 9) * 0.1 * t - 0.05], (t) => 0.045 - t * 0.02, matte('#6B8F3C', 0.3), 22, 7); g.at(translate(0, 0.94, 0), scale(1, 0.3, 1)).sphere(0.16, matte('#8FB04A'), 10).end(); face(g, 0.99, 1, 1); },
  (g) => { g.sphere(0.88, matte('#A9A83A', 0.3), 34); spread(230, (p, a, b, i) => { const front = facing(p, 0.56); if (front) return; g.at(translate(p[0] * 0.84, p[1] * 0.84, p[2] * 0.84), rotate('y', -a + Math.PI / 2), rotate('x', b)).cone(0.14, 0.27, matte(['#B8B63E', '#8F9A34', '#CFC24A'][i % 3], 0.35), 6).end(); }); g.at(scale(1, 1, 1)).sphere(0.9, matte('#B8B63E', 0.35), 30).end(); g.at(translate(0, 0.86, 0)).lathe([[0.2, 0], [0.12, 0.12], [0.1, 0.4], [0.15, 0.48], [0, 0.52]], wood('#7A5232'), 14).end(); around(7, (a) => { g.at(translate(0, 1.0, 0), rotate('y', a)); petal(g, gold(), 0.16, 0.3, 0, 0.32, 0.1, -0.06); g.end(); }); face(g, 0.92, 2, 1); },
];
export function fruitGeo(kind: number) { const g = new Geo(); MAKE[kind](g); return g; }

/** โถแก้ว ครึ่งกว้าง w สูง h ลึก d */
export function jarGeo(w: number, h: number, d: number) {
  const g = new Geo(), p: Paint = { color: '#CFEFFF', gloss: 1 }, t = 0.16;
  g.at(translate(0, h / 2, -d - t / 2)).box(w * 2 + t * 2, h, t, p, 0.06, 2).end();
  for (const s of [1, -1]) g.at(translate(s * (w + t / 2), h / 2, 0)).box(t, h, d * 2, p, 0.06, 2).end();
  return g;
}
export function standGeo(w: number, h: number, d: number) {
  const g = new Geo(), W = w + 0.16;
  g.at(translate(0, -0.22, 0)).box(W * 2 + 0.5, 0.44, d * 2 + 0.7, wood('#8A5230', 0.7), 0.1, 3).end();
  g.at(translate(0, -0.55, 0)).box(W * 2 + 1.1, 0.26, d * 2 + 1.2, wood('#6B3E22', 0.6), 0.08, 2).end();
  for (const s of [1, -1]) { g.at(translate(s * W, h, 0)).box(0.3, 0.16, d * 2 + 0.4, gold('#E8B04A'), 0.06, 2).end(); for (const z of [1, -1]) { g.at(translate(s * (W + 0.02), h / 2, z * (d + 0.06))).box(0.13, h, 0.13, gold('#E8B04A'), 0.05, 2).end(); g.at(translate(s * (W + 0.02), h + 0.2, z * (d + 0.06))).sphere(0.17, gold('#FFD777'), 12).end(); } }
  g.at(translate(0, h, -d - 0.08)).box(W * 2 + 0.2, 0.16, 0.26, gold('#E8B04A'), 0.06, 2).end();
  // ป้ายไม้หน้าฐาน
  g.at(translate(0, -0.22, d + 0.37)).box(2.6, 0.32, 0.06, gold('#E8B04A'), 0.05, 2).end();
  for (let i = -4; i <= 4; i++) g.at(translate(i * 0.26, -0.22, d + 0.41), rotate('z', i & 1 ? 0.4 : -0.4), scale(1, 0.5, 0.3)).sphere(0.1, matte('#4FA84E', 0.4), 8).end();
  return g;
}
/** โต๊ะตลาดผลไม้และของรอบโถ */
export function tableGeo() {
  const g = new Geo(), rnd = seeded(12);
  for (let i = 0; i < 9; i++) g.at(translate(0, -0.86, -7.6 + i * 1.72)).box(42, 0.34, 1.66, wood(['#A8703E', '#B57C48', '#9C6636'][i % 3], 0.45), 0.05, 2).end();
  g.at(translate(0, -1.4, 6.8)).box(42, 0.9, 0.3, wood('#7A4A26', 0.4), 0.05, 1).end();
  const basket = (x: number, z: number, r: number, kind: number, n: number) => {
    g.at(translate(x, -0.68, z)).lathe([[r * 0.72, 0], [r, r * 0.55], [r * 1.05, r * 0.6], [r * 0.95, r * 0.6], [r * 0.7, 0.12], [0, 0.1]], wood('#D9A65B', 0.3), 28);
    for (let k = 0; k < 4; k++) g.at(translate(0, 0.08 + k * r * 0.14, 0)).torus(r * (0.76 + k * 0.075), 0.045, matte(k & 1 ? '#E8C07A' : '#B9803E', 0.3), 28).end();
    g.at(translate(0, r * 0.6, 0)).torus(r * 1.02, 0.075, wood('#B9803E'), 28).end();
    for (let i = 0; i < n; i++) { const a = i * 2.4, q = r * 0.72 * Math.sqrt(i / n), s = r * 0.27; g.at(translate(Math.cos(a) * q, r * 0.62 + (r * 0.72 - q) * 0.55, Math.sin(a) * q), rotate('y', rnd() * 6), rotate('x', (rnd() - 0.5) * 1.2), scale(s)); SIMPLE[kind](g); g.end(); }
    g.end();
  };
  basket(-6.6, -1.2, 1.7, 0, 12); basket(6.7, -1.6, 1.8, 1, 12); basket(-10.6, 0.6, 1.8, 2, 12); basket(10.8, 0.2, 1.7, 0, 12); basket(-8.4, -4.6, 1.7, 1, 11); basket(8.9, -4.9, 1.8, 2, 11);
  for (const s of [1, -1]) { // เสาไม้ไผ่และพวงโคม
    g.at(translate(s * 12.6, -1, -6)).cylinder(0.24, 16, wood('#B98F4E', 0.3), 0.04, 10).end();
    for (let k = 0; k < 5; k++) g.at(translate(s * 12.6, 1 + k * 2.6, -6)).torus(0.25, 0.05, wood('#8A6430'), 14).end();
  }
  g.tube((t) => [(t - 0.5) * 25.2, 12.6 - Math.sin(t * Math.PI) * 1.4, -6], () => 0.05, matte('#6B4A2A'), 40, 6);
  for (let i = 0; i < 9; i++) { const t = (i + 0.5) / 9, y = 12 - Math.sin(t * Math.PI) * 1.4; g.at(translate((t - 0.5) * 25.2, y, -6)).lathe([[0.2, -0.45], [0.48, -0.2], [0.5, 0], [0.48, 0.2], [0.2, 0.45]], glow(['#FF7A3D', '#FFD36B', '#FF5B8A'][i % 3]), 14).cylinder(0.02, 0.6, matte('#6B4A2A'), 0.004, 5).end(); }
  return g;
}
const SIMPLE: ((g: Geo) => void)[] = [
  (g) => { g.sphere(1, matte('#FF9A2E', 0.6), 14); leaf(g, 0.95, 1, 0.9, 0.26); },
  (g) => { g.sphere(1, lacquer('#5B1E4A'), 14); for (let i = 0; i < 4; i++) g.at(translate(0, 0.86, 0), rotate('y', i * 1.57), scale(1, 0.4, 1), translate(0.36, 0, 0)).sphere(0.36, matte('#7DB84A', 0.4), 8).end(); },
  (g) => { g.sphere(1, matte('#E23A4E', 0.4), 14); leaf(g, 0.95, 2, 0.9, 0.26, '#6CC25A'); },
];
