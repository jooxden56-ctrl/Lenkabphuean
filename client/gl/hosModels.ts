import type { HosTheme } from '../../shared/hos.ts';
import { Geo, rotate, scale, translate, type Paint, type Vec3 } from './geo.ts';
import { TAU, around, glow, gold, jade, kranok, lacquer, marble, paint, petal, rock, seeded, wood, type Profile } from './sculpt.ts';

// ── หมาก: รัศมีไม่เกิน 0.42 ช่อง ─────────────────────────────────────
/** ชุดท้องพระโรง: ฐานบัวปิดทอง ฮอสสวมชฎา */
function royalPiece(color: string, deep: string, gem: string, king: boolean) {
  const g = new Geo(), body = lacquer(color);
  g.lathe([[0, 0], [0.39, 0], [0.42, 0.018], [0.42, 0.04], [0.395, 0.055], [0.38, 0.062], [0.38, 0.075]], gold(), 36);
  g.lathe([[0.38, 0.075], [0.395, 0.09], [0.395, 0.115], [0.365, 0.135], [0.32, 0.145]], lacquer(deep), 36);
  around(30, (a) => g.at(rotate('y', a), translate(0.393, 0.066, 0)).sphere(0.015, gold('#FFD777'), 6).end());
  around(14, (a) => g.at(rotate('y', a)) && (petal(g, gold(), 0.2, 0.375, 0.125, 0.135, 0.082, 0.02), g.end()));
  around(14, (a) => g.at(rotate('y', a + Math.PI / 14)) && (petal(g, body, 0.17, 0.335, 0.13, 0.165, 0.078, 0.03), g.end()));
  if (!king) {
    around(10, (a) => g.at(rotate('y', a)) && (petal(g, body, 0.08, 0.235, 0.17, 0.155, 0.068, 0.05), g.end()));
    g.lathe([[0.15, 0.17], [0.15, 0.235], [0.135, 0.25], [0.12, 0.252], [0.115, 0.262], [0.09, 0.268], [0.085, 0.262]], gold('#FFD777'), 24);
    g.at(translate(0, 0.258, 0), scale(1, 0.62, 1)).sphere(0.088, jade(gem), 16).end();
    return g;
  }
  // ชฎา: เกี้ยวซ้อนชั้นไล่ขึ้นไปจนถึงยอดแหลม
  const tiers: Profile = [[0.24, 0.15], [0.25, 0.2], [0.25, 0.26], [0.27, 0.275], [0.27, 0.3], [0.245, 0.312]];
  for (let k = 0; k < 6; k++) { const r = 0.225 * (1 - k / 7.2) ** 1.25, y = 0.32 + k * 0.066; tiers.push([r, y], [r * 1.12, y + 0.013], [r * 1.12, y + 0.03], [r * 0.9, y + 0.045], [r * 0.82, y + 0.064]); }
  tiers.push([0.036, 0.73], [0.046, 0.745], [0.03, 0.765], [0.022, 0.85], [0.03, 0.862], [0.014, 0.88], [0.009, 1.0], [0, 1.03]);
  g.lathe(tiers, gold(), 28);
  g.lathe([[0.252, 0.205], [0.258, 0.23], [0.252, 0.255]], body, 28);
  around(8, (a, i) => {
    g.at(rotate('y', a), translate(0.262, 0.23, 0)).sphere(0.027, jade(i & 1 ? gem : color), 8).end();
    g.at(rotate('y', a), translate(0.262, 0.285, 0), rotate('z', -0.24), rotate('y', Math.PI / 2)); kranok(g, 0.155, 0.02, gold('#FFD777')); g.end();
    g.at(rotate('y', a + Math.PI / 8), translate(0.185, 0.41, 0), rotate('z', -0.16), rotate('y', Math.PI / 2)); kranok(g, 0.115, 0.016, gold('#FFD777')); g.end();
  });
  for (const s of [1, -1]) { g.at(translate(0, 0.27, s * 0.255), rotate('x', s * 0.3), scale(1, 1, s)); g.at(rotate('y', -Math.PI / 2)); kranok(g, 0.3, 0.025, gold()); g.end().end(); }
  return g.at(translate(0, 1.035, 0)).sphere(0.026, glow(gem), 8).end();
}

/** ชุดสภากาแฟ: ฝาน้ำอัดลมจีบ 21 จีบ ฮอสคือฝาซ้อนหงายใส่ลูกแก้ว */
function capShell(g: Geo, enamel: string, y: number, flip = false) {
  g.at(translate(0, y, 0), rotate('x', flip ? Math.PI : 0), translate(0, flip ? -0.17 : 0, 0));
  const path: Profile = [[0, 0.168], [0.16, 0.168], [0.285, 0.166], [0.325, 0.156], [0.35, 0.13], [0.365, 0.09], [0.385, 0.045], [0.41, 0.006]];
  const wall = (inset: number, p: Paint) => g.surface(126, 14, p, (u, v) => {
    const k = v * (path.length - 1), i = Math.min(path.length - 2, Math.floor(k)), t = k - i, a = -u * TAU;
    const r = path[i][0] + (path[i + 1][0] - path[i][0]) * t, h = path[i][1] + (path[i + 1][1] - path[i][1]) * t;
    const wave = 1 + 0.052 * Math.max(0, (v - 0.52) / 0.48) ** 0.8 * Math.cos(a * 21);
    return [Math.max(0, r * wave - inset) * Math.cos(a), h - inset, Math.max(0, r * wave - inset) * Math.sin(a)];
  }, (u, v, p) => (inset ? [p[0] * 1.6, p[1] + 0.3, p[2] * 1.6] : [0, -0.4, 0]));
  wall(0, { color: enamel, gloss: 1 });
  if (flip) wall(0.014, { color: '#C9CED8', gloss: 0.9, finish: 'metal' });
  if (flip) g.at(translate(0, 0.118, 0)).cylinder(0.3, 0.02, { color: '#D8B98A', gloss: 0.1 }, 0.004, 28).end();
  return g.end();
}
function capPrint(g: Geo, ink: string, star: boolean, y: number) {
  g.at(translate(0, y, 0)).torus(0.255, 0.011, lacquer(ink), 40).end();
  if (star) return g.at(translate(0, y + 0.006, 0), rotate('x', -Math.PI / 2)).prism(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * TAU + Math.PI / 2, r = i & 1 ? 0.075 : 0.185; return [Math.cos(a) * r, Math.sin(a) * r]; }).reduce<Profile>((p, q) => [...p, q as [number, number]], [[0, 0]]).concat([[Math.cos(Math.PI / 2) * 0.185, 0.185]]), 0.022, lacquer(ink)).end();
  // เมล็ดกาแฟ
  for (const s of [1, -1]) g.at(translate(0, y + 0.002, 0), rotate('y', 0.6), translate(s * 0.052, 0, 0), scale(0.38, 0.2, 1)).sphere(0.17, lacquer(ink), 14).end();
  around(8, (a) => g.at(rotate('y', a), translate(0.215, y, 0)).sphere(0.013, lacquer(ink), 6).end());
  return g;
}
function capPiece(color: string, ink: string, star: boolean, marbleColor: string, king: boolean) {
  const g = new Geo();
  capShell(g, color, 0);
  if (!king) return capPrint(g, ink, star, 0.168);
  capShell(g, color, 0.172, true);
  g.at(translate(0, 0.225, 0)).torus(0.3, 0.02, gold(), 32).end();
  around(12, (a) => g.at(rotate('y', a), translate(0.352, 0.33, 0)).sphere(0.02, gold('#FFD777'), 7).end());
  // ลูกแก้วลายเกลียว
  g.at(translate(0, 0.44, 0), rotate('x', 0.5), rotate('z', 0.4));
  g.sphere(0.215, jade(marbleColor), 26);
  for (let k = 0; k < 3; k++) g.tube((t) => { const a = t * 3.6 + (k / 3) * TAU, y = (t - 0.5) * 0.4, r = Math.sqrt(Math.max(0, 0.0462 - y * y)); return [Math.cos(a) * r, y, Math.sin(a) * r]; }, (t) => 0.018 * Math.sin(Math.PI * t) + 0.002, lacquer(k ? ink : '#FFFFFF'), 22, 6);
  return g.end();
}

