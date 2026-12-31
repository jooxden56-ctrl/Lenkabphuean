import type { ObstacleKind } from '../../shared/solo/runner.ts';
import { Geo, rotate, scale, translate, type Paint, type Vec3 } from '../gl/geo.ts';
import { TAU, around, glow, gold, jade, kranok, lacquer, marble, matte, paint, petal, rock, seeded, wood } from '../gl/sculpt.ts';

/** ฉากวิ่งไปทาง -z ทุกชิ้นวางหน้าสุดที่ z = 0 แล้วยาวไปทาง -z */
export const CHUNK = 40;
const FRUIT = ['#FF8A1F', '#E5354A', '#FFD23F', '#7BC043', '#B0307A'];

// ── ตัวละคร: หันหน้าไปทาง +z แยกชิ้นตามข้อต่อ ─────────────────────────
export interface Rig { body: Geo; arm: Geo; thigh: Geo; shin: Geo; hip: number; hipX: number; shoulder: Vec3; knee: number }

/** outfit คือรหัสชุดจากร้าน ชุดธรรมดาใช้สีของผู้เล่น ชุดพิเศษเหลือสีของผู้เล่นไว้เป็นจุดเด่นให้แยกกันออก */
export function hero(outfit = ''): Rig {
  const mine: Paint = { color: '#FFFFFF', tint: true, gloss: 0.4 }, skin = matte('#FFD2AE', 0.3), hair = matte('#5A3018', 0.45), white = matte('#FFFFFF', 0.5);
  const farmer = outfit === 'hero-farmer', ninja = outfit === 'hero-ninja', astro = outfit === 'hero-astro', royal = outfit === 'hero-royal';
  const hoodie: Paint = farmer ? matte('#2C4F9E', 0.15) : ninja ? matte('#2B2D4A', 0.3) : astro ? matte('#F4F7FF', 0.7) : royal ? lacquer('#A3142A') : mine;
  const short: Paint = farmer ? matte('#23407F', 0.15) : ninja ? matte('#23253E', 0.3) : astro ? matte('#E3E8F5', 0.7) : royal ? gold('#E8B040') : matte('#2B3270', 0.2);
  const shoe: Paint = farmer ? wood('#8A5A34') : ninja ? matte('#15162A', 0.3) : astro ? mine : royal ? gold() : lacquer('#E5354A');
  const body = new Geo();
  body.at(scale(1, 1, 0.8)).lathe([[0, 0.55], [0.17, 0.55], [0.215, 0.6], [0.22, 0.7], [0.235, 0.86], [0.22, 0.98], [0.15, 1.07], [0, 1.09]], hoodie, 22).end();
  body.at(translate(0, 1.05, -0.03), rotate('x', -0.25), scale(1, 0.8, 1)).torus(0.15, 0.062, hoodie, 20).end();
  body.at(scale(1, 1, 0.82), translate(0, 0.57, 0)).torus(0.195, 0.03, white, 20).end();
  body.at(translate(0, 0.7, 0.155), rotate('x', 0.1)).box(0.24, 0.13, 0.05, hoodie, 0.025, 2).end();
  for (const s of [1, -1]) body.at(translate(s * 0.05, 0.94, 0.17)).cylinder(0.011, 0.11, white, 0.004, 6).end();
  if (farmer) { // ผ้าขาวม้าคาดเอว
    for (let k = 0; k < 14; k++) body.at(scale(1, 1, 0.85), rotate('y', (k / 14) * TAU), translate(0.215, 0.66, 0)).box(0.05, 0.085, 0.1, k & 1 ? mine : matte('#FFF3D0', 0.2), 0.015, 1).end();
  }
  if (ninja) for (const s of [1, -1]) body.at(translate(s * 0.07, 0.93, -0.27), rotate('z', s * 0.6)).box(0.045, 0.62, 0.05, lacquer('#15162A'), 0.015, 1).at(translate(0, 0.36, 0)).box(0.05, 0.16, 0.055, mine, 0.015, 1).end().end();
  if (astro) { body.at(translate(0, 0.82, 0.17)).box(0.2, 0.13, 0.06, matte('#8FA3D0', 0.8), 0.02, 2).end(); for (const s of [-0.05, 0, 0.05]) body.at(translate(s, 0.83, 0.205)).sphere(0.016, glow(s ? '#FFB03A' : '#5AF0A0'), 7).end(); }
  if (royal) { around(12, (a) => { body.at(translate(0, 1.0, 0), scale(1, 1, 0.85), rotate('y', a)); petal(body, gold(), 0.12, 0.31, 0.02, -0.12, 0.07, 0.02); body.end(); }); body.at(translate(0, 0.84, 0.2), scale(1, 1.2, 0.5)).sphere(0.045, jade('#3DF0A0'), 10).end(); }
  // เป้สะพายหลัง
  if (astro) { body.at(translate(0, 0.86, -0.25)).box(0.36, 0.46, 0.2, matte('#DDE4F2', 0.7), 0.07, 3).end(); for (const s of [1, -1]) body.at(translate(s * 0.1, 0.62, -0.27)).cylinder(0.06, 0.4, mine, 0.03, 12).end(); }
  else if (!ninja && !royal) { body.at(translate(0, 0.83, -0.24)).box(0.32, 0.38, 0.17, farmer ? wood('#D9A65B') : lacquer('#FFC928'), 0.07, 3).end();
  body.at(translate(0, 0.76, -0.33)).box(0.22, 0.17, 0.06, farmer ? wood('#B9803E') : lacquer('#FF8A1F'), 0.025, 2).end(); }
  if (royal) body.surface(10, 12, mine, (u, v) => { const x = (u - 0.5) * (0.36 + v * 0.3); return [x, 1.04 - v * 0.72, -0.2 - v * 0.16 - Math.sin(u * 14) * 0.015 * v]; }, (_u, _v, p) => [p[0], p[1], p[2] + 1]);
  if (!ninja && !royal && !astro) body.at(translate(0, 1.03, -0.24), rotate('x', Math.PI / 2)).torus(0.045, 0.014, matte('#8A4A16'), 12).end();
  // หัวโตแบบการ์ตูน
  body.at(translate(0, 1.38, 0.01));
  body.at(scale(1.02, 0.96, 0.95)).sphere(0.29, skin, 28).end();
  for (const s of [1, -1]) {
    body.at(translate(s * 0.285, -0.02, 0), scale(0.55, 1, 0.8)).sphere(0.068, skin, 12).end();
    body.at(translate(s * 0.105, 0.015, 0.238), rotate('y', s * 0.36), scale(0.82, 1.12, 0.42)).sphere(0.077, white, 16).end();
    body.at(translate(s * 0.1, 0.008, 0.267), rotate('y', s * 0.36), scale(0.8, 1.08, 0.36)).sphere(0.05, lacquer('#3B1E10'), 14).end();
    body.at(translate(s * 0.088, 0.034, 0.287)).sphere(0.014, glow('#FFFFFF'), 8).end();
    body.at(translate(s * 0.115, 0.115, 0.245), rotate('z', s * -0.12), rotate('y', s * 0.4)).box(0.095, 0.02, 0.02, hair, 0.009, 1).end();
    body.at(translate(s * 0.175, -0.085, 0.205), rotate('y', s * 0.7), scale(1, 0.65, 0.3)).sphere(0.043, matte('#FF9A8A'), 10).end();
  }
  body.at(translate(0, -0.035, 0.285), scale(1, 0.8, 1)).sphere(0.024, skin, 8).end();
  body.tube((t) => { const a = (t - 0.5) * 1.9; return [Math.sin(a) * 0.082, -0.075 - Math.cos(a) * 0.045, 0.262 - Math.abs(Math.sin(a)) * 0.02]; }, (t) => 0.012 * Math.sin(Math.PI * (0.12 + t * 0.76)), matte('#A8323A'), 14, 7);
  body.at(translate(0, 0.045, -0.035), scale(1.05, 0.98, 1)).lathe([[0.292, -0.02], [0.3, 0.06], [0.26, 0.17], [0.16, 0.255], [0, 0.29]], hair, 24).end();
  body.at(translate(0, -0.03, -0.075), scale(1.05, 0.98, 0.95)).sphere(0.275, hair, 22).end();
  const tuft = (x: number, y: number, z: number, rx: number, rz: number, r: number, h: number) => body.at(translate(x, y, z), rotate('z', rz), rotate('x', rx)).cone(r, h, hair, 9).end();
  for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.32; tuft(Math.sin(a) * 0.25, 0.17 - Math.abs(a) * 0.05, Math.cos(a) * 0.22, 2.3, -a * 0.9, 0.078, 0.15); }
  for (let i = 0; i < 11; i++) { const a = i * 2.4, d = 0.05 + (i % 4) * 0.045; tuft(Math.cos(a) * d, 0.24 - d * 0.5, Math.sin(a) * d - 0.05, Math.sin(a) * 0.7 - 0.25, -Math.cos(a) * 0.7, 0.085, 0.17); }
  for (let i = 0; i < 6; i++) { const a = Math.PI + (i - 2.5) * 0.42; tuft(Math.sin(a) * 0.24, -0.08, Math.cos(a) * 0.24 - 0.03, -2.5, -Math.sin(a) * 0.5, 0.08, 0.16); }
  if (farmer) body.at(translate(0, 0.2, 0), rotate('x', -0.1)).lathe([[0.5, 0], [0.49, 0.03], [0.3, 0.13], [0.17, 0.22], [0.16, 0.29], [0, 0.31]], matte('#E8CC88', 0.2), 28).lathe([[0.17, 0.215], [0.178, 0.25], [0.165, 0.275]], mine, 24).lathe([[0, 0.02], [0.49, -0.005]], matte('#C9A25B'), 28).end();
  if (ninja) {
    body.at(scale(1.08, 1.02, 1.04)).lathe([[0.2, -0.24], [0.27, -0.14], [0.292, -0.035], [0.29, -0.03]], matte('#2B2D4A', 0.3), 26).end();
    body.at(translate(0, 0.13, 0)).lathe([[0.285, -0.035], [0.3, 0], [0.285, 0.04]], mine, 26).end();
    for (const s of [1, -1]) body.tube((t) => [s * (0.03 + t * 0.12), 0.13 - t * 0.14 + Math.sin(t * 5) * 0.03, -0.29 - t * 0.28], (t) => 0.034 - t * 0.012, mine, 12, 6);
  }
  if (astro) { body.lathe([[0.31, -0.24], [0.35, -0.2], [0.31, -0.16]], gold('#C9D6EE'), 26); body.at(translate(0, 0.02, -0.12), scale(1.12, 1.08, 1)).sphere(0.32, matte('#F4F7FF', 0.8), 26).end(); for (const s of [1, -1]) body.at(translate(s * 0.36, 0.02, -0.02), rotate('z', Math.PI / 2), translate(0, -0.03, 0)).cylinder(0.085, 0.06, mine, 0.02, 16).end(); }
  if (royal) {
    const tiers: [number, number][] = [[0.27, 0.12], [0.305, 0.14], [0.305, 0.19], [0.26, 0.21]];
    for (let k = 0; k < 5; k++) { const r = 0.23 * (1 - k / 5.6) ** 1.2, y = 0.22 + k * 0.07; tiers.push([r, y], [r * 1.13, y + 0.015], [r * 1.13, y + 0.032], [r * 0.85, y + 0.055]); }
    body.lathe([...tiers, [0.02, 0.6], [0.01, 0.8], [0, 0.82]], gold(), 24);
    around(9, (a, i) => { body.at(rotate('y', a), translate(0.3, 0.17, 0)).sphere(0.026, jade(i & 1 ? '#3DF0A0' : '#FF4A5E'), 8).end(); body.at(rotate('y', a + 0.35), translate(0.285, 0.18, 0), rotate('z', -0.2), rotate('y', Math.PI / 2)); kranok(body, 0.14, 0.02, gold('#FFD777')); body.end(); });
  }
  body.end();
  const arm = new Geo();
  arm.sphere(0.075, hoodie, 12).at(translate(0, -0.2, 0)).lathe([[0.06, 0], [0.068, 0.1], [0.075, 0.2]], hoodie, 12).sphere(0.062, hoodie, 12).at(rotate('x', -1.5), translate(0, -0.17, 0)).lathe([[0.052, 0], [0.06, 0.03], [0.058, 0.17]], hoodie, 12).at(translate(0, -0.035, 0)).sphere(0.056, skin, 12).end().end().end();
  const thigh = new Geo();
  thigh.sphere(0.1, short, 12).at(translate(0, -0.27, 0)).lathe([[0, 0.02], [0.098, 0.02], [0.105, 0.05], [0.1, 0.27]], short, 14).at(translate(0, -0.02, 0)).cylinder(0.056, 0.08, skin, 0.01, 10).end().end();
  const shin = new Geo();
  shin.sphere(0.055, skin, 10).at(translate(0, -0.25, 0)).cylinder(0.052, 0.25, skin, 0.01, 10).cylinder(0.06, 0.1, white, 0.012, 12).end();
  shin.at(translate(0, -0.265, 0.045)).box(0.13, 0.09, 0.26, shoe, 0.044, 3).end().at(translate(0, -0.312, 0.045)).box(0.14, 0.035, 0.28, white, 0.017, 2).end();
  return { body, arm, thigh, shin, hip: 0.63, hipX: 0.1, shoulder: [0.245, 0.98, 0], knee: 0.29 };
}

/** ยักษ์วัด สัดส่วนเท่าคนแล้วขยายตอนวาด */
export function yaksha(): Rig {
  const skin: Paint = { color: '#2E9B5A', gloss: 0.6 }, dark = lacquer('#176B3C'), red = lacquer('#B31B2E'), body = new Geo();
  body.at(scale(1, 1, 0.8)).lathe([[0, 0.5], [0.23, 0.5], [0.27, 0.62], [0.24, 0.72], [0.31, 0.92], [0.33, 1.03], [0.24, 1.14], [0, 1.17]], skin, 22).end();
  body.at(scale(1, 1, 0.82)).lathe([[0.285, 0.5], [0.3, 0.55], [0.27, 0.64], [0.25, 0.68]], red, 24).end();
  for (const y of [0.68, 0.72]) body.at(translate(0, y, 0), scale(1, 0.7, 0.82)).torus(0.252, 0.026, gold(), 26).end();
  around(16, (a) => { body.at(translate(0, 1.1, 0), scale(1, 1, 0.85), rotate('y', a)); petal(body, gold(), 0.17, 0.4, -0.02, -0.13, 0.085, 0.02); body.end(); });
  body.at(translate(0, 0.96, 0.27), scale(1, 1.2, 0.4)).sphere(0.075, jade('#FF4A5E'), 12).end();
  for (const s of [1, -1]) for (const k of [0, 1]) { body.at(translate(s * 0.33, 1.08, 0), rotate('z', s * (-0.9 + k * 0.35)), scale(s, 1, 1)); kranok(body, 0.24, 0.03, gold()); body.end(); }
  body.at(translate(0, 1.4, 0.02));
  body.at(scale(1.05, 0.96, 0.95)).sphere(0.26, skin, 24).end();
  body.at(translate(0, -0.11, 0.1), scale(1.1, 0.62, 0.95)).sphere(0.2, skin, 18).end();
  for (const s of [1, -1]) {
    body.at(translate(s * 0.1, 0.05, 0.215), rotate('y', s * 0.35), scale(1, 1, 0.5)).sphere(0.075, paint('#FFFBE8', 1), 16).end();
    body.at(translate(s * 0.095, 0.045, 0.25)).sphere(0.032, lacquer('#7A0F1C'), 12).end();
    body.tube((t) => [s * (0.03 + t * 0.17), 0.12 + Math.sin(t * 2.8) * 0.055, 0.25 - t * 0.09], (t) => 0.024 * (1 - t * 0.7), dark, 14, 7);
    body.at(translate(s * 0.085, -0.13, 0.27), rotate('z', s * -0.22), rotate('x', 0.3)).cone(0.024, 0.13, paint('#FFFBE8', 1), 9).end();
    body.at(translate(s * 0.27, 0, 0), rotate('z', s * -0.25)); kranok(body, 0.22, 0.03, gold()); body.end();
    body.at(translate(s * 0.045, -0.035, 0.27)).sphere(0.034, dark, 10).end();
  }
  body.tube((t) => { const a = (t - 0.5) * 2.2; return [Math.sin(a) * 0.13, -0.17 + Math.cos(a) * 0.02, 0.275 - Math.abs(Math.sin(a)) * 0.05]; }, () => 0.022, red, 16, 7);
  // ชฎา
  const tiers: [number, number][] = [[0.262, 0.1], [0.285, 0.13], [0.285, 0.17], [0.25, 0.19]];
  for (let k = 0; k < 6; k++) { const r = 0.24 * (1 - k / 6.6) ** 1.2, y = 0.2 + k * 0.07; tiers.push([r, y], [r * 1.13, y + 0.015], [r * 1.13, y + 0.032], [r * 0.85, y + 0.055]); }
  tiers.push([0.02, 0.66], [0.01, 0.86], [0, 0.88]);
  body.lathe(tiers, gold(), 24);
  around(9, (a) => { body.at(rotate('y', a), translate(0.27, 0.16, 0), rotate('z', -0.2), rotate('y', Math.PI / 2)); kranok(body, 0.13, 0.02, gold('#FFD777')); body.end(); });
  body.end();
  const arm = new Geo();
  arm.sphere(0.105, skin, 12).at(translate(0, -0.05, 0)).torus(0.1, 0.022, gold(), 16).end().at(translate(0, -0.25, 0)).lathe([[0.08, 0], [0.1, 0.12], [0.1, 0.25]], skin, 12).sphere(0.082, skin, 12).at(rotate('x', -1.4), translate(0, -0.24, 0)).lathe([[0.066, 0], [0.085, 0.24]], skin, 12).at(translate(0, 0.03, 0)).torus(0.07, 0.024, gold(), 16).end().at(translate(0, -0.05, 0)).sphere(0.085, skin, 12);
  arm.at(rotate('x', Math.PI / 2 + 0.3), translate(0, -0.3, 0)).lathe([[0, 0], [0.075, 0.02], [0.09, 0.12], [0.05, 0.2], [0.035, 0.25], [0.035, 0.62], [0.06, 0.66], [0.095, 0.8], [0.1, 0.95], [0.06, 1.08], [0, 1.16]], gold('#D99A2E'), 14).end().end().end().end();
  const thigh = new Geo().sphere(0.13, red, 12).at(translate(0, -0.27, 0)).lathe([[0, 0], [0.12, 0], [0.145, 0.06], [0.135, 0.27]], red, 14).torus(0.12, 0.022, gold(), 16).end();
  const shin = new Geo().sphere(0.08, skin, 10).at(translate(0, -0.27, 0)).lathe([[0.065, 0], [0.085, 0.15], [0.08, 0.27]], skin, 12).at(translate(0, 0.03, 0)).torus(0.07, 0.026, gold(), 14).end().end().at(translate(0, -0.29, 0.06)).box(0.17, 0.09, 0.33, skin, 0.04, 3).end();
  return { body, arm, thigh, shin, hip: 0.6, hipX: 0.14, shoulder: [0.36, 1.06, 0], knee: 0.29 };
}