/** ชุดหิมพานต์: บัวผลึกบนฐานศิลา ฮอสคือพญานาคขดชูคอ */
function crystalPiece(color: string, light: string, stone: string, round: boolean, king: boolean) {
  const g = new Geo(), rockPaint = marble(stone, 0.5);
  g.lathe([[0, 0], [0.39, 0], [0.41, 0.02], [0.41, 0.06], [0.37, 0.08], [0.345, 0.085], [0.345, 0.11], [0.37, 0.125], [0.36, 0.145], [0.3, 0.15], [0, 0.15]], rockPaint, 32);
  g.at(translate(0, 0.097, 0)).torus(0.35, 0.014, glow(light), 36).end();
  around(16, (a) => g.at(rotate('y', a), translate(0.408, 0.04, 0), scale(0.4, 1, 1)).sphere(0.028, gold(), 7).end());
  if (!king) {
    const shard = (r: number, y: number, h: number, w: number, lean: number) => g.at(translate(r, y, 0), rotate('z', -lean)).lathe(round ? [[0, 0], [w * 0.7, h * 0.15], [w, h * 0.45], [w * 0.86, h * 0.72], [w * 0.45, h * 0.93], [0, h]] : [[w * 0.35, 0], [w, h * 0.42], [w, h * 0.42], [0, h]], jade(color), round ? 10 : 5).end();
    around(12, (a) => { g.at(rotate('y', a)); shard(0.215, 0.13, 0.225, 0.074, 0.95); g.end(); });
    around(9, (a) => { g.at(rotate('y', a + 0.2)); shard(0.15, 0.15, 0.225, 0.07, 0.55); g.end(); });
    around(6, (a) => { g.at(rotate('y', a)); shard(0.085, 0.17, 0.2, 0.05, 0.22); g.end(); });
    return g.at(translate(0, 0.31, 0)).sphere(0.07, glow(light), 12).end();
  }
  // ลำตัวขดสองรอบแล้วชูคอเป็นรูปตัว S
  const path = (t: number): Vec3 => {
    if (t < 0.62) { const k = t / 0.62, a = k * TAU * 1.85 + 0.6, r = 0.29 - k * 0.13; return [Math.cos(a) * r, 0.2 + k * 0.2, Math.sin(a) * r]; }
    const k = (t - 0.62) / 0.38, a = TAU * 1.85 + 0.6, sx = Math.cos(a) * 0.16, sz = Math.sin(a) * 0.16, w = k * k * (3 - 2 * k);
    return [sx * (1 - w) + w * 0.12 - Math.sin(k * Math.PI) * 0.12, 0.4 + k * 0.47, sz * (1 - w)];
  };
  const thick = (t: number) => (t < 0.1 ? 0.014 + t * 0.62 : t < 0.62 ? 0.076 : 0.076 - (t - 0.62) * 0.04) * (1 + 0.045 * Math.sin(t * 230));
  g.tube(path, thick, jade(color), 150, 12);
  g.tube((t) => { const [x, y, z] = path(0.62 + t * 0.37); return [x + 0.036, y - 0.006, z]; }, (t) => 0.05 - t * 0.012, { color: light, gloss: 0.8 }, 26, 8);
  // หงอนตามแนวหลัง
  for (let k = 0; k < 11; k++) { const [x, y, z] = path(0.66 + k * 0.029); g.at(translate(x - 0.055, y + 0.01, z), rotate('z', 1.15 - k * 0.05)); kranok(g, 0.085 + k * 0.004, 0.014, gold()); g.end(); }
  g.at(translate(0.12, 0.88, 0), rotate('z', -0.18));
  g.at(scale(1.25, 0.85, 0.86)).sphere(0.092, jade(color), 16).end();
  g.at(translate(0.115, -0.012, 0), rotate('z', 0.1), scale(1.3, 0.55, 0.72)).sphere(0.072, jade(color), 14).end();
  g.at(translate(0.1, -0.052, 0), rotate('z', -0.28), scale(1.3, 0.28, 0.62)).sphere(0.066, { color: light, gloss: 0.8 }, 12).end();
  for (const s of [1, -1]) {
    g.at(translate(0.062, 0.032, s * 0.062)).sphere(0.02, glow('#FFE36B'), 8).end();
    g.at(translate(0.072, 0.034, s * 0.077)).sphere(0.008, paint('#160A20', 1), 6).end();
    g.at(translate(0.196, 0.012, s * 0.02)).sphere(0.009, paint('#160A20'), 6).end();
    g.at(translate(-0.06, 0, s * 0.06), rotate('y', s * -0.5), rotate('z', 1.0)); kranok(g, 0.14, 0.016, gold()); g.end();
    g.at(translate(0.17, -0.02, s * 0.045), rotate('y', s * -0.35), rotate('z', -2.3)); kranok(g, 0.06, 0.008, gold()); g.end();
  }
  for (const [x, size, tilt] of [[0.05, 0.13, 0.35], [0, 0.2, 0.18], [-0.05, 0.15, 0.55]] as const) { g.at(translate(x, 0.062, 0), rotate('z', tilt)); kranok(g, size, 0.018, gold()); g.end(); }
  g.end();
  for (const t of [0.68, 0.8, 0.93]) { const [x, y, z] = path(t); g.at(translate(x, y, z), rotate('z', t < 0.75 ? 0.7 : 0.1)).torus(thick(t) + 0.006, 0.013, gold('#FFD777'), 20).end(); }
  return g.at(translate(0, 0.33, 0)).sphere(0.075, glow(light), 14).end();
}