// ── ของชิ้นใหญ่ข้างทาง ───────────────────────────────────────────────
function palm(g: Geo, h: number, seed: number) {
  const rnd = seeded(seed), lean = (rnd() - 0.5) * 1.6, top: Vec3 = [lean, h, 0];
  g.tube((t) => [lean * t * t, h * t, 0], (t) => 0.2 - t * 0.08 + 0.012 * Math.sin(t * h * 9), wood('#8A6A48'), 18, 8);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + rnd(), L = 2.1 + rnd() * 0.7;
    g.at(translate(...top), rotate('y', a)).surface(4, 7, matte(i & 1 ? '#3F9E48' : '#57B955', 0.35), (u, v) => { const s = u * 2 - 1, w = Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.88)) * 0.42; return [v * L, 0.5 * Math.sin(v * 2.4) - v * v * 1.7 - Math.abs(s) * w * 0.55, s * w]; }, (_u, _v, p) => [p[0], p[1] - 1, p[2]]).end(); }
  for (let i = 0; i < 4; i++) g.at(translate(top[0] + Math.cos(i * 1.7) * 0.22, h - 0.2, Math.sin(i * 1.7) * 0.22)).sphere(0.17, matte('#6BA53A', 0.4), 8).end();
}
/** หลังคาจั่วหันหน้าจั่วไปทาง z */
const gable = (g: Geo, w: number, h: number, d: number, p: Paint) => g.prism([[0, h], [-w / 2, 0], [-w / 2 + 0.12, -0.1], [0, h - 0.24], [w / 2 - 0.12, -0.1], [w / 2, 0]], d, p);
function boat(g: Geo, hull: string, seed: number) {
  const rnd = seeded(seed), w = (u: number) => 0.62 * (1 - u ** 4) ** 0.7 + 0.03, rise = (u: number) => 0.55 * u ** 4;
  g.surface(8, 20, wood(hull, 0.5), (a, v) => { const u = v * 2 - 1; return [Math.cos(a * Math.PI) * w(u), rise(u) - Math.sin(a * Math.PI) * 0.42 * (1 - u ** 6) ** 0.5, u * 2.5]; }, (_a, v) => [0, 0.6, (v * 2 - 1) * 2.2]);
  g.surface(8, 20, wood('#5C3820', 0.3), (a, v) => { const u = v * 2 - 1; return [Math.cos(a * Math.PI) * w(u) * 0.88, rise(u) - Math.sin(a * Math.PI) * 0.2, u * 2.4]; }, (_a, v) => [0, -3, (v * 2 - 1) * 2.4]);
  for (let b = 0; b < 3; b++) { g.at(translate(0, 0, -1.3 + b * 0.95)).lathe([[0, -0.12], [0.36, -0.12], [0.44, 0.1], [0.4, 0.12]], matte('#C99A5B'), 12); for (let i = 0; i < 9; i++) { const a = i * 2.4, d = 0.1 * Math.sqrt(i); g.at(translate(Math.cos(a) * d, 0.14 + (0.3 - d) * 0.35, Math.sin(a) * d)).sphere(0.105, matte(FRUIT[(b + seed + (rnd() > 0.85 ? 1 : 0)) % 5], 0.6), 8).end(); } g.end(); }
  // แม่ค้าสวมงอบ
  g.at(translate(0, 0, 1.55)).lathe([[0, -0.1], [0.27, -0.1], [0.24, 0.25], [0.17, 0.45], [0, 0.48]], matte(['#E0459B', '#2F7BFF', '#17B26A'][seed % 3]), 12).at(translate(0, 0.6, 0)).sphere(0.17, matte('#F2C09A', 0.3), 12).end().at(translate(0, 0.68, 0)).lathe([[0.4, 0], [0.38, 0.03], [0.16, 0.2], [0.12, 0.26], [0, 0.27]], matte('#E8CC88'), 16).end().end();
}
function lantern(g: Geo, color: string, r = 0.17) { g.lathe([[r * 0.45, -r], [r, -r * 0.5], [r * 1.1, 0], [r, r * 0.5], [r * 0.45, r]], glow(color), 10); for (const y of [-r * 1.12, r]) g.at(translate(0, y, 0)).cylinder(r * 0.5, r * 0.14, gold(), 0.01, 10).end(); }
function shop(g: Geo, seed: number) { // หันหน้าร้านไปทาง +x
  const rnd = seeded(seed + 5), wall = ['#2F8F86', '#C9553D', '#D9A23A', '#5A6FC0'][seed % 4], awn = ['#E5354A', '#2F7BFF', '#17B26A', '#FF8A1F'][seed % 4];
  for (const [x, z] of [[-1.8, -2.6], [-1.8, 2.6], [1.9, -2.6], [1.9, 2.6]]) g.at(translate(x, -2.4, z)).cylinder(0.14, 2.5, wood('#6B4528'), 0.02, 8).end();
  g.at(translate(0.2, 0.06, 0)).box(4.6, 0.16, 6.4, wood('#9A6A40'), 0.03, 1).end();
  g.at(translate(-0.6, 1.6, 0)).box(2.6, 3, 5.6, wood(wall), 0.05, 1).end();
  g.at(translate(0.74, 1.4, 0)).box(0.1, 2.1, 4.4, matte('#3A2418'), 0.03, 1).end();
  g.at(translate(-0.4, 3.05, 0), rotate('y', Math.PI / 2)); gable(g, 6.8, 1.7, 3.9, matte('#B8452F', 0.3)); g.at(translate(0, 0.05, 0)); gable(g, 7.1, 1.74, 0.16, lacquer('#F6D36B')); g.end().end();
  for (let i = 0; i < 9; i++) g.at(translate(1.65, 2.62, (i - 4) * 0.62), rotate('z', -0.42)).box(1.9, 0.06, 0.62, matte(i & 1 ? '#FFFFFF' : awn, 0.3), 0.02, 1).end();
  g.at(translate(1.55, 0.62, 0)).box(0.9, 0.95, 4.6, wood('#8A5A34'), 0.04, 1).end();
  for (let t = 0; t < 5; t++) { g.at(translate(1.6, 1.14, (t - 2) * 0.88)).box(0.78, 0.1, 0.76, matte('#C99A5B'), 0.03, 1).end(); for (let i = 0; i < 7; i++) g.at(translate(1.42 + (i % 3) * 0.2, 1.26 + (i > 5 ? 0.14 : 0), (t - 2) * 0.88 - 0.2 + Math.floor(i / 3) * 0.2)).sphere(0.115, matte(FRUIT[(t + seed) % 5], 0.6), 8).end(); }
  for (const z of [-2.3, 0, 2.3]) { g.at(translate(2.35, 1.95, z)); lantern(g, rnd() > 0.5 ? '#FF7A3D' : '#FFD36B'); g.end(); }
}
function chedi(g: Geo, s: number) {
  g.at(scale(s));
  for (const [w, h, y] of [[5.4, 0.6, 0.3], [4.6, 0.6, 0.9], [3.8, 0.5, 1.4]]) g.at(translate(0, y, 0)).box(w, h, w, matte('#F7F1E3', 0.3), 0.08, 1).end();
  g.lathe([[1.75, 1.65], [1.82, 1.8], [1.65, 1.95], [1.7, 2.1], [1.5, 2.25], [1.42, 2.5], [1.32, 3.2], [1.05, 3.9], [0.72, 4.25], [0.62, 4.35], [0.62, 4.6], [0.5, 4.66]], gold(), 24);
  const rings: [number, number][] = []; for (let k = 0; k < 9; k++) { const r = 0.46 * (1 - k / 11); rings.push([r * 0.86, 4.66 + k * 0.17], [r, 4.7 + k * 0.17], [r, 4.77 + k * 0.17]); } rings.push([0.05, 6.4], [0.02, 7.5], [0, 7.6]);
  g.lathe(rings, gold('#FFD777'), 18).end();
}
function vihara(g: Geo) { // หน้าบันหันไปทาง +x
  g.at(translate(0, 0.35, 0)).box(8.4, 0.7, 7.4, marble('#EFE6D4'), 0.08, 1).end();
  g.at(translate(-0.6, 2.4, 0)).box(6, 3.6, 5.6, matte('#FBF7EC', 0.3), 0.06, 1).end();
  for (const z of [-2.7, -0.95, 0.95, 2.7]) g.at(translate(3.3, 0.7, z)).lathe([[0.3, 0], [0.24, 0.2], [0.21, 3.1], [0.34, 3.4]], lacquer('#B31B2E'), 12).at(translate(0, 0.25, 0)).torus(0.25, 0.045, gold(), 14).end().at(translate(0, 3, 0)).torus(0.24, 0.05, gold(), 14).end().end();
  g.at(translate(2.45, 1.85, 0)).box(0.12, 2.3, 1.3, lacquer('#8F1527'), 0.05, 1).end().at(translate(2.52, 3.1, 0), rotate('y', Math.PI / 2)); gable(g, 1.7, 0.9, 0.12, gold()); g.end();
  for (let k = 0; k < 3; k++) {
    g.at(translate(-k * 0.25, 4.15 + k * 0.72, 0), rotate('y', Math.PI / 2));
    gable(g, 7.6 - k * 1.5, 2.3 - k * 0.1, 8 - k * 1.9, matte('#1E7A5E', 0.6)); g.at(translate(0, 0.07, 0)); gable(g, 6.9 - k * 1.5, 2.1 - k * 0.1, 8.05 - k * 1.9, matte('#E0702A', 0.6)); g.end();
    g.at(translate(0, 0.1, 4 - k * 0.95)); gable(g, 7.7 - k * 1.5, 2.4 - k * 0.1, 0.14, gold()); g.at(translate(0, 2.2 - k * 0.1, 0), rotate('y', Math.PI)); kranok(g, 1.15, 0.12, gold('#FFD777')); g.end();
    for (const s of [1, -1]) { g.at(translate(s * (3.8 - k * 0.75), 0, 0), scale(s, 1, 1)); kranok(g, 0.7, 0.1, gold('#FFD777')); g.end(); } g.end().end();
  }
}
function glowTree(g: Geo, leaf: string, seed: number) {
  const rnd = seeded(seed), bark = wood('#5B4A66');
  g.tube((t) => [Math.sin(t * 2.4) * 0.8, t * 7, Math.cos(t * 2) * 0.5 - 0.5], (t) => 0.85 - t * 0.5, bark, 20, 10);
  around(5, (a) => g.tube((t) => [Math.cos(a) * (0.4 + t * 1.9), 0.9 - t * 1.05, Math.sin(a) * (0.4 + t * 1.9)], (t) => 0.38 * (1 - t * 0.8), bark, 8, 7));
  for (const [x, y, z, r] of [[0.6, 7.6, -0.6, 2.4], [-1.5, 6.6, 0.4, 1.7], [2.4, 6.5, -0.8, 1.6], [0.3, 6.7, 1.4, 1.5]]) g.at(translate(x, y, z), scale(1, 0.62, 1)).sphere(r, jade(leaf), 14).end();
  for (let k = 0; k < 13; k++) { const a = rnd() * TAU, d = rnd() * 2.6, L = 0.8 + rnd() * 2; g.at(translate(Math.cos(a) * d + 0.4, 6.2 - L, Math.sin(a) * d - 0.4)).cylinder(0.02, L, glow('#BFFFEF'), 0.004, 4).sphere(0.09, glow('#FFF3A8'), 6).end(); }
}
function mushroom(g: Geo, s: number, color: string) { g.at(scale(s)).lathe([[0.16, 0], [0.1, 0.5], [0.14, 0.95]], paint('#EAF6E8'), 9).at(translate(0, 0.85, 0)).lathe([[0.05, 0.03], [0.6, 0], [0.63, 0.1], [0.45, 0.38], [0, 0.54]], jade(color), 16).end(); around(6, (a) => g.at(rotate('y', a), translate(0.4, 1.28, 0)).sphere(0.055, glow('#F4FFE0'), 6).end()); g.end(); }
function crystals(g: Geo, s: number, color: string) { for (const [x, h, r, lean] of [[0, 2.4, 0.3, 0], [0.5, 1.5, 0.22, -0.4], [-0.5, 1.7, 0.22, 0.35], [0.1, 1.1, 0.18, -0.15]]) g.at(scale(s), translate(x, 0, x * 0.4), rotate('z', lean)).lathe([[r * 0.7, 0], [r, h * 0.62], [r, h * 0.62], [0, h]], jade(color), 6).end(); }