/** ชุดพิเศษจากร้าน: ขนมไทยในกระทงใบตอง ฮอสมีเทียนทอง */
function sweetPiece(side: number, king: boolean) {
  const g = new Geo(), leaf = { color: '#3E9A4A', gloss: 0.5 }, main = side ? { color: '#FF9CC4', gloss: 0.7 } : { color: '#FFC02E', gloss: 0.7 }, light = side ? '#FFE3EF' : '#FFE79A';
  g.lathe([[0, 0], [0.33, 0], [0.4, 0.07], [0.42, 0.13], [0.39, 0.13], [0.34, 0.05], [0, 0.05]], leaf, 28);
  around(4, (a) => { g.at(rotate('y', a), translate(0.38, 0.1, 0), scale(0.3, 1.2, 1)).sphere(0.1, { color: '#57B955', gloss: 0.5 }, 9).end(); g.at(rotate('y', a), translate(0.415, 0.12, 0)).sphere(0.018, gold(), 7).end(); });
  if (side) for (let k = 0; k < 3; k++) around(5 + (2 - k) * 2, (a) => { g.at(rotate('y', a + k * 0.4)); petal(g, k & 1 ? { color: light, gloss: 0.6 } : main, 0.03, 0.31 - k * 0.09, 0.05 + k * 0.02, 0.16 + k * 0.055, 0.12 - k * 0.018, -0.02, 0.5); g.end(); });
  else { g.at(translate(0, 0.05, 0)).lathe([[0, 0], [0.27, 0], [0.31, 0.07], [0.27, 0.16], [0.16, 0.2], [0, 0.21]], main, 24).end(); around(8, (a) => g.at(rotate('y', a), translate(0.2, 0.14, 0), rotate('z', -0.55), scale(1, 0.55, 0.6)).sphere(0.12, main, 10).end()); }
  g.at(translate(0, 0.275, 0), scale(1, 0.6, 1)).sphere(0.075, gold('#FFE9A8'), 12).end();
  if (!king) return g;
  g.at(translate(0, 0.27, 0)); g.lathe([[0, 0], [0.24, 0], [0.27, 0.05], [0.24, 0.12], [0, 0.14]], { color: light, gloss: 0.6 }, 22);
  around(8, (a) => g.at(rotate('y', a), translate(0.23, 0.08, 0)).sphere(0.05, main, 9).end());
  g.at(translate(0, 0.13, 0)).lathe([[0.06, 0], [0.05, 0.04], [0.045, 0.3], [0, 0.31]], gold(), 12).end(); g.at(translate(0, 0.44, 0)).lathe([[0, 0], [0.045, 0.05], [0.035, 0.11], [0, 0.2]], glow('#FFD36B'), 10).end();
  around(6, (a) => { g.at(rotate('y', a), translate(0.14, 0.12, 0), rotate('z', -0.25), rotate('y', Math.PI / 2)); kranok(g, 0.2, 0.02, gold('#FFD777')); g.end(); });
  return g.end();
}
/** ดวงดาว: ดาวเสาร์กับโลก ฮอสมีมงกุฎและดวงจันทร์บริวาร */
function planetPiece(side: number, king: boolean) {
  const g = new Geo();
  g.lathe([[0, 0], [0.38, 0], [0.41, 0.03], [0.41, 0.07], [0.33, 0.1], [0.2, 0.11], [0, 0.11]], { color: '#20234F', gloss: 1 }, 32);
  g.at(translate(0, 0.075, 0)).torus(0.36, 0.013, glow(side ? '#5AC8FF' : '#FFB04A'), 36).end();
  around(10, (a, i) => g.at(rotate('y', a), translate(0.29, 0.105, 0)).sphere(0.012 + (i % 3) * 0.005, glow('#FFFFFF'), 5).end());
  const y = king ? 0.36 : 0.28, r = king ? 0.245 : 0.2;
  g.at(translate(0, y, 0), rotate('z', 0.35));
  if (side) { g.sphere(r, { color: '#2F74E8', gloss: 0.9 }, 26); const rnd = seeded(8); for (let i = 0; i < 22; i++) { const a = rnd() * 6.28, b = 0.4 + rnd() * 2.3; g.at(rotate('y', a), rotate('z', b), translate(0, r * 0.94, 0), scale(1, 0.32, 0.7 + rnd() * 0.6)).sphere(r * (0.16 + rnd() * 0.2), { color: i % 4 ? '#4FC26A' : '#F4FAFF', gloss: 0.4 }, 9).end(); } g.at(rotate('x', 0.4)).torus(r * 1.45, 0.012, glow('#9CE4FF'), 40).end(); }
  else { g.sphere(r, { color: '#F0924B', gloss: 0.5, finish: 'marble' }, 26); for (const [k, c] of [[-0.45, '#FFD9A0'], [0.1, '#D96B2E'], [0.5, '#FFE3B8']] as const) g.at(translate(0, r * k, 0), scale(1, 0.35, 1)).torus(r * Math.sqrt(1 - k * k) * 0.97, 0.022, { color: c, gloss: 0.4 }, 30).end(); for (const [R, c] of [[1.45, '#FFE0A8'], [1.68, '#D9A06A']] as const) g.at(scale(1, 0.18, 1)).torus(r * R, 0.03, { color: c, gloss: 0.7 }, 44).end(); }
  g.end();
  if (!king) return g;
  g.at(translate(0, y + r - 0.02, 0)); g.lathe([[0.13, 0], [0.15, 0.03], [0.14, 0.07]], gold(), 20); around(6, (a) => { g.at(rotate('y', a), translate(0.142, 0.05, 0)).cone(0.035, 0.17, gold(), 7).end(); g.at(rotate('y', a), translate(0.142, 0.23, 0)).sphere(0.024, glow(side ? '#9CE4FF' : '#FFD36B'), 7).end(); }); g.end();
  for (const [a, h] of [[0.6, 0.5], [3.4, 0.28]]) g.at(rotate('y', a), translate(0.37, h, 0)).sphere(0.05, { color: '#E6EAF5', gloss: 0.4, finish: 'marble' }, 12).end();
  return g;
}
const SKINS: Record<string, (side: number, king: boolean) => Geo> = { 'hos-sweet': sweetPiece, 'hos-planet': planetPiece };
/** หมากของฝ่ายนี้ ใส่ชุดจากร้านถ้ามี */
export function pieceGeo(set: PieceSet, side: 0 | 1, king: boolean, skin?: string) { return skin && SKINS[skin] ? SKINS[skin](side, king) : (king ? set.king : set.man)[side]; }

export interface PieceSet { man: [Geo, Geo]; king: [Geo, Geo]; spark: [string, string] }
const pair = <T extends unknown[]>(make: (...args: [...T, boolean]) => Geo, a: T, b: T, spark: [string, string]): PieceSet =>
  ({ man: [make(...a, false), make(...b, false)], king: [make(...a, true), make(...b, true)], spark });
export const PIECES: Record<HosTheme, () => PieceSet> = {
  royal: () => pair(royalPiece, ['#C2182E', '#6E0F1E', '#3DF0A0'], ['#FFF6E6', '#1F6B5C', '#FF4A5E'], ['#FF6A5E', '#FFE9B0']),
  cafe: () => pair(capPiece, ['#D9202E', '#FFFFFF', true, '#FF6A3D'] as [string, string, boolean, string], ['#F4F0E2', '#0F6B48', false, '#2FD6A8'], ['#FF8A5E', '#BFFFE6']),
  himmapan: () => pair(crystalPiece, ['#FF5A1F', '#FFC24D', '#4A2A35', false] as [string, string, string, boolean], ['#18B8D8', '#B8FFF2', '#2C3B5E', true], ['#FF9A3D', '#7CF5FF']),
};

// ── กระดาน: ผิวบนของช่องอยู่ที่ y = 0 ────────────────────────────────
const RIM = 4.62;
function tiles(g: Geo, dark: (r: number, c: number) => Paint, light: (r: number, c: number) => Paint, bevel: number) {
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) g.at(translate(c - 3.5, -0.08, r - 3.5)).box(0.975, 0.16, 0.975, (r + c) % 2 ? dark(r, c) : light(r, c), bevel, 2).end();
}
/** วางของซ้ำตามขอบทั้งสี่ด้าน หันออกด้านนอก */
const sides = (g: Geo, f: () => void) => around(4, (a) => { g.at(rotate('y', a)); f(); g.end(); });
const shades = (seed: number, list: string[]) => { const rnd = seeded(seed); return Array.from({ length: 64 }, () => list[Math.floor(rnd() * list.length)]); };