// ── ทางวิ่งหนึ่งช่วง (40 เมตร) ฉากละสองแบบสลับกัน ───────────────────
const both = (f: (s: number) => void) => { f(1); f(-1); };
function marketChunk(v: number) {
  const g = new Geo(), rnd = seeded(v * 31 + 7), tones = ['#A8764A', '#B58555', '#9A6A40', '#BD8E5E'];
  for (let i = 0; i < 40; i++) g.at(translate((rnd() - 0.5) * 0.1, -0.08, -0.5 - i)).box(8.7, 0.16, 0.94, wood(tones[Math.floor(rnd() * 4)]), 0.03, 1).end();
  both((s) => {
    g.at(translate(s * 4.1, -0.25, -20)).box(0.3, 0.3, 40, wood('#5E3C22'), 0.05, 1).end();
    for (let i = 0; i < 5; i++) {
      const z = -4 - i * 8;
      g.at(translate(s * 4.35, -2.2, z)).cylinder(0.13, 3.3, wood('#6B4528'), 0.03, 8).at(translate(0, 3.3, 0)).sphere(0.17, gold(), 8).end().end();
      g.tube((t) => [s * 4.35, 1.0 - Math.sin(t * Math.PI) * 0.42, z - t * 8], () => 0.035, matte('#E8CC88'), 10, 5);
    }
    for (let i = 0; i < 2; i++) { g.at(translate(s * 4.35, 1.1, -12 - i * 16)).cylinder(0.05, 1.9, wood('#6B4528'), 0.01, 6).at(translate(-s * 0.35, 1.8, 0)); g.box(0.9, 0.06, 0.06, wood('#6B4528'), 0.02, 1).at(translate(-s * 0.35, -0.26, 0)); lantern(g, i ? '#FF7A3D' : '#FFD36B', 0.2); g.end().end().end(); }
  });
  for (const [s, z, k] of v ? [[1, -10, 0], [-1, -8, 1], [-1, -28, 2]] : [[1, -9, 3], [1, -29, 1], [-1, -24, 0]]) { g.at(translate(s * 9.6, 0, z), scale(-s, 1, 1), rotate('y', 0)); shop(g, k + v); g.end(); }
  for (const [s, z, k] of v ? [[1, -25, 0], [1, -34, 1], [-1, -18, 2]] : [[-1, -7, 0], [-1, -36, 1], [1, -19, 2]]) { g.at(translate(s * 6.3, -0.75, z), rotate('y', (rnd() - 0.5) * 0.35)); boat(g, ['#9A5A30', '#7A3E22', '#B0703C'][k], k + v); g.end(); }
  for (let i = 0; i < 4; i++) { const s = i & 1 ? 1 : -1; g.at(translate(s * (13.5 + rnd() * 3), -1.6, -4 - i * 10)); palm(g, 6.5 + rnd() * 2.5, i + v * 9); g.end(); }
  for (let i = 0; i < 10; i++) { const s = i & 1 ? 1 : -1, x = s * (5.4 + rnd() * 1.2), z = -rnd() * 40; g.at(translate(x, -1.06, z)).cylinder(0.36, 0.02, matte('#3F9E48', 0.5), 0.005, 10).end(); if (i % 3 === 0) { g.at(translate(x, -1.04, z)); around(7, (a) => { g.at(rotate('y', a)); petal(g, jade('#FF8FD0'), 0.03, 0.2, 0, 0.24, 0.09, 0); g.end(); }); g.end(); } }
  return g;
}
function templeChunk(v: number) {
  const g = new Geo(), rnd = seeded(v * 17 + 3);
  for (let r = 0; r < 20; r++) for (let c = 0; c < 3; c++) g.at(translate((c - 1) * 2.86, -0.1, -1 - r * 2)).box(2.8, 0.2, 1.94, marble((r + c) & 1 ? '#E9D9BC' : '#D08F6A', 0.6), 0.04, 1).end();
  both((s) => {
    g.flat([[s * 4.2, 0], [s * 34, 0], [s * 34, -40], [s * 4.2, -40]], -0.24, matte('#79B24A', 0));
    // พญานาคทอดตัวเป็นราวข้างทาง
    g.tube((t) => [s * 4.65, 0.34 + Math.sin(t * TAU * 5) * 0.16, -t * 40], () => 0.2, lacquer('#1F8A5A'), 70, 9);
    g.tube((t) => [s * 4.65, 0.56 + Math.sin(t * TAU * 5) * 0.16, -t * 40], () => 0.06, gold(), 70, 6);
    for (let i = 0; i < 5; i++) {
      const z = -4 - i * 8;
      g.at(translate(s * 5.3, -0.2, z)).lathe([[0.32, 0], [0.32, 0.2], [0.14, 0.4], [0.1, 0.6], [0.09, 2.5], [0.2, 2.6], [0, 2.62]], lacquer('#B31B2E'), 10).at(translate(0, 2.85, 0)); lantern(g, '#FFD36B', 0.24); g.at(translate(0, 0.28, 0)).cone(0.3, 0.5, gold(), 10).end().end().end();
      if (i % 2 === 0) { g.at(translate(s * 6.2, -0.2, z - 4)).cylinder(0.05, 5, wood('#8A5A34'), 0.01, 6); for (let k = 0; k < 7; k++) g.at(translate(-s * 0.36, 4.5 - k * 0.5, 0)).box(0.62 - k * 0.03, 0.47, 0.03, matte(['#E5354A', '#FFC928', '#FFFFFF', '#17B26A', '#2F7BFF', '#FF8A1F', '#E0459B'][k], 0.2), 0.01, 1).end(); g.end(); }
    }
  });
  const big = v ? 1 : -1;
  g.at(translate(big * 13.5, -0.2, -20), rotate('y', big > 0 ? Math.PI : 0)); vihara(g); g.end();
  g.at(translate(-big * 11.5, -0.2, -11)); chedi(g, 1.05); g.end(); g.at(translate(-big * 14.5, -0.2, -30)); chedi(g, 1.45); g.end();
  for (let i = 0; i < 5; i++) { const s = i & 1 ? 1 : -1, x = s * (8 + rnd() * 1.5), z = -3 - i * 8.6; g.at(translate(x, -0.2, z)); g.tube((t) => [Math.sin(t * 3) * 0.2, t * 1.9, 0], (t) => 0.17 - t * 0.07, wood('#8A7A66'), 8, 7); for (const [a, b, c, r] of [[0, 2.4, 0, 0.8], [0.6, 2.1, 0.3, 0.55], [-0.6, 2.1, -0.2, 0.6]]) g.at(translate(a, b, c), scale(1, 0.75, 1)).sphere(r, matte('#4E9A45', 0.2), 10).end(); for (let k = 0; k < 12; k++) { const a = k * 2.4; g.at(translate(Math.cos(a) * 0.85, 2.3 + Math.sin(k) * 0.4, Math.sin(a) * 0.75)).sphere(0.09, matte(k % 3 ? '#FFFFFF' : '#FFD23F', 0.3), 6).end(); } g.end(); }
  return g;
}
function forestChunk(v: number) {
  const g = new Geo(), rnd = seeded(v * 13 + 5), stone = ['#3E6470', '#4A7480', '#365863'];
  for (let r = 0; r < 20; r++) for (let c = 0; c < 4; c++) g.at(translate((c - 1.5) * 2.14 + (r & 1 ? 0.12 : -0.12), -0.1 - rnd() * 0.02, -1 - r * 2)).box(2.02, 0.2, 1.88, marble(stone[Math.floor(rnd() * 3)], 0.5), 0.07, 1).end();
  g.at(translate(0, -0.14, -20)).box(8.6, 0.1, 40, glow('#1E8F86'), 0.02, 1).end();
  both((s) => {
    g.flat([[s * 4.2, 0], [s * 24, 0], [s * 24, -40], [s * 4.2, -40]], -0.2, matte('#1F6B52', 0));
    for (let i = 0; i < 10; i++) g.at(translate(s * 4.45, 0.06, -2 - i * 4), rotate('y', Math.PI / 4)).box(0.34, 0.28, 0.34, glow(i & 1 ? '#7CF5E0' : '#FFD36B'), 0.05, 1).end();
    g.tube((t) => [s * (5 + Math.sin(t * 19) * 0.35), 0.1 + Math.abs(Math.sin(t * 31)) * 0.35, -t * 40], () => 0.15, matte('#4E7A3C', 0.3), 60, 7);
    for (let i = 0; i < 40; i++) g.at(translate(s * (5 + rnd() * 7), -0.2, -rnd() * 40), rotate('z', (rnd() - 0.5) * 0.7)).cone(0.09, 0.4 + rnd() * 0.6, matte(rnd() > 0.5 ? '#2FA377' : '#56C98A', 0.2), 4).end();
  });
  for (let i = 0; i < 4; i++) { const s = (i + v) & 1 ? 1 : -1; g.at(translate(s * (9.5 + rnd() * 3), -0.3, -5 - i * 10), rotate('y', rnd() * 6)); glowTree(g, ['#2FD0B8', '#FF7FC4', '#7A7BFF', '#3FB0FF'][(i + v * 2) % 4], i + v * 5); g.end(); }
  for (let i = 0; i < 9; i++) { const s = i & 1 ? 1 : -1; g.at(translate(s * (5.9 + rnd() * 1.9), -0.2, -2 - i * 4.4), rotate('y', rnd() * 6)); if (i % 3 === 2) crystals(g, 0.7 + rnd() * 0.5, i & 1 ? '#8F7BFF' : '#3FE0E8'); else mushroom(g, 0.7 + rnd() * 0.9, ['#FF6FB5', '#46D8FF', '#B07BFF'][i % 3]); g.end(); }
  return g;
}
export const CHUNKS = [marketChunk, templeChunk, forestChunk];