export const BOARDS: Record<HosTheme, (g: Geo) => void> = {
  royal(g) {
    tiles(g, () => ({ color: '#7A1022', gloss: 0.45 }), () => marble('#F3E6CE'), 0.03);
    // ประจำยามทองฝังกลางช่องแดง
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2) {
      g.at(translate(c - 3.5, 0.002, r - 3.5));
      around(4, (a) => { g.at(rotate('y', a)).flat([[0.05, 0], [0.14, 0.045], [0.27, 0], [0.14, -0.045]], 0.002, gold()); g.at(rotate('y', Math.PI / 4)).flat([[0.05, 0], [0.1, 0.028], [0.17, 0], [0.1, -0.028]], 0.002, gold('#FFD777')).end(); g.flat([[0.4, 0.4], [0.4, 0.27], [0.36, 0.36], [0.27, 0.4]], 0.002, gold()).end(); });
      g.end();
    }
    g.at(translate(0, -0.3, 0)).box(8.3, 0.4, 8.3, gold('#D99A2E'), 0.05, 2).end();
    sides(g, () => {
      g.at(translate(RIM - 0.3, 0.02, 0)).box(0.34, 0.2, 8.95, gold(), 0.07, 3).end();
      g.at(translate(RIM + 0.02, -0.06, 0)).box(0.4, 0.2, 9.7, lacquer('#5E0B19'), 0.06, 2).end();
      g.at(translate(RIM + 0.3, 0.0, 0)).box(0.2, 0.26, 10, gold(), 0.07, 3).end();
      for (let k = -8; k <= 8; k++) { g.at(translate(RIM + 0.05, 0.046, k * 0.53), rotate('z', -Math.PI / 2), rotate('y', Math.PI / 2), translate(-0.05, -0.14, 0)); kranok(g, 0.27, 0.025, gold('#FFD777')); g.end(); }
      // กระจังตั้งรอบขอบนอก
      for (let k = -14; k <= 14; k++) { g.at(translate(RIM + 0.44, -0.32, k * 0.34), rotate('z', -0.42)); petal(g, gold(k & 1 ? '#FFC247' : '#FFD777'), 0, 0.09, 0, 0.4, 0.15, 0, 1); g.end(); }
      g.at(translate(RIM + 0.12, -0.5, 0)).box(0.9, 0.34, 10.3, lacquer('#7A1022'), 0.08, 2).end();
      for (let k = -9; k <= 9; k++) g.at(translate(RIM + 0.57, -0.5, k * 0.53), scale(0.45, 1, 1)).sphere(0.09, k & 1 ? jade('#2FE09A') : gold(), 9).end();
      g.at(translate(RIM + 0.3, -0.78, 0)).box(1.1, 0.2, 10.9, gold(), 0.08, 2).end();
      for (let k = -15; k <= 15; k++) { g.at(translate(RIM + 0.42, -0.86, k * 0.355), rotate('x', Math.PI), rotate('z', -0.2)); petal(g, lacquer(k & 1 ? '#C2182E' : '#8F1527'), 0.05, 0.36, 0, 0.42, 0.17, 0.04); g.end(); }
      g.at(translate(RIM + 0.5, -1.38, 0)).box(1.4, 0.24, 11.7, gold(), 0.09, 2).end();
      g.at(translate(RIM + 0.7, -1.66, 0)).box(1.6, 0.32, 12.4, lacquer('#5E0B19'), 0.08, 2).end();
    });
    around(4, (a) => {
      g.at(rotate('y', a + Math.PI / 4), translate((RIM + 0.12) * Math.SQRT2, 0.05, 0));
      g.lathe([[0.34, -0.1], [0.36, 0.04], [0.3, 0.08], [0.2, 0.1]], gold(), 20);
      around(8, (b) => { g.at(rotate('y', b)); petal(g, lacquer('#C2182E'), 0.05, 0.24, 0.07, 0.16, 0.1, 0.05); g.end(); });
      g.at(translate(0, 0.17, 0)).sphere(0.1, jade('#2FE09A'), 12).end().end();
      // ขาสิงห์
      g.at(rotate('y', a + Math.PI / 4), translate(8.6, 0, 0)).lathe([[0.55, -4.2], [0.62, -4.05], [0.4, -3.8], [0.3, -3.3], [0.42, -2.6], [0.62, -2.2], [0.68, -1.85], [0, -1.8]], gold(), 18).end();
    });
    g.at(translate(0, -1.5, 0)).box(9.4, 1.4, 9.4, lacquer('#5E0B19'), 0.1, 1).end();
  },
  cafe(g) {
    const walnut = shades(5, ['#4A2A1A', '#543020', '#5C3524', '#472718']), maple = shades(9, ['#D9AE74', '#E3BA82', '#CFA066', '#E8C48F']);
    // ไม้แต่ละช่องตัดมาคนละแผ่น ลายจึงไม่ต่อกัน
    tiles(g, (r, c) => wood(walnut[r * 8 + c], 0.75), (r, c) => wood(maple[r * 8 + c], 0.75), 0.02);
    g.at(translate(0, -0.24, 0)).box(8.6, 0.26, 8.6, wood('#6B3E22'), 0.04, 1).end();
    around(4, (a) => { g.at(rotate('y', a), translate(RIM - 0.25, -0.05, 0)).box(0.75, 0.42, 9.45, wood('#7A4526', 0.7), 0.1, 3).end(); g.at(rotate('y', a), translate(RIM - 0.52, 0.03, 0)).box(0.07, 0.3, 8.25, gold('#C9954A'), 0.03, 1).end(); });
    around(4, (a) => {
      g.at(rotate('y', a), translate(RIM - 0.25, 0, RIM - 0.25));
      g.at(translate(0.04, 0, 0.04)).box(0.86, 0.46, 0.86, gold('#C9954A'), 0.1, 3).end();
      for (const [x, z] of [[-0.25, 0.28], [0.28, -0.25], [0.28, 0.28]]) g.at(translate(x + 0.02, 0.225, z + 0.02), scale(1, 0.45, 1)).sphere(0.06, gold('#FFDF9A'), 9).end();
      g.end();
    });
    // โต๊ะหินอ่อนขอบไม้ ขากลึง
    g.at(translate(0, -0.72, 0)).cylinder(8.7, 0.34, marble('#D8D0C4', 0.5), 0.08, 72).end();
    g.at(translate(0, -0.95, 0)).cylinder(8.95, 0.34, wood('#5A3018', 0.6), 0.12, 72).end();
    g.at(translate(0, -7, 0)).lathe([[2.6, 0], [2.7, 0.3], [1.3, 0.8], [0.8, 1.5], [1.0, 2.2], [0.7, 2.9], [0.9, 4.2], [1.6, 5.4], [3, 6]], wood('#5A3018', 0.5), 28).end();
  },
  himmapan(g) {
    const slate = shades(4, ['#24495A', '#2A5263', '#1F414F', '#2D4A5E']), pale = shades(8, ['#CFE8DC', '#BFDED2', '#DAEFE4', '#C6E3E0']);
    tiles(g, (r, c) => marble(slate[r * 8 + c], 0.7), (r, c) => marble(pale[r * 8 + c], 0.9), 0.05);
    g.at(translate(0, -0.13, 0)).box(8.12, 0.14, 8.12, glow('#3FE6C8'), 0.02, 1).end();
    around(4, (a) => { g.at(rotate('y', a), translate(RIM - 0.25, -0.12, 0)).box(0.74, 0.46, 9.3, marble('#5E7F86', 0.4), 0.14, 3).end(); for (let k = -5; k <= 5; k++) g.at(rotate('y', a), translate(RIM - 0.25, 0.115, k * 0.78), rotate('y', Math.PI / 4)).box(0.2, 0.03, 0.2, glow(k & 1 ? '#7CF5E0' : '#FFD36B'), 0.01, 1).end(); });
    // เถาวัลย์ทองพันรอบขอบ
    around(4, (a, i) => {
      g.at(rotate('y', a));
      g.tube((t) => [RIM - 0.22 + Math.cos(t * 26 + i) * 0.42, -0.08 + Math.sin(t * 26 + i) * 0.31, (t - 0.5) * 9.7], (t) => 0.05 + 0.02 * Math.sin(t * 17), { color: '#6B8F3C', gloss: 0.4 }, 150, 7);
      const rnd = seeded(i * 7 + 3);
      for (let k = 0; k < 17; k++) { const t = (k + 0.5) / 17; g.at(translate(RIM - 0.22 + Math.cos(t * 26 + i) * 0.5, -0.06 + Math.sin(t * 26 + i) * 0.36, (t - 0.5) * 9.7), rotate('y', rnd() * 6), rotate('z', rnd() - 0.2)); petal(g, { color: k % 3 ? '#4FB35A' : '#8FD65C', gloss: 0.4 }, 0, 0.05, 0, 0.26, 0.09, 0.05); g.end(); }
      for (const z of [-3.1, 0.4, 3.4]) { g.at(translate(RIM + 0.15, 0.08, z + i * 0.17), rotate('z', -0.5)); around(6, (b) => { g.at(rotate('y', b)); petal(g, jade('#FF8FD0'), 0.02, 0.16, 0, 0.15, 0.075, -0.05, 0.6); g.end(); }); g.at(translate(0, 0.07, 0)).sphere(0.045, glow('#FFE88A'), 8).end().end(); }
      g.end();
    });
    // เกาะศิลาลอย หญ้า เห็ดเรืองแสง และผลึก
    g.at(translate(0, -0.55, 0)).lathe([[0, -5.2], [0.9, -4.3], [1.9, -3.3], [3.4, -2.2], [5.4, -1.1], [6.9, -0.4], [7.2, -0.08], [6.9, 0.12], [0, 0.18]], marble('#42535E', 0.2), 15).end();
    g.at(translate(0, -0.46, 0)).lathe([[6.2, -0.1], [7.0, 0], [6.6, 0.16], [0, 0.2]], { color: '#3E8F4A', gloss: 0.1 }, 40).end();
    const rnd = seeded(17);
    for (let i = 0; i < 420; i++) { const a = rnd() * TAU, d = 6.05 + rnd() * 0.85; if (Math.max(Math.abs(Math.cos(a) * d), Math.abs(Math.sin(a) * d)) < 5.2) continue; g.at(translate(Math.cos(a) * d, -0.34, Math.sin(a) * d), rotate('y', rnd() * 6), rotate('z', (rnd() - 0.5) * 0.7)).cone(0.05, 0.2 + rnd() * 0.32, { color: rnd() > 0.5 ? '#5CC25A' : '#8FE070', gloss: 0.2 }, 4).end(); }
    for (let i = 0; i < 22; i++) {
      const a = i * 0.286 + 0.2, d = 6.25 + (i % 3) * 0.2, s = 0.5 + rnd() * 0.7;
      if (Math.max(Math.abs(Math.cos(a) * d), Math.abs(Math.sin(a) * d)) < 5.3 || (Math.abs(Math.sin(a) * d) > 4.7 && Math.abs(Math.cos(a) * d) < 5)) continue;
      g.at(translate(Math.cos(a) * d, -0.36, Math.sin(a) * d), rotate('y', a), scale(s));
      if (i % 3 === 2) for (const [t, h] of [[0, 1.5], [0.35, 1], [-0.4, 0.8]]) g.at(translate(t * 0.6, 0, t * 0.3), rotate('z', -t)).lathe([[0.1, 0], [0.17, h * 0.6], [0.17, h * 0.6], [0, h]], jade(i & 1 ? '#8F7BFF' : '#3FE0E8'), 6).end();
      else { g.lathe([[0.1, 0], [0.07, 0.4], [0.09, 0.62]], paint('#EAF6E8'), 9); g.at(translate(0, 0.56, 0)).lathe([[0.04, 0.02], [0.4, 0], [0.42, 0.07], [0.3, 0.26], [0, 0.36]], jade(i & 1 ? '#FF6FB5' : '#46D8FF'), 16).end(); around(6, (b) => g.at(rotate('y', b), translate(0.26, 0.85, 0)).sphere(0.04, glow('#F4FFE0'), 7).end()); }
      g.end();
    }
  },
};