/** ซุ้มประตูที่รอยต่อระหว่างฉาก */
export function gate() {
  const g = new Geo();
  both((s) => { g.at(translate(s * 5.4, 0, 0)); g.at(translate(0, 0.4, 0)).box(2, 0.8, 2, marble('#EFE6D4'), 0.08, 1).end(); g.at(translate(0, 0.8, 0)).lathe([[0.75, 0], [0.62, 0.3], [0.56, 6], [0.8, 6.5]], lacquer('#A3142A'), 18).end(); for (const y of [1.2, 3.8, 6.6]) g.at(translate(0, y, 0)).torus(0.62, 0.1, gold(), 18).end(); g.at(translate(0, 7.3, 0)); around(10, (a) => { g.at(rotate('y', a)); petal(g, gold(), 0.4, 1, -0.4, 0.8, 0.32, -0.1); g.end(); }); g.lathe([[0.6, 0.2], [0.5, 0.6], [0.3, 1.1], [0.1, 1.8], [0, 3]], gold('#FFD777'), 14).end().end(); });
  g.at(translate(0, 7.2, 0)).box(11, 0.7, 1.3, lacquer('#7A1022'), 0.1, 2).end();
  for (let i = -10; i <= 10; i++) { g.at(translate(i * 0.5, 7.5, 0.4)); kranok(g, 0.55, 0.08, gold()); g.end(); }
  for (let k = 0; k < 3; k++) { g.at(translate(0, 7.9 + k * 0.8, 0)); gable(g, 8.4 - k * 2, 2 - k * 0.1, 1.8 - k * 0.3, matte('#1E7A5E', 0.6)); g.at(translate(0, 0.08, 0)); gable(g, 7.4 - k * 2, 1.8 - k * 0.1, 1.86 - k * 0.3, matte('#E0702A', 0.6)); g.end(); for (const s of [1, -1]) { g.at(translate(s * (4.2 - k), 0, 0), scale(s, 1, 1)); kranok(g, 0.9, 0.12, gold('#FFD777')); g.end(); } g.end(); }
  for (let i = -4; i <= 4; i++) { g.at(translate(i * 1.05, 6.4, 0.2)); lantern(g, i & 1 ? '#FFD36B' : '#FF7A3D', 0.2); g.end(); }
  return g;
}