// ── ของใหญ่รอบโต๊ะ จางได้เมื่อบังกล้อง ───────────────────────────────
export interface Prop { x: number; z: number; build: (g: Geo) => void }
const ring = (n: number, d: number, from: number, build: (g: Geo, i: number) => void): Prop[] => Array.from({ length: n }, (_, i) => { const a = from + (i / n) * TAU; return { x: Math.cos(a) * d, z: Math.sin(a) * d, build: (g) => build(g, i) }; });

function column(g: Geo) {
  g.at(translate(0, -4.2, 0));
  for (const [w, h, y, p] of [[2.6, 0.5, 0.25, gold('#D99A2E')], [2.2, 0.5, 0.7, lacquer('#5E0B19')], [2.0, 0.25, 1.05, gold()]] as const) g.at(translate(0, y, 0)).box(w, h, w, p, 0.08, 2).end();
  g.lathe([[0.78, 1.1], [0.72, 1.5], [0.68, 13.5]], lacquer('#A3142A'), 24);
  for (const y of [1.6, 3.2, 11.6]) { g.lathe([[0.74, y], [0.8, y + 0.07], [0.8, y + 0.25], [0.74, y + 0.32]], gold(), 24); around(12, (a) => { g.at(rotate('y', a), translate(0.72, y + 0.32, 0), rotate('y', Math.PI / 2)); kranok(g, 0.5, 0.05, gold('#FFD777')); g.end(); }); }
  for (const [y, r] of [[13.2, 0.9], [13.75, 1.2]]) around(12, (a) => { g.at(rotate('y', a)); petal(g, gold(), 0.5, r + 0.25, y, 0.75, 0.3, -0.12); g.end(); });
  g.at(translate(0, 14.9, 0)).box(3, 0.7, 3, gold('#D99A2E'), 0.1, 1).end().end();
}
function umbrella(g: Geo) { // ฉัตรเจ็ดชั้น
  g.at(translate(0, -4.2, 0)).lathe([[0.9, 0], [0.95, 0.3], [0.5, 0.6], [0.35, 1.1], [0.09, 1.3], [0.09, 11.6], [0, 12.6]], gold(), 16).end();
  for (let k = 0; k < 7; k++) {
    const r = 1.75 - k * 0.22, y = 0.6 + k * 0.98;
    g.at(translate(0, y, 0)).lathe([[r, 0], [r * 1.02, 0.1], [r * 0.7, 0.34], [0.12, 0.5]], k & 1 ? gold('#FFD777') : lacquer('#F4E3C0'), 28).end();
    g.at(translate(0, y - 0.34, 0)).lathe([[r * 0.98, 0], [r, 0.34]], lacquer('#C2182E'), 28).end();
    around(18 - k, (a) => g.at(rotate('y', a), translate(r, y - 0.4, 0)).sphere(0.07, gold(), 6).end());
  }
}
export const PROPS: Record<HosTheme, Prop[]> = {
  royal: [...ring(6, 15.5, 0.52, column), { x: -7.6, z: -9.2, build: umbrella }, { x: 7.6, z: -9.2, build: umbrella }, { x: -7.6, z: 9.2, build: umbrella }, { x: 7.6, z: 9.2, build: umbrella }],
  cafe: [
    // แก้วโอเลี้ยง น้ำแข็ง และหลอด (ตัวแก้วใสวาดแยก)
    ...[[6.35, -2.1], [-6.35, 2.1]].map(([x, z]): Prop => ({ x, z, build(g) {
      g.at(translate(0, -0.38, 0)); g.lathe([[0.52, 0.12], [0.66, 1.72], [0, 1.72]], { color: '#3A1609', gloss: 0.5 }, 24);
      const rnd = seeded(3); for (let i = 0; i < 7; i++) g.at(translate((rnd() - 0.5) * 0.7, 1.62 + rnd() * 0.24, (rnd() - 0.5) * 0.7), rotate('y', rnd() * 3), rotate('x', rnd())).box(0.32, 0.32, 0.32, { color: '#E8F6FF', gloss: 1 }, 0.06, 2).end();
      g.at(translate(0.16, 0.4, 0.05), rotate('z', -0.2)).cylinder(0.055, 2.5, lacquer('#FF4F6D'), 0.01, 9).end(); for (let k = 0; k < 7; k++) g.at(translate(0.16, 0.4, 0.05), rotate('z', -0.2), translate(0, 1.5 + k * 0.14, 0)).cylinder(0.058, 0.05, lacquer('#FFFFFF'), 0.01, 9).end(); g.end();
    } })),
    // ปาท่องโก๋บนจานเคลือบ
    { x: -6.5, z: -2.3, build(g) {
      g.at(translate(0, -0.36, 0)); g.lathe([[0, 0.02], [0.8, 0.02], [1.25, 0.22], [1.3, 0.25], [1.22, 0.27], [0.8, 0.09], [0, 0.08]], lacquer('#F8F6EE'), 36); g.at(translate(0, 0.25, 0)).torus(1.27, 0.03, lacquer('#2456B8'), 40).end();
      for (const [x, y, z, a] of [[-0.2, 0.24, 0.1, 0.4], [0.3, 0.26, -0.15, 1.7], [0.05, 0.52, 0, 2.7]]) { g.at(translate(x, y, z), rotate('y', a)); for (const s of [1, -1]) g.tube((t) => [(t - 0.5) * 1.35, 0.05 * Math.sin(t * 9), s * (0.13 + 0.16 * Math.abs(t - 0.5) * 2)], (t) => 0.15 * Math.sin(Math.PI * (0.07 + t * 0.86)) ** 0.4 * (1 + 0.06 * Math.sin(t * 31 + s)), { color: '#D98A2E', gloss: 0.45 }, 26, 10); g.end(); } g.end();
    } },
    // กาแฟร้อนนมข้น
    { x: 6.55, z: 2.2, build(g) {
      g.at(translate(0, -0.36, 0)); g.lathe([[0, 0.02], [0.6, 0.02], [0.95, 0.14], [0.97, 0.18], [0.58, 0.1], [0, 0.1]], lacquer('#F8F6EE'), 32); g.lathe([[0.3, 0.1], [0.34, 0.16], [0.52, 0.5], [0.58, 0.86], [0.55, 0.87], [0.5, 0.74]], lacquer('#F8F6EE'), 30);
      g.lathe([[0.515, 0.752], [0, 0.754]], { color: '#8A4A22', gloss: 0.4 }, 28); g.tube((t) => [0.56 + Math.sin(t * Math.PI) * 0.3, 0.72 - t * 0.42, 0], () => 0.055, lacquer('#F8F6EE'), 18, 8);
      for (const y of [0.62, 0.7]) g.at(translate(0, y, 0)).torus(0.548 + (y - 0.62) * 0.2, 0.013, lacquer('#C2182E'), 32).end();
      g.at(translate(-0.55, 0.2, 0.5), rotate('y', 0.7), scale(1.4, 0.25, 0.8)).sphere(0.17, gold('#D7DCE6'), 10).end().at(translate(-0.55, 0.2, 0.5), rotate('y', 0.7), translate(0.6, 0.03, 0)).box(0.9, 0.035, 0.07, gold('#D7DCE6'), 0.012, 1).end(); g.end();
    } },
    // กาน้ำชาเคลือบเขียว
    { x: 0.4, z: -7.1, build(g) {
      const en = lacquer('#1E7A5E'); g.at(translate(0, -0.36, 0), scale(1.1)); g.lathe([[0, 0], [0.72, 0], [0.98, 0.3], [1.04, 0.7], [0.86, 1.14], [0.52, 1.36], [0.5, 1.4]], en, 32); g.lathe([[0.54, 1.38], [0.56, 1.44], [0.3, 1.58], [0.1, 1.63], [0.07, 1.68], [0.14, 1.76], [0, 1.85]], lacquer('#F8F6EE'), 24);
      g.tube((t) => [0.85 + t * 0.95, 0.5 + t * 0.95 + Math.sin(t * Math.PI) * -0.16, 0], (t) => 0.2 - t * 0.11, en, 22, 12); g.tube((t) => [Math.cos(t * Math.PI) * 0.72, 1.18 + Math.sin(t * Math.PI) * 1.05, 0], () => 0.055, wood('#5A3018'), 28, 8);
      around(5, (a) => g.at(rotate('y', a), translate(1.0, 0.62, 0), scale(0.12, 1, 1)).sphere(0.17, lacquer('#F6D36B'), 10).end()); g.end();
    } },
    // หนังสือพิมพ์พับ
    { x: 3.2, z: 7.0, build(g) { g.at(translate(0, -0.3, 0), rotate('y', 0.12)); for (let k = 0; k < 3; k++) g.at(translate(k * 0.03, k * 0.05, 0), rotate('y', k * 0.02)).box(3.2, 0.045, 1.6, { color: '#EDE7D6', gloss: 0.05 }, 0.01, 1).end(); g.at(translate(-0.3, 0.13, -0.5)).box(2.2, 0.012, 0.26, paint('#24222B', 0.05), 0.003, 1).end(); for (let c = 0; c < 4; c++) for (let l = 0; l < 7; l++) g.at(translate(-1.1 + c * 0.74, 0.13, -0.18 + l * 0.125)).box(0.6 - (l === 6 ? 0.25 : 0), 0.01, 0.04, paint('#77717A', 0.05), 0.002, 1).end(); g.end(); } },
    // เก้าอี้กลม และเสาไม้ชายคา
    ...ring(4, 12.2, 0.78, (g) => { g.at(translate(0, -2.9, 0)).cylinder(1.6, 0.35, lacquer('#C2342B'), 0.12, 28).end(); around(4, (a) => g.at(rotate('y', a), translate(1.05, -7, 0), rotate('z', 0.07)).cylinder(0.14, 4.2, wood('#6B3E22'), 0.03, 9).end()); g.at(translate(0, -5.2, 0)).torus(1.12, 0.06, gold('#B9C3D6'), 28).end(); }),
    ...ring(4, 21, Math.PI / 4, (g) => { g.at(translate(0, 4, 0)).box(0.9, 22, 0.9, wood('#5A3018', 0.3), 0.12, 1).end(); g.at(translate(0, 9, 0), rotate('y', 0.8)).box(4, 0.4, 0.4, wood('#6B3E22'), 0.08, 1).end(); g.at(translate(0, 6.4, 0)); g.at(rotate('y', -0.8), translate(1.9, 0, 0)).lathe([[0.5, 0], [0.2, 0.42], [0.09, 0.6], [0.09, 1.5]], lacquer('#1E7A5E'), 18).at(translate(0, -0.06, 0)).sphere(0.26, glow('#FFE2A0'), 12).end().end().end(); }),
  ],
  himmapan: [
    ...ring(6, 14.5, 0.3, (g, i) => { const s = 0.9 + (i % 3) * 0.35; g.at(translate(0, -2.4 + (i % 2) * 2.2, 0), scale(s)); g.lathe([[0, -3], [0.7, -2], [1.6, -0.8], [2.1, -0.1], [1.9, 0.12], [0, 0.2]], marble('#42535E', 0.2), 11); g.at(translate(0, 0.1, 0)).lathe([[1.7, 0], [1.8, 0.08], [0, 0.2]], { color: '#3E8F4A', gloss: 0.1 }, 20).end();
      const bend = (t: number): Vec3 => [Math.sin(t * 2.6) * 0.5, t * 4.2, Math.cos(t * 3) * 0.3 - 0.3]; g.tube(bend, (t) => 0.42 - t * 0.26, wood('#6A5568'), 30, 10); around(5, (a) => g.tube((t) => [Math.cos(a) * t * 1.1, 0.35 - t * 0.3, Math.sin(a) * t * 1.1], (t) => 0.2 * (1 - t * 0.8), wood('#6A5568'), 10, 7));
      const leaf = jade(['#2FD0B8', '#FF7FC4', '#7A7BFF'][i % 3]); for (const [x, y, z, r] of [[0.3, 4.6, 0, 1.25], [-0.8, 4.0, 0.4, 0.85], [1.25, 3.9, -0.3, 0.8], [0.1, 4.0, 1.0, 0.75], [0, 4.1, -1.0, 0.7]]) g.at(translate(x, y, z), scale(1, 0.66, 1)).sphere(r, leaf, 14).end();
      const rnd = seeded(i + 40); for (let k = 0; k < 16; k++) { const a = rnd() * 6.28, d = rnd() * 1.5, y = 3.5 - rnd() * 1.1; g.at(translate(Math.cos(a) * d + 0.2, y, Math.sin(a) * d)).cylinder(0.012, 4 - y, glow('#BFFFEF'), 0.002, 4).end().at(translate(Math.cos(a) * d + 0.2, y, Math.sin(a) * d)).sphere(0.055, glow('#FFF3A8'), 6).end(); } g.end(); }),
  ],
};
/** แก้วใส วาดเป็นชิ้นโปร่งแสง */
export const glassCup = () => new Geo().lathe([[0.5, 0], [0.56, 0.03], [0.6, 0.1], [0.78, 2.15], [0.75, 2.17], [0.7, 2.1], [0.55, 0.14], [0, 0.14]], { color: '#DFF3FF', gloss: 1 }, 28);