// ── สิ่งกีดขวาง ──────────────────────────────────────────────────────
function tuktuk(body: string, trim: string) {
  const g = new Geo().at(translate(0, 0, -1.7)), p = lacquer(body), t = lacquer(trim), dark = lacquer('#23264D'); // หันหน้าไปทาง +z เข้าหาผู้เล่น
  g.at(translate(0, 0.62, -0.35)).box(1.75, 0.5, 2.5, p, 0.14, 3).end();
  g.at(translate(0, 0.72, 1.15)).box(1.1, 0.75, 0.75, p, 0.22, 3).end();
  g.at(translate(0, 0.72, 1.54)).box(0.8, 0.34, 0.05, gold('#D7DCE6'), 0.02, 1).end();
  g.at(translate(0, 1.42, 1.0), rotate('x', -0.24)).box(1.3, 0.75, 0.06, { color: '#BFE6FF', gloss: 1 }, 0.03, 1).end();
  g.at(translate(0, 2.1, -0.25)).box(1.9, 0.16, 2.9, t, 0.08, 2).end().at(translate(0, 2.2, -0.25)).box(1.6, 0.1, 2.5, p, 0.05, 2).end();
  g.at(translate(0, 2.36, 0.95)).box(1.0, 0.24, 0.12, glow('#FFD36B'), 0.04, 1).end();
  both((s) => { for (const z of [1.02, -1.5]) g.at(translate(s * 0.82, 0.85, z)).cylinder(0.04, 1.2, gold('#D7DCE6'), 0.01, 8).end(); g.at(translate(s * 0.42, 0.86, 1.53), scale(1, 1, 0.5)).sphere(0.15, glow('#FFF6C8'), 12).end().at(translate(s * 0.42, 0.86, 1.5), rotate('x', Math.PI / 2)).torus(0.16, 0.03, gold('#D7DCE6'), 14).end(); g.at(translate(s * 0.88, 0.7, -0.4)).box(0.05, 0.16, 2.1, t, 0.02, 1).end(); g.at(translate(s * 0.86, 0.32, -1.0), rotate('z', Math.PI / 2), translate(0, -0.1, 0)).cylinder(0.32, 0.2, dark, 0.06, 16).at(translate(0, -0.01, 0)).cylinder(0.16, 0.22, gold('#D7DCE6'), 0.02, 12).end().end(); });
  g.at(translate(0, 0.32, 1.2), rotate('z', Math.PI / 2), translate(0, -0.1, 0)).cylinder(0.32, 0.2, dark, 0.06, 16).end();
  g.at(translate(0, 1.05, -0.95)).box(1.4, 0.75, 0.3, dark, 0.1, 2).end();
  return g.end();
}
const crate = (g: Geo, x: number, fruit: number) => { g.at(translate(x, 0.34, -0.4)).box(0.66, 0.66, 0.72, wood('#B07A48'), 0.03, 1); for (const y of [-0.17, 0.05, 0.25]) g.at(translate(0, y, 0.37)).box(0.7, 0.15, 0.04, wood('#D9A66B'), 0.01, 1).end(); for (let i = 0; i < 8; i++) g.at(translate(-0.2 + (i % 3) * 0.2, 0.4 + (i > 5 ? 0.08 : 0), -0.2 + Math.floor(i / 3) * 0.2)).sphere(0.13, matte(FRUIT[fruit % 5], 0.6), 9).end(); g.end(); };
const post = (g: Geo, p: Paint, r = 0.08) => both((s) => g.at(translate(s * 1.05, 0, -0.3)).cylinder(r, 2.9, p, 0.02, 9).end());
const OB: Record<ObstacleKind, ((g: Geo) => void)[]> = {
  low: [
    (g) => { crate(g, -0.7, 0); crate(g, 0, 1); crate(g, 0.7, 2); },
    (g) => { for (const x of [-0.7, 0, 0.7]) { g.at(translate(x, 0, -0.4)).lathe([[0, 0], [0.2, 0], [0.31, 0.28], [0.34, 0.5], [0.26, 0.72], [0.22, 0.76], [0.28, 0.84], [0.24, 0.86], [0.2, 0.78]], lacquer('#7A4526'), 18); g.tube((t) => { const a = t * TAU; return [Math.cos(a) * 0.335, 0.46 + Math.sin(a * 3) * 0.06, Math.sin(a) * 0.335]; }, () => 0.022, gold('#F6C453'), 40, 6); around(9, (a) => g.at(translate(0, 0.84, 0), rotate('y', a), translate(0.12, 0.07, 0)).sphere(0.075, matte('#FF9E1F', 0.3), 7).end()); g.end(); } },
    (g) => { g.at(translate(-1.05, 0.38, -0.4), rotate('z', -Math.PI / 2)).lathe([[0, 0], [0.36, 0], [0.38, 0.06], [0.34, 1], [0.38, 2.04], [0.36, 2.1], [0, 2.1]], wood('#7A5A48'), 16).end(); for (const x of [-0.7, -0.1, 0.5]) { g.at(translate(x, 0.66, -0.35)); mushroom(g, 0.24, x > 0 ? '#46D8FF' : '#FF6FB5'); g.end(); } g.at(translate(0.1, 0.66, -0.4), scale(3.6, 0.5, 1.1)).sphere(0.24, matte('#56C98A'), 10).end(); },
  ],
  high: [
    (g) => { post(g, wood('#C9A25B')); g.at(translate(0, 1.72, -0.3)).box(2.1, 0.8, 0.07, matte('#D9202E', 0.3), 0.03, 1).end(); for (const y of [1.36, 2.08]) g.at(translate(0, y, -0.26)).box(2.12, 0.08, 0.09, gold(), 0.02, 1).end(); for (let i = -2; i <= 2; i++) g.at(translate(i * 0.4, 1.72, -0.25), rotate('x', Math.PI / 2)).star(0.15, 0, glow('#FFE36B')).end(); g.at(translate(0, 2.75, -0.3)).box(2.6, 0.12, 0.12, wood('#C9A25B'), 0.03, 1).end(); for (const x of [-0.75, 0, 0.75]) { g.at(translate(x, 2.45, -0.3)); lantern(g, '#FFD36B', 0.2); g.end(); } },
    (g) => { post(g, lacquer('#B31B2E'), 0.1); both((s) => g.at(translate(s * 1.05, 2.9, -0.3)).cone(0.16, 0.5, gold(), 10).end()); g.at(translate(0, 2.55, -0.3)).box(2.4, 0.3, 0.26, lacquer('#7A1022'), 0.06, 2).end().at(translate(0, 1.85, -0.3)).box(2.2, 0.28, 0.2, gold(), 0.06, 2).end(); for (let i = -3; i <= 3; i++) { g.at(translate(i * 0.3, 1.72, -0.3), rotate('x', Math.PI)); kranok(g, 0.42, 0.07, gold('#FFD777')); g.end(); g.at(translate(i * 0.3, 2.18, -0.3)).box(0.2, 0.34, 0.04, matte(['#E5354A', '#FFC928', '#17B26A', '#FFFFFF', '#2F7BFF', '#FF8A1F', '#E0459B'][i + 3]), 0.01, 1).end(); } },
    (g) => { const bark = wood('#5B4A66'); g.tube((t) => { const a = t * Math.PI; return [Math.cos(a) * 1.15, Math.sin(a) ** 0.6 * 2.45, -0.3 + Math.sin(t * 9) * 0.1]; }, () => 0.17, bark, 30, 9); g.tube((t) => [(t - 0.5) * 2.1, 1.62 + Math.sin(t * 11) * 0.09, -0.3], () => 0.16, bark, 20, 9); for (let i = 0; i < 9; i++) g.at(translate((i - 4) * 0.24, 1.36, -0.24)).sphere(0.08, glow(i & 1 ? '#7CF5E0' : '#FFB3E6'), 8).end(); for (let i = 0; i < 6; i++) g.at(translate((i - 2.5) * 0.36, 1.85 + (i & 1) * 0.2, -0.25), scale(1, 0.7, 0.8)).sphere(0.24, jade('#2FD0B8'), 9).end(); },
  ],
  block: [
    (g) => { for (const z of [-1.2, -3.8]) { const c = z > -2 ? '#17877A' : '#D9553D'; g.at(translate(0, 0, z)); g.at(translate(0, 0.95, 0)).box(1.9, 0.95, 2.0, lacquer(c), 0.08, 2).end().at(translate(0, 1.46, 0)).box(2.1, 0.1, 2.2, wood('#D9A66B'), 0.03, 1).end(); both((s) => { g.at(translate(s * 0.98, 0.42, 0.5), rotate('z', Math.PI / 2), translate(0, -0.05, 0)).torus(0.36, 0.05, matte('#23264D', 0.4), 18); for (let k = 0; k < 4; k++) g.at(rotate('y', (k * Math.PI) / 4)).box(0.68, 0.03, 0.03, gold('#D7DCE6'), 0.01, 1).end(); g.end(); }); g.at(translate(0, 1.5, 0)).cylinder(0.05, 1.25, wood('#8A5A34'), 0.01, 8).end(); for (let k = 0; k < 8; k++) g.at(translate(0, 2.35, 0), rotate('y', (k / 8) * TAU)).surface(3, 4, matte(k & 1 ? '#FFFFFF' : c, 0.3), (u, v) => { const a = (u - 0.5) * (TAU / 8), r = v * 1.3; return [Math.cos(a) * r, 0.55 - v * v * 0.42, Math.sin(a) * r]; }, (_u, _v, p) => [p[0], -4, p[2]]).end(); for (let i = 0; i < 12; i++) g.at(translate(-0.66 + (i % 4) * 0.44, 1.62, -0.6 + Math.floor(i / 4) * 0.6)).sphere(0.17, matte(FRUIT[(i + (z > -2 ? 0 : 2)) % 5], 0.6), 9).end(); g.at(translate(0, 1.0, 1.02)).box(1.4, 0.5, 0.05, matte('#FFF3D0', 0.3), 0.02, 1).end(); g.end(); } },
    (g) => { const st = marble('#CFC4B0', 0.3); g.at(translate(0, 0.2, -2.5)).box(2.1, 0.4, 4.9, marble('#A8553A'), 0.08, 2).end(); g.at(translate(0, 0.4, -2.7)); for (const [x, z] of [[-0.55, 1], [0.55, 1], [-0.55, -1.1], [0.55, -1.1]]) g.at(translate(x, 0, z)).lathe([[0.34, 0], [0.36, 0.1], [0.29, 0.3], [0.33, 1]], st, 12).end(); g.at(translate(0, 1.4, 0), scale(0.95, 0.88, 1.6)).sphere(1, st, 20).end(); g.at(translate(0, 1.7, 1.65)).sphere(0.66, st, 18).end(); g.tube((t) => [0, 1.6 - t * 1.25 + Math.max(0, t - 0.75) * 1.6, 2.2 + Math.sin(t * 2.6) * 0.32], (t) => 0.27 - t * 0.15, st, 18, 10); both((s) => { g.at(translate(s * 0.62, 1.75, 1.45), rotate('y', s * 0.5), scale(0.2, 1, 0.8)).sphere(0.6, st, 14).end(); g.tube((t) => [s * (0.3 + t * 0.08), 1.35 - t * 0.35 + t * t * 0.3, 2.15 + t * 0.5], (t) => 0.075 * (1 - t * 0.8), paint('#FFFBE8', 1), 10, 8); g.at(translate(s * 0.4, 1.85, 2.14)).sphere(0.06, lacquer('#23264D'), 8).end(); }); g.at(translate(0, 2.2, -0.1), scale(1, 0.24, 1.2)).sphere(0.9, lacquer('#B31B2E'), 18).end().at(translate(0, 2.32, 1.75)).cone(0.26, 0.5, gold(), 12).end(); around(14, (a) => g.at(translate(0, 2.12, -0.1), rotate('y', a), translate(0.86, 0, 0)).sphere(0.07, gold(), 7).end()); g.end(); },
    (g) => { g.at(translate(0, 0.7, -2.5), scale(1, 0.9, 1.9)); rock(g, 1.15, '#3E5563', 5); g.end(); for (const [x, z, s, c] of [[-0.35, -1.1, 1.15, '#8F7BFF'], [0.4, -2.4, 1.2, '#3FE0E8'], [-0.2, -3.9, 1.1, '#FF7FC4']] as const) { g.at(translate(x, 0.1, z)); crystals(g, s, c); g.end(); } g.at(translate(0, 1.4, -2.5), scale(1, 0.4, 2.2)).sphere(0.8, matte('#3FA37A'), 12).end(); },
  ],
  mover: [], // เติมด้านล่าง
};
export function obstacleGeo(kind: ObstacleKind, zone: number) {
  if (kind === 'mover' && zone < 2) return zone ? tuktuk('#C2182E', '#FFC247') : tuktuk('#2F5BFF', '#FFC928');
  const g = new Geo();
  if (kind === 'mover') { // ลูกแก้วยักษ์กลิ้ง หมุนรอบจุดศูนย์กลางตอนวาด
    g.sphere(1.05, jade('#5A3FD6'), 24);
    for (let k = 0; k < 3; k++) g.at(rotate('y', k * 1.05), rotate('x', Math.PI / 2)).torus(1.05, 0.09, gold(), 34).end();
    around(8, (a) => g.at(rotate('x', a), translate(0, 0, 1.07)).sphere(0.13, glow('#7CF5E0'), 9).end());
    return g;
  }
  OB[kind][zone](g);
  return g;
}

export function coinGeo() {
  const g = new Geo().at(rotate('x', Math.PI / 2), translate(0, -0.05, 0)).cylinder(0.31, 0.1, gold(), 0.03, 24).at(translate(0, 0.05, 0)).torus(0.29, 0.05, gold('#FFD777'), 24).end().end();
  for (const s of [1, -1]) { g.at(translate(0, -0.15, s * 0.05), scale(1, 1, 1)); kranok(g, 0.32, 0.03, gold('#FFE9A8')); g.end(); }
  return g;
}
export const powerGeos = {
  magnet: () => { const g = new Geo(); g.tube((t) => { const a = Math.PI * (1 - t); return t < 0.0001 ? [-0.24, -0.2, 0] : [Math.cos(a) * 0.24, Math.sin(a) * 0.28, 0]; }, () => 0.1, lacquer('#E5354A'), 24, 10); both((s) => g.at(translate(s * 0.24, -0.26, 0)).cylinder(0.1, 0.24, lacquer('#E5354A'), 0.01, 12).at(translate(0, -0.1, 0)).cylinder(0.102, 0.12, paint('#FFFFFF', 1), 0.02, 12).end().end()); return g; },
  shield: () => { const g = new Geo(), s: [number, number][] = [[0, 0], [-0.34, 0.3], [0, 0.42], [0.34, 0.3], [0.32, -0.05], [0.18, -0.3], [0, -0.45], [-0.18, -0.3], [-0.32, -0.05], [-0.34, 0.3]]; g.prism(s, 0.12, lacquer('#2F7BFF')).at(scale(1.14, 1.14, 1)).prism(s, 0.07, gold()).end(); both((k) => { g.at(translate(0, -0.22, k * 0.08)); kranok(g, 0.44, 0.04, gold('#FFE9A8')); g.end(); }); return g; },
  double: () => { const g = new Geo(); for (const x of [-0.12, 0.14]) g.at(translate(x, x, x * 0.4), scale(0.9)).at(rotate('x', Math.PI / 2), translate(0, -0.05, 0)).cylinder(0.31, 0.1, gold(), 0.03, 24).torus(0.29, 0.05, gold('#FFD777'), 24).end().end(); g.at(translate(0.14, 0.14, 0.12), rotate('x', Math.PI / 2)).star(0.2, 0, glow('#FFF6C8')).end(); return g; },
};