/** ตัวประกอบที่ขยับ */
export const MOVERS: Record<HosTheme, { build: () => Geo; count: number }[]> = {
  royal: [{ count: 16, build: () => { const g = new Geo(); petal(g, { color: '#FFC928', gloss: 0.4 }, 0, 0.1, -0.12, 0.26, 0.1, 0.06, 0.4); return g; } }],
  cafe: [],
  himmapan: [
    { count: 12, build: () => { const g = new Geo(); for (const s of [1, -1]) { g.at(scale(1, 1, s)).flat([[0, 0.02], [0.3, 0.05], [0.42, 0.34], [0.2, 0.42], [0, 0.12]], 0, glow('#7CE8FF')); g.flat([[0, 0.02], [-0.06, 0.14], [-0.2, 0.32], [-0.3, 0.2], [-0.16, 0.02]], 0, glow('#FF9BE0')).end(); } return g; } },
    { count: 14, build: () => { const g = new Geo(); g.at(translate(0, 0.02, 0)); around(9, (a) => { g.at(rotate('y', a)); petal(g, jade('#FF8FD0'), 0.05, 0.42, 0, 0.3, 0.15, 0); g.end(); }); around(6, (a) => { g.at(rotate('y', a)); petal(g, jade('#FFD6EE'), 0.03, 0.22, 0.03, 0.4, 0.13, 0.05); g.end(); }); return g.at(translate(0, 0.14, 0)).sphere(0.09, glow('#FFE88A'), 9).end().end(); } },
    { count: 7, build: () => { const g = new Geo(); rock(g, 0.9, '#42535E', 6); g.at(translate(0, 0.62, 0), scale(1, 0.3, 1)).sphere(0.95, { color: '#3E8F4A', gloss: 0.1 }, 12).end(); return g.at(translate(0.1, 0.8, 0)).lathe([[0.1, 0], [0.2, 0.6], [0.2, 0.6], [0, 1.1]], jade('#3FE0E8'), 6).end(); } },
  ],
};
