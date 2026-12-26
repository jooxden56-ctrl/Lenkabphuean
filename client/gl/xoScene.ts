import { cellPosition, layersOf, nextToVanish, type XoMode, type XoTheme, type XoView } from '../../shared/xo.ts';
import { Geo, chain, cross, normalize, perspective, rgb, rotate, scale, sub, translate, type Mat4, type Paint, type Vec3 } from './geo.ts';
import { Renderer, type Item, type Look, type Mesh } from './renderer.ts';

const CELL = 1.5;
const GAP = 2.25;
const DROP_MS = 620;
const METEOR_MS = 720;
const FADE_MS = 420;
const FLOOR = -5;
const CUBE_PITCH = 0.31;
const FLAT_PITCH = 0.88;

interface Theme { look: Look; line: string; plate: string; spark: string[]; dust: string; drift: number }
const base = { fog: [500, 900] as [number, number] };
const THEMES: Record<XoTheme, Theme> = {
  space: { line: '#B77BFF', plate: '#6A5BFF', spark: ['#FF9A3D', '#FFE2A8', '#C08BFF'], dust: '#8FB8FF', drift: 0.05, look: { ...base, scenic: 1, top: '#000000', horizon: '#1A0B3A', skyLight: '#A79BFF', groundLight: '#A34A6A', sun: [-0.5, 0.9, 0.55] } },
  sea: { line: '#5CF5E0', plate: '#2BB8C9', spark: ['#7CFFF0', '#FFFFFF', '#FFB38A'], dust: '#A8FFF4', drift: 0.55, look: { ...base, scenic: 2, top: '#000000', horizon: '#04456B', skyLight: '#8BEFF5', groundLight: '#2A7C86', sun: [-0.2, 1, 0.3] } },
  lava: { line: '#FF9A2E', plate: '#7A2A1E', spark: ['#FF7A1A', '#FFD25C', '#FF3D1F'], dust: '#FF8A2A', drift: 0.8, look: { ...base, scenic: 3, top: '#000000', horizon: '#40100A', skyLight: '#E0A890', groundLight: '#FF6A2A', sun: [-0.5, 0.9, 0.5] } },
  loy: { line: '#FFD36B', plate: '#5B4AA8', spark: ['#FFC94D', '#FF8FB1', '#FFFFFF'], dust: '#FFC766', drift: 0.3, look: { ...base, scenic: 4, top: '#000000', horizon: '#1B1445', skyLight: '#A9A0F0', groundLight: '#C98A5A', sun: [0.35, 0.8, -0.35] } },
};

const paint = (color: string, gloss = 0.6): Paint => ({ color, gloss });
const glow = (color: string): Paint => ({ color, glow: true });
const around = (n: number, f: (a: number, i: number) => void) => { for (let i = 0; i < n; i++) f((i / n) * Math.PI * 2, i); };
/** ท่อนยาวตามแกน x ผ่านจุดกลาง */
const bar = (g: Geo, profile: [number, number][], p: Paint, seg = 12) => g.at(rotate('z', -Math.PI / 2)).lathe(profile, p, seg).end();
const crossed = (g: Geo, one: (g: Geo) => void) => { for (const s of [1, -1]) { g.at(rotate('y', (s * Math.PI) / 4)); one(g); g.end(); } return g; };

// ── หมาก ─────────────────────────────────────────────────────────────
const PIECES: Record<XoTheme, [() => Geo, () => Geo]> = {
  space: [
    () => crossed(new Geo(), (g) => {
      bar(g, [[0, -0.68], [0.15, -0.36], [0.15, -0.36], [0.19, 0], [0.19, 0], [0.15, 0.36], [0.15, 0.36], [0, 0.68]], paint('#FF4FA3', 1), 6);
      bar(g, [[0, -0.56], [0.05, -0.3], [0.05, 0.3], [0, 0.56]], glow('#FFD0EC'), 6);
    }).sphere(0.24, glow('#FF8FD0'), 14),
    () => new Geo().torus(0.47, 0.115, glow('#FF9A3D'), 34).torus(0.33, 0.045, glow('#FFF0C4'), 30).sphere(0.25, paint('#050308', 1), 20)
      .at(rotate('x', 0.42)).torus(0.6, 0.022, glow('#7FD6FF'), 36).end(),
  ],
  sea: [
    () => {
      const g = new Geo();
      around(4, (a) => {
        g.at(rotate('y', a + Math.PI / 4), scale(1, 0.62, 1));
        bar(g, [[0.23, 0], [0.23, 0.12], [0.19, 0.34], [0.12, 0.55], [0.06, 0.65], [0, 0.68]], paint('#FF6B3D', 0.7), 14);
        for (let k = 0; k < 4; k++) g.at(translate(0.14 + k * 0.13, 0.2 - k * 0.035, 0)).sphere(0.045 - k * 0.005, paint('#FFE3C4', 0.6), 8).end();
        g.end();
      });
      return g.at(scale(1, 0.7, 1)).sphere(0.27, paint('#FF7D4D', 0.7), 16).end().at(translate(0, 0.19, 0)).sphere(0.06, paint('#FFF1DC'), 8).end();
    },
    () => {
      const g = new Geo().torus(0.46, 0.13, paint('#18C6C0', 1), 34);
      around(16, (a) => g.at(rotate('y', a), translate(0.46, 0.1, 0)).sphere(0.05, paint('#C9FFF6', 1), 8).end());
      return g.sphere(0.22, paint('#FFF6FB', 1), 20);
    },
  ],
  lava: [
    () => crossed(new Geo(), (g) => {
      g.at(translate(0.14, 0, 0)).box(0.86, 0.07, 0.17, paint('#DDE6F5', 1), 0.03, 1).end();
      g.at(translate(0.14, 0.03, 0)).box(0.8, 0.05, 0.035, glow('#FF6A1F'), 0.01, 1).end();
      g.at(translate(0.62, 0, 0), rotate('y', Math.PI / 4)).box(0.12, 0.068, 0.12, paint('#DDE6F5', 1), 0.02, 1).end();
      g.at(translate(-0.32, 0, 0)).box(0.09, 0.13, 0.42, paint('#FFB81C', 1), 0.04, 2).end();
      bar(g.at(translate(-0.49, 0, 0)), [[0, -0.13], [0.055, -0.12], [0.055, 0.14], [0, 0.15]], paint('#6B1F1A'), 10); g.end();
      g.at(translate(-0.65, 0, 0)).sphere(0.085, paint('#FF2F3F', 1), 12).end();
    }),
    () => {
      const g = new Geo().torus(0.46, 0.1, paint('#FFB81C', 1), 34).torus(0.46, 0.05, glow('#FF5A1A'), 30);
      around(8, (a, i) => { g.at(rotate('y', a), translate(0.52, 0.02, 0), rotate('z', -Math.PI / 2)).cone(0.075, 0.2, paint('#FFB81C', 1), 8).end(); g.at(rotate('y', a + Math.PI / 8), translate(0.46, 0.11, 0)).sphere(0.055, paint(i & 1 ? '#FF2F3F' : '#3DE0FF', 1), 8).end(); });
      return g.sphere(0.16, glow('#FF8A2A'), 14);
    },
  ],
  loy: [
    () => crossed(new Geo(), (g) => {
      bar(g, [[0, -0.6], [0.14, -0.6], [0.14, -0.6], [0.14, 0.42], [0.11, 0.46], [0, 0.46]], paint('#FFF3D9', 0.7), 14);
      for (const x of [-0.42, -0.16, 0.12]) g.at(translate(x, 0, 0), rotate('z', Math.PI / 2)).torus(0.145, 0.028, paint('#FF8A1F', 1), 16).end();
      g.at(translate(0.6, 0, 0), rotate('z', -Math.PI / 2)).lathe([[0, -0.12], [0.11, -0.02], [0.08, 0.11], [0, 0.27]], glow('#FFB52E'), 10).end();
    }).at(translate(0, 0.02, 0)).sphere(0.17, paint('#E83E6B', 0.5), 12).end(),
    () => {
      const g = new Geo();
      around(18, (a, i) => g.at(rotate('y', a), translate(0.46, 0, 0), scale(1, 0.95, 1)).sphere(0.105, paint(i % 3 === 0 ? '#FFFFFF' : i % 3 === 1 ? '#FF9A1F' : '#FFC928', 0.25), 9).end());
      around(9, (a) => g.at(rotate('y', a + 0.17), translate(0.46, 0.09, 0)).sphere(0.055, paint('#FFE27A', 0.3), 7).end());
      for (const [x, c, r] of [[0.6, '#E83E6B', 0.11], [0.7, '#FFFFFF', 0.06]] as const) g.at(translate(0, 0, x)).sphere(r, paint(c, 0.4), 9).end();
      return g;
    },
  ],
};

// ── ฉาก ──────────────────────────────────────────────────────────────
function seeded(seed: number) { return () => (seed = (seed * 48271) % 2147483647) / 2147483647; }

function rock(g: Geo, r: number, color: string, seed: number) {
  const rnd = seeded(seed + 3);
  for (let i = 0; i < 5; i++) g.at(translate((rnd() - 0.5) * r, (rnd() - 0.5) * r * 0.7, (rnd() - 0.5) * r), rotate('y', rnd() * 6), rotate('x', rnd() * 6)).box(r * (0.9 + rnd() * 0.5), r * (0.8 + rnd() * 0.4), r * (0.9 + rnd() * 0.4), paint(color, 0.15), r * 0.28, 1).end();
}
const STAGE: Record<XoTheme, (g: Geo, y: number) => void> = {
  // แท่นยานอวกาศลอยบนอุกกาบาต
  space(g, y) {
    g.at(translate(0, y - 0.45, 0)).cylinder(3.55, 0.4, paint('#2A2560', 1), 0.16, 8).end();
    around(8, (a) => { g.at(rotate('y', a + Math.PI / 8), translate(3.42, y - 0.24, 0)).box(0.32, 0.2, 1.5, paint('#4A3FA8', 1), 0.07, 2).end(); g.at(rotate('y', a + Math.PI / 8), translate(3.6, y - 0.24, 0)).box(0.06, 0.08, 1.1, glow('#7FD6FF'), 0.02, 1).end(); });
    g.at(translate(0, y - 2.7, 0)); rock(g, 2.1, '#3B3158', 5); g.end();
    g.at(translate(0, y - 4.5, 0)); rock(g, 1.1, '#2E2648', 9); g.end();
  },
  // แท่นหินโบราณ เสาหัก และปะการัง
  sea(g, y) {
    for (const [r, h, c] of [[3.7, 0.4, '#8FB3A8'], [4.3, 0.8, '#7A9E98'], [5.0, 1.2, '#678A88']] as const) g.at(translate(0, y - h - 0.02, 0)).cylinder(r, 0.42, paint(c, 0.15), 0.09, 28).end();
    g.at(translate(0, FLOOR, 0)).cylinder(4.4, y - 1.1 - FLOOR, paint('#5B7C7C', 0.1), 0.1, 24).end();
    const rnd = seeded(21), colors = ['#FF6F91', '#FFA24D', '#B46BFF', '#FFD25C', '#FF4F6D'];
    for (let i = 0; i < 34; i++) {
      const a = rnd() * 6.28, d = 6 + rnd() * 11, c = paint(colors[i % 5], 0.3);
      g.at(translate(Math.cos(a) * d, FLOOR, Math.sin(a) * d), scale(0.7 + rnd() * 0.9));
      if (i % 3 === 0) around(6, (b) => g.at(rotate('y', b + rnd()), rotate('z', 0.35 + rnd() * 0.4)).lathe([[0.14, 0], [0.1, 0.8], [0.13, 1.3], [0, 1.4]], c, 7).end());
      else if (i % 3 === 1) g.at(scale(1, 0.75, 1)).sphere(0.75, c, 12).end();
      else around(5, (b) => g.at(rotate('y', b), translate(0.25, 0, 0), rotate('z', -0.2)).lathe([[0.12, 0], [0.22, 0.7], [0.28, 1], [0.2, 0.95]], c, 9).end());
      g.end();
    }
  },
  // แท่นออบซิเดียนกลางทะเลลาวา มีเสาและโซ่ทอง
  lava(g, y) {
    g.at(translate(0, y - 0.5, 0)).box(6.6, 0.45, 6.6, paint('#2B1D26', 0.9), 0.14, 2).end();
    g.at(translate(0, y - 0.42, 0)).box(6.7, 0.1, 6.7, glow('#FF6A1A'), 0.04, 1).end();
    g.at(translate(0, y - 1.15, 0)).box(5.6, 0.9, 5.6, paint('#1D141B', 0.7), 0.2, 1).end();
g.at(translate(0, y - 1.5, 0)).lathe([[0, -4.4], [0.9, -3.4], [1.5, -1.7], [2.3, -0.8], [2.8, 0], [0, 0]], paint('#241720', 0.4), 7).end();
    for (const sx of [1, -1]) for (const sz of [1, -1]) g.at(translate(sx * 3.05, y - 0.3, sz * 3.05)).lathe([[0.3, 0], [0.24, 0.14], [0.15, 0.26], [0.34, 0.5], [0.36, 0.58], [0, 0.58]], paint('#FFB81C', 1), 12).end();
    const rnd = seeded(8);
    for (let i = 0; i < 16; i++) { const a = rnd() * 6.28, d = 11 + rnd() * 14, h = 2 + rnd() * 6; g.at(translate(Math.cos(a) * d, FLOOR - 0.3, Math.sin(a) * d), rotate('z', (rnd() - 0.5) * 0.4)).cone(0.8 + rnd() * 1.2, h, paint('#22161E', 0.5), 6).end(); }
  },
  // กระดานวางบนกระทงใหญ่กลางน้ำ
  loy(g, y) {
    g.at(translate(0, y - 0.5, 0)).cylinder(3.75, 0.45, paint('#3E8F45', 0.35), 0.12, 40).end();
    g.at(translate(0, y - 0.16, 0)).torus(3.62, 0.1, paint('#FFB81C', 0.8), 48).end();
    around(26, (a, i) => {
      const petal = (r: number, h: number, tilt: number, c: string) => g.at(rotate('y', a + (r < 3.9 ? 0.12 : 0)), translate(r, y - 0.75, 0), rotate('z', -tilt), scale(0.32, 1, 1)).lathe([[0.02, 0], [0.42, h * 0.32], [0.36, h * 0.6], [0, h]], paint(c, 0.4), 8).end();
      petal(4.0, 1.25, 0.95, i & 1 ? '#2F8A3F' : '#46A84F');
      petal(3.75, 1.0, 0.55, i & 1 ? '#7BC96A' : '#5DB85A');
    });
    around(13, (a, i) => g.at(rotate('y', a), translate(3.85, y - 0.05, 0)).sphere(0.17, paint(['#FF9A1F', '#E83E6B', '#FFFFFF'][i % 3], 0.3), 9).end());
    g.at(translate(0, y - 1.5, 0)).cylinder(3.1, 1.1, paint('#7A5230', 0.2), 0.2, 28).end();
    g.at(translate(0, FLOOR - 0.4, 0)).cylinder(2.7, y - 1.4 - FLOOR, paint('#5E3E24', 0.2), 0.2, 24).end();
    // เจดีย์ริมน้ำ
    for (const [x, z, s] of [[-34, -26, 1.2], [-41, -20, 0.8], [6, -44, 0.95]] as const) g.at(translate(x, FLOOR, z), scale(s)).lathe([[5, 0], [5, 0.7], [4.3, 0.8], [4.3, 1.5], [3.5, 1.6], [3.5, 2.3], [2.9, 2.5], [3, 3.3], [2.7, 4.6], [1.7, 5.7], [0.9, 6.2], [1.1, 6.5], [0.6, 7], [0.45, 8.6], [0.18, 11], [0, 12.6]], paint('#D9A441', 0.7), 24).end();
    const rnd = seeded(33);
    for (let i = 0; i < 15; i++) { const a = rnd() * 6.28, d = 7.5 + rnd() * 10; g.at(translate(Math.cos(a) * d, FLOOR + 0.04, Math.sin(a) * d), rotate('y', rnd() * 6)).cylinder(0.7 + rnd() * 0.7, 0.07, paint('#1F6B45', 0.5), 0.03, 18).end(); }
  },
};
/** ของใหญ่รอบเวที แยกเป็นชิ้นเพื่อให้จางหายได้เมื่อมาบังกล้อง */
const PROPS: Record<XoTheme, (g: Geo, i: number, y: number) => void> = {
  space() {},
  sea(g, i) {
    const h = [6.5, 3.2, 7.2, 4.4, 6.8, 2.4][i];
    g.at(rotate('y', (i / 6) * Math.PI * 2 + 0.5), translate(8.4, FLOOR, 0));
    g.box(2, 0.7, 2, paint('#7A9E98', 0.1), 0.12, 1);
    g.lathe([[0.72, 0.3], [0.66, 0.7], [0.6, h], [0.62, h + 0.1], [0, h + 0.18]], paint('#A5C6B8', 0.15), 12);
    around(12, (b) => g.at(rotate('y', b), translate(0.64, h / 2, 0)).box(0.07, h - 0.6, 0.1, paint('#86A89F', 0.1), 0.03, 1).end());
    if (h > 6) g.at(translate(0, h + 0.3, 0)).box(1.9, 0.5, 1.9, paint('#8FB3A8', 0.1), 0.1, 1).end();
    g.end();
  },
  lava(g, i, y) {
    const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1;
    g.at(translate(sx * 7.6, FLOOR, sz * 7.6));
    g.box(1.7, 1, 1.7, paint('#2B1D26', 0.5), 0.15, 1);
    g.at(translate(0, 3.6, 0)).box(1.15, 6.4, 1.15, paint('#35232D', 0.6), 0.14, 1).end();
    for (let k = 0; k < 4; k++) g.at(translate(0, 1.6 + k * 1.4, 0)).box(1.2, 0.13, 1.2, glow('#FF5A1A'), 0.03, 1).end();
    g.at(translate(0, 7, 0)).box(1.7, 0.5, 1.7, paint('#FFB81C', 1), 0.12, 1).end();
    g.at(translate(0, 7.3, 0)).lathe([[0.5, 0], [0.75, 0.35], [0, 0.35]], paint('#2B1D26'), 12).end();
    g.end();
    for (let k = 0; k < 12; k++) { const t = (k + 0.5) / 12; g.at(translate(sx * (3.3 + t * 3.8), y - 0.4 + t * (2.2 - y) - Math.sin(t * Math.PI) * 1.1, sz * (3.3 + t * 3.8)), rotate('y', (-sx * sz * Math.PI) / 4), rotate(k & 1 ? 'x' : 'z', Math.PI / 2 - 0.2)).torus(0.24, 0.06, paint('#C98A1A', 1), 10).end(); }
  },
  loy() {},
};
const PROP_SPOTS: Record<XoTheme, [number, number][]> = {
  space: [], loy: [],
  sea: Array.from({ length: 6 }, (_, i): [number, number] => { const a = (i / 6) * Math.PI * 2 + 0.5; return [Math.cos(a) * 8.4, -Math.sin(a) * 8.4]; }),
  lava: [0, 1, 2, 3].map((i): [number, number] => [i & 1 ? 7 : -7, i & 2 ? 7 : -7]),
};
/** ตัวประกอบที่เคลื่อนไหว: รูปทรงกับจำนวน */
const EXTRAS: Record<XoTheme, [() => Geo, number][]> = {
  space: [
    [() => { const g = new Geo(); rock(g, 0.5, '#6A5A86', 2); return g; }, 16],
    [() => new Geo().sphere(1, paint('#4FA8E8', 0.5), 24).at(rotate('x', 0.4), scale(1, 0.05, 1)).torus(1.75, 0.3, paint('#F7C98A', 0.6), 40).end(), 1],
    [() => new Geo().at(rotate('z', -Math.PI / 2)).lathe([[0, -0.6], [0.3, -0.6], [0.34, 0], [0.24, 0.5], [0, 0.95]], paint('#F4F6FF', 1), 16).end().at(translate(0.35, 0.2, 0)).sphere(0.15, paint('#2AB8FF', 1), 10).end().at(translate(-0.62, 0, 0), rotate('z', Math.PI / 2)).cone(0.2, 0.7, glow('#FF9A3D'), 10).end().at(translate(-0.35, 0, 0)).box(0.4, 0.05, 1.1, paint('#FF4F6D', 1), 0.02, 1).end(), 1],
  ],
  sea: [
    [() => fish('#FFB02E', '#FFFFFF'), 9], [() => fish('#3D8BFF', '#FFE14D'), 7], [() => fish('#FF5C8A', '#FFD3E0'), 6],
    [() => { const g = new Geo().at(scale(1, 0.75, 1)).lathe([[0.62, 0], [0.7, 0.12], [0.62, 0.5], [0.35, 0.8], [0, 0.9]], { color: '#D9A8FF', gloss: 1 }, 18).end(); around(8, (a) => g.at(rotate('y', a), translate(0.42, -1.3, 0)).lathe([[0.012, 0], [0.05, 1.3]], paint('#F3D6FF'), 5).end()); return g; }, 5],
  ],
  lava: [[() => { const g = new Geo(); rock(g, 0.55, '#2B1D26', 4); g.sphere(0.42, glow('#FF5A1A'), 10); return g; }, 9]],
  loy: [
    [() => new Geo().lathe([[0.26, 0], [0.42, 0.45], [0.44, 0.8], [0.28, 1.05], [0, 1.1]], glow('#FFB04A'), 14).torus(0.27, 0.03, paint('#7A4A20'), 14), 26],
    [() => { const g = new Geo().cylinder(0.5, 0.2, paint('#7A5230', 0.2), 0.04, 14); around(10, (a) => g.at(rotate('y', a), translate(0.52, 0, 0), rotate('z', -0.55), scale(0.35, 1, 1)).lathe([[0.02, 0], [0.18, 0.18], [0, 0.55]], paint('#46A84F', 0.4), 6).end()); around(6, (a, i) => g.at(rotate('y', a), translate(0.26, 0.24, 0)).sphere(0.11, paint(i & 1 ? '#FF9A1F' : '#E83E6B', 0.3), 7).end()); g.cylinder(0.045, 0.65, paint('#FFE9C2'), 0.01, 7); return g.at(translate(0, 0.66, 0)).lathe([[0, 0], [0.06, 0.06], [0, 0.22]], glow('#FFD25C'), 7).end(); }, 12],
  ],
};
function fish(body: string, fin: string) {
  return new Geo().at(scale(1, 0.72, 0.42)).sphere(0.42, paint(body, 0.8), 14).end()
    .at(translate(-0.5, 0, 0), rotate('z', -Math.PI / 2), scale(1, 1, 0.16)).cone(0.3, 0.34, paint(fin, 0.6), 8).end()
    .at(translate(0, 0.3, 0), rotate('z', 0.5), scale(1, 1, 0.16)).cone(0.18, 0.24, paint(fin, 0.6), 8).end()
    .at(translate(0.26, 0.07, 0.13)).sphere(0.05, paint('#101020', 1), 7).end().at(translate(0.26, 0.07, -0.13)).sphere(0.05, paint('#101020', 1), 7).end();
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
function bounce(t: number) { if (t < 0.55) return 1 - (t / 0.55) ** 2; const k = (t - 0.55) / 0.45; return Math.sin(k * Math.PI) * 0.13 * (1 - k * 0.5); }
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

interface Piece { owner: 0 | 1; born: number; gone: number }
interface Particle { p: Vec3; v: Vec3; color: Vec3; life: number; max: number; size: number; fall: number }
export type XoSound = 'drop' | 'boom' | 'win' | 'fade';

export class XoScene {
  private r: Renderer;
  private theme: Theme;
  private kind: XoTheme;
  private layers: number;
  private stage: Mesh; private plate: Mesh; private grid: Mesh; private pad: Mesh; private halo: Mesh; private ring: Mesh; private beam: Mesh;
  private marks: [Mesh, Mesh];
  private props: Mesh[];
  private extras: { mesh: Mesh; count: number }[];
  private pieces = new Map<number, Piece>();
  private view: XoView | null = null;
  private me = -1;
  private particles: Particle[] = [];
  private meteor: { cell: number; start: number; owner: 0 | 1 } | null = null;
  private shake = 0;
  private wonAt = 0;
  private roundAt = performance.now();
  private nextBurst = 0;
  private yaw = 0.5; private pitch = CUBE_PITCH; private yawTo = 0.5; private pitchTo = CUBE_PITCH;
  private sway = 0;
  private spread = 1;
  private layerAlpha: number[];
  private frame = 0;
  private last = performance.now();
  private started = performance.now();
  private watcher: ResizeObserver;
  private onSound: (s: XoSound) => void;
  ghost: number | null = null;
  aiming = false;
  focus: number | null = null;

  constructor(canvas: HTMLCanvasElement, kind: XoTheme, mode: XoMode, onSound: (s: XoSound) => void) {
    this.kind = kind;
    this.theme = THEMES[kind];
    this.layers = layersOf(mode);
    this.layerAlpha = Array(this.layers).fill(1);
    this.onSound = onSound;
    if (this.layers === 1) this.pitch = this.pitchTo = FLAT_PITCH;
    const r = this.r = new Renderer(canvas, this.theme.look), t = this.theme;
    const stage = new Geo();
    STAGE[kind](stage, this.layerY(0) - 0.12);
    this.stage = r.upload(stage);
    this.props = PROP_SPOTS[kind].map((_, i) => { const g = new Geo(); PROPS[kind](g, i, this.layerY(0) - 0.12); return r.upload(g); });
    this.plate = r.upload(new Geo().box(CELL * 3 + 0.3, 0.13, CELL * 3 + 0.3, { color: t.plate, gloss: 1 }, 0.06, 3));
    const grid = new Geo(), L = CELL * 3 + 0.3, line = glow(t.line);
    for (const s of [-0.5, 0.5]) { grid.at(translate(s * CELL, 0.075, 0)).box(0.045, 0.03, L - 0.35, line, 0.01, 1).end(); grid.at(translate(0, 0.075, s * CELL)).box(L - 0.35, 0.03, 0.045, line, 0.01, 1).end(); }
    for (const s of [-1, 1]) { grid.at(translate((s * L) / 2, 0, 0)).box(0.05, 0.09, L - 0.1, line, 0.02, 1).end(); grid.at(translate(0, 0, (s * L) / 2)).box(L - 0.1, 0.09, 0.05, line, 0.02, 1).end(); }
    this.grid = r.upload(grid);
    this.pad = r.upload(new Geo().box(CELL * 0.86, 0.05, CELL * 0.86, { color: '#FFFFFF', tint: true, glow: true }, 0.02, 1));
    this.halo = r.upload(new Geo().halo());
    this.ring = r.upload(new Geo().torus(1, 0.045, { color: '#FFFFFF', tint: true, glow: true }, 40));
    this.beam = r.upload(new Geo().at(rotate('z', -Math.PI / 2), translate(0, -0.5, 0)).cylinder(1, 1, { color: '#FFFFFF', tint: true, glow: true }, 0.02, 14).end());
    this.marks = [r.upload(PIECES[kind][0]()), r.upload(PIECES[kind][1]())];
    this.extras = EXTRAS[kind].map(([make, count]) => ({ mesh: r.upload(make()), count }));
    this.watcher = new ResizeObserver(() => r.resize(canvas.clientWidth, canvas.clientHeight, 2e6));
    this.watcher.observe(canvas);
    r.resize(canvas.clientWidth, canvas.clientHeight, 2e6);
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop);
      const dt = Math.min(100, now - this.last);
      this.last = now;
      r.adapt(dt);
      this.draw(now, dt);
    };
    this.frame = requestAnimationFrame(loop);
  }

  private layerY(l: number) { return (l - (this.layers - 1) / 2) * GAP; }
  position(cell: number): Vec3 {
    const { layer, row, col } = cellPosition(cell);
    return [(col - 1) * CELL, this.layerY(layer), (row - 1) * CELL];
  }

  setView(view: XoView, me: number) {
    const now = performance.now(), old = this.view;
    this.view = view;
    this.me = me;
    const first = !old;
    if (first || view.round !== old.round) { this.roundAt = now; this.wonAt = 0; if (!first) this.pieces.clear(); }
    const event = view.last && view.last.seq !== old?.last?.seq && !first ? view.last : null;
    view.cells.forEach((owner, cell) => {
      const piece = this.pieces.get(cell);
      if (owner !== null && (!piece || piece.gone || piece.owner !== owner)) this.pieces.set(cell, { owner, born: event?.type === 'place' && event.cell === cell ? now : now - 9999, gone: 0 });
      if (owner === null && piece && !piece.gone) {
        if (event?.type === 'meteor' && event.cell === cell) { this.meteor = { cell, start: now, owner: piece.owner }; piece.gone = now + METEOR_MS; }
        else { piece.gone = now; if (event) this.onSound('fade'); this.burst(this.position(cell), 14, 1.6); }
      }
    });
    if (event?.type === 'place') { this.ghost = null; setTimeout(() => this.land(event.cell), DROP_MS * 0.55); }
    if (view.phase !== 'play' && old?.phase === 'play' && view.line) this.wonAt = now + (event?.type === 'meteor' ? METEOR_MS : DROP_MS) + 60;
  }

  private land(cell: number) {
    if (!this.pieces.has(cell)) return;
    this.onSound('drop');
    const [x, y, z] = this.position(cell);
    this.burst([x, y + 0.15, z], 16, 1.8);
    this.rings.push({ p: [x, y + 0.12, z], start: performance.now() });
    this.shake = Math.max(this.shake, 0.05);
  }
  private rings: { p: Vec3; start: number }[] = [];

  private burst(p: Vec3, n: number, power: number, colors = this.theme.spark) {
    for (let i = 0; i < n && this.particles.length < 170; i++) {
      const a = Math.random() * 6.28, u = Math.random() * 1.6 - 0.5, k = power * (0.4 + Math.random());
      const life = 500 + Math.random() * 700;
      this.particles.push({ p: [...p], v: [Math.cos(a) * k, u * k + 0.6, Math.sin(a) * k], color: rgb(colors[i % colors.length]), life, max: life, size: 0.12 + Math.random() * 0.16, fall: 2.2 });
    }
  }

  orbit(dx: number, dy: number) {
    this.yawTo -= dx * 0.008;
    this.pitchTo = clamp(this.pitchTo + dy * 0.006, 0.14, 1.45);
    this.sway = 0;
  }
  setFocus(layer: number | null) {
    this.focus = layer;
    this.pitchTo = layer !== null ? 0.95 : this.layers === 1 ? FLAT_PITCH : CUBE_PITCH;
    this.ghost = null;
  }
  resetCamera() { this.yawTo = 0.5 + Math.round((this.yawTo - 0.5) / (Math.PI * 2)) * Math.PI * 2; this.pitchTo = this.layers === 1 ? FLAT_PITCH : CUBE_PITCH; }

  /** ช่องที่เลือกได้ซึ่งอยู่ใกล้นิ้วที่สุด */
  pick(x: number, y: number): number | null {
    const v = this.view;
    if (!v) return null;
    let best: number | null = null, score = 1;
    v.cells.forEach((owner, cell) => {
      if (this.aiming ? owner === null || owner === this.me : owner !== null) return;
      const [px, py, pz] = this.position(cell);
      if (this.focus !== null && cellPosition(cell).layer !== this.focus) return;
      const at = this.r.project([px, py + 0.1, pz]);
      if (!at) return;
      const reach = Math.max(24, (this.r.height / at.depth) * 1.05);
      // ช่องที่อยู่ชั้นหน้าได้เปรียบเล็กน้อยเมื่อซ้อนกันพอดี
      const s = Math.hypot(at.x - x, at.y - y) / reach + at.depth * 0.004;
      if (s < score) { score = s; best = cell; }
    });
    return best;
  }

  private billboard(p: Vec3, size: number, eye: Vec3): Mat4 {
    const f = normalize(sub(eye, p)), r = normalize(cross([0, 1, 0], f)), u = cross(f, r);
    return new Float32Array([r[0] * size, r[1] * size, r[2] * size, 0, u[0] * size, u[1] * size, u[2] * size, 0, f[0], f[1], f[2], 0, p[0], p[1], p[2], 1]);
  }

  private draw(now: number, dt: number) {
    const v = this.view, t = (now - this.started) / 1000, s = dt / 1000, aspect = this.r.width / this.r.height;
    if (!v || !this.r.width) return;
    const won = this.wonAt && now > this.wonAt ? (now - this.wonAt) / 1000 : 0;
    if (won) this.yawTo += s * 0.55;
    this.sway += s;
    const ease = 1 - Math.exp(-dt / 130);
    this.yaw += (this.yawTo + Math.sin(this.sway * 0.35) * 0.07 - this.yaw) * ease;
    this.pitch += (this.pitchTo - this.pitch) * ease;
    this.shake *= Math.exp(-dt / 160);

    const items: Item[] = [], fov = 0.92;
    const size = this.layers === 3 ? 4.15 : 2.95, intro = clamp((now - this.roundAt) / 900);
    const focusY = this.focus === null ? 0 : this.layerY(this.focus);
    const dist = (size / Math.sin(fov / 2) / Math.min(1, aspect * 1.12)) * (1 + (1 - easeOut(intro)) * 0.5) * (this.focus === null ? 1 : 0.86);
    this.spread += (focusY - this.spread) * ease;
    const j = () => (Math.random() - 0.5) * this.shake * 2;
    const target: Vec3 = [j(), this.spread + (aspect < 0.8 ? 0 : 0.1) + j(), j()];
    const eye: Vec3 = [Math.sin(this.yaw) * Math.cos(this.pitch) * dist, target[1] + Math.sin(this.pitch) * dist, Math.cos(this.yaw) * Math.cos(this.pitch) * dist];
    eye[1] = Math.max(eye[1], FLOOR + 1.2);

    items.push({ mesh: this.stage });
    // ของที่อยู่ระหว่างกล้องกับกระดานจางหายไป จะได้ไม่บังตาเล่น
    const forward = normalize(sub(target, eye));
    const veil = (x: number, y: number, z: number) => clamp(((x - eye[0]) * forward[0] + (y - eye[1]) * forward[1] + (z - eye[2]) * forward[2] - (dist - 4)) / 2.5);
    this.props.forEach((mesh, i) => { const [x, z] = PROP_SPOTS[this.kind][i], alpha = veil(x, 0, z); if (alpha > 0.02) items.push({ mesh, alpha, shadow: false }); });
    this.ambient(items, t, eye, veil);

    for (let l = 0; l < this.layers; l++) {
      const want = this.focus === null || this.focus === l ? 1 : 0.16;
      this.layerAlpha[l] += (want - this.layerAlpha[l]) * ease;
      const k = easeOut(clamp(intro * 1.7 - l * 0.22)), m = chain(translate(0, this.layerY(l) + (1 - k) * 6, 0), rotate('y', (1 - k) * 2.2), scale(0.2 + 0.8 * k));
      items.push({ mesh: this.plate, model: m, alpha: (this.layers === 1 ? 0.55 : 0.2) * this.layerAlpha[l], shadow: false });
      items.push({ mesh: this.grid, model: m, alpha: Math.min(0.999, 0.95 * this.layerAlpha[l]), shadow: false });
    }

    // หมากเอนเข้าหากล้องตามมุมมอง มองจากต่ำแค่ไหนก็ยังอ่านออกว่า X หรือ O
    const lean = (Math.PI / 2 - this.pitch) * 0.62, rise = 0.24 + Math.sin(lean) * 0.4, stand = chain(rotate('y', this.yaw), rotate('x', lean));
    const leaving = v.phase === 'play' ? nextToVanish(v, v.turn) : null, lineAt = won && v.line ? v.line : null;
    for (const [cell, p] of this.pieces) {
      const age = now - p.born, [x, y, z] = this.position(cell), layer = cellPosition(cell).layer;
      let gone = 0;
      if (p.gone && now > p.gone) { gone = (now - p.gone) / FADE_MS; if (gone >= 1) { this.pieces.delete(cell); continue; } }
      const drop = age < DROP_MS ? bounce(age / DROP_MS) * 5 : 0, inLine = lineAt?.includes(cell);
      const lift = inLine ? easeOut(clamp(won * 2)) * 0.32 + Math.sin(t * 3 + cell) * 0.07 : 0;
      const spin = age < DROP_MS ? (1 - age / DROP_MS) * 5 : inLine ? won * 2.6 : 0;
      const grow = (inLine ? 1 + easeOut(clamp(won * 2)) * 0.16 : 1) * (1 - gone);
      let alpha = this.layerAlpha[layer] < 0.98 ? this.layerAlpha[layer] * 0.9 + 0.05 : 1;
      if (lineAt && !inLine) alpha = Math.min(alpha, 1 - clamp(won * 2) * 0.7);
      if (cell === leaving) alpha = Math.min(alpha, 0.5 + Math.sin(now / 170) * 0.28);
      const model = chain(translate(x, y + rise + drop + lift + gone * 0.8, z), stand, rotate('y', spin), scale(grow * 1.12));
      items.push({ mesh: this.marks[p.owner], model, alpha });
      if (p.owner === 0 || inLine) items.push({ mesh: this.halo, model: this.billboard([x, y + rise + drop + lift, z], inLine ? 1.5 : 0.85, eye), tint: rgb(this.theme.spark[p.owner]), alpha: (inLine ? 0.55 : 0.16) * alpha, glow: true });
    }

    if (this.ghost !== null && v.phase === 'play') {
      const [x, y, z] = this.position(this.ghost), beat = 0.6 + Math.sin(now / 200) * 0.2;
      items.push({ mesh: this.pad, model: translate(x, y + 0.1, z), tint: rgb(this.aiming ? '#FF3B3B' : this.theme.line), alpha: beat * 0.15, glow: true });
      if (this.aiming) items.push({ mesh: this.ring, model: chain(translate(x, y + 0.35, z), rotate('y', t * 2), scale(0.72 + Math.sin(now / 150) * 0.06)), tint: rgb('#FF3B3B'), alpha: 1, glow: true });
      else if (this.me >= 0) items.push({ mesh: this.marks[this.me], model: chain(translate(x, y + rise + 0.08 + Math.sin(t * 3) * 0.05, z), stand, scale(1.12)), alpha: 0.72, shadow: false });
    }
    const lastCell = v.last?.type === 'place' && v.cells[v.last.cell] !== null && v.phase === 'play' ? v.last.cell : null;
    if (lastCell !== null) { const [x, y, z] = this.position(lastCell); items.push({ mesh: this.ring, model: chain(translate(x, y + 0.11, z), scale(0.68, 0.5, 0.68)), tint: rgb('#FFFFFF'), alpha: 0.35 * this.layerAlpha[cellPosition(lastCell).layer], glow: true }); }

    this.rings = this.rings.filter((r) => now - r.start < 650);
    for (const r of this.rings) { const k = (now - r.start) / 650; items.push({ mesh: this.ring, model: chain(translate(...r.p), scale(0.3 + easeOut(k) * 1.7, 1, 0.3 + easeOut(k) * 1.7)), tint: rgb(this.theme.spark[0]), alpha: (1 - k) ** 2, glow: true }); }

    if (this.meteor) {
      const k = (now - this.meteor.start) / METEOR_MS, to = this.position(this.meteor.cell);
      if (k >= 1) {
        this.burst(to, 60, 4.2, ['#FF7A1A', '#FFE08A', '#FF3D1F']);
        this.rings.push({ p: [to[0], to[1] + 0.15, to[2]], start: now }, { p: [to[0], to[1] + 0.5, to[2]], start: now + 1 });
        this.shake = 0.42;
        this.meteor = null;
        this.onSound('boom');
      } else {
        const q = k * k, p: Vec3 = [to[0] + (1 - q) * 9, to[1] + 0.3 + (1 - q) * 12, to[2] - (1 - q) * 7];
        for (let i = 0; i < 9; i++) { const b = i * 0.32; items.push({ mesh: this.halo, model: this.billboard([p[0] + b * 0.55, p[1] + b * 0.75, p[2] - b * 0.43], 1.5 - i * 0.13, eye), tint: rgb(i < 2 ? '#FFE9A8' : i < 5 ? '#FF8A2A' : '#FF3D1F'), alpha: 1 - i * 0.1, glow: true }); }
      }
    }

    if (lineAt) {
      const a = this.position(lineAt[0]), b = this.position(lineAt[2]), d = sub(b, a), len = Math.hypot(...d), k = easeOut(clamp(won * 2.2)), dir = normalize(d);
      const up: Vec3 = Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], side = normalize(cross(dir, up)), top = cross(side, dir), w = 0.045 + Math.sin(now / 90) * 0.01;
      for (const [thick, alpha] of [[w, 0.95], [w * 3, 0.14]]) items.push({ mesh: this.beam, glow: true, alpha, tint: rgb(this.theme.spark[1]), model: new Float32Array([dir[0] * len * k, dir[1] * len * k, dir[2] * len * k, 0, top[0] * thick, top[1] * thick, top[2] * thick, 0, side[0] * thick, side[1] * thick, side[2] * thick, 0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + rise + 0.3, (a[2] + b[2]) / 2, 1]) });
      if (won < 0.1 && this.nextBurst < now) this.onSound('win');
      if (now > this.nextBurst) { this.nextBurst = now + 420; const a2 = Math.random() * 6.28; this.burst([Math.cos(a2) * 3.6, 1.5 + Math.random() * 2.6, Math.sin(a2) * 3.6], 26, 2.8); }
    }

    this.particles = this.particles.filter((p) => (p.life -= dt) > 0);
    for (const p of this.particles) {
      p.v[1] -= p.fall * s;
      const drag = Math.exp(-s * 1.4);
      for (let i = 0; i < 3; i++) { p.v[i] *= drag; p.p[i] += p.v[i] * s; }
      items.push({ mesh: this.halo, model: this.billboard(p.p, p.size * (0.4 + (p.life / p.max) * 0.9), eye), tint: p.color, alpha: Math.min(1, (p.life / p.max) * 1.6), glow: true });
    }
    this.r.draw({ projection: perspective(fov, aspect, 0.3, 400), eye, target, shadowCenter: [0, 0, 0], shadowRadius: 8, items, time: t });
  }

  /** ฝุ่น ฟอง ประกายไฟ และตัวประกอบของแต่ละฉาก ตำแหน่งคำนวณจากเวลาล้วน ๆ */
  private ambient(items: Item[], t: number, eye: Vec3, veil: (x: number, y: number, z: number) => number) {
    const rnd = seeded(77), dust = rgb(this.theme.dust);
    for (let i = 0; i < 38; i++) {
      const a = rnd() * 6.28, d = 3 + rnd() * 10, speed = this.theme.drift * (0.5 + rnd()), y = ((rnd() * 13 + t * speed) % 13) - 5.5, w = Math.sin(t * (0.4 + rnd()) + i) * 0.35;
      items.push({ mesh: this.halo, model: this.billboard([Math.cos(a) * d + w, y, Math.sin(a) * d], 0.07 + rnd() * 0.14, eye), tint: dust, alpha: 0.35 + rnd() * 0.5, glow: true });
    }
    this.extras.forEach(({ mesh, count }, kind) => {
      const q = seeded(100 + kind * 31);
      for (let i = 0; i < count; i++) {
        const a = q() * 6.28, b = q(), c = q(), e = q();
        let model: Mat4;
        if (this.kind === 'space') {
          if (kind === 0) model = chain(rotate('y', a + t * 0.035), translate(9 + b * 9, (c - 0.6) * 9, 0), rotate('x', t * 0.3 * e + i), scale(0.5 + e * 1.1));
          else if (kind === 1) model = chain(translate(15, 3.5, -20), rotate('y', t * 0.1), scale(3.2));
          else model = chain(rotate('y', -t * 0.22), translate(0, 1 + Math.sin(t * 0.5) * 2.5, 9.5), scale(0.75));
        } else if (this.kind === 'sea') {
          const turn = a + t * (0.1 + e * 0.12) * (kind & 1 ? -1 : 1);
          if (kind < 3) model = chain(rotate('y', -turn), translate(0, -3 + c * 7 + Math.sin(t * 0.7 + i) * 0.4, 7 + b * 6), rotate('y', (kind & 1 ? Math.PI : 0) + Math.sin(t * 7 + i * 2) * 0.16), scale(0.65 + e * 0.6));
          else model = chain(translate(Math.cos(a) * (8 + b * 5), -2 + c * 6 + Math.sin(t * 0.8 + i) * 0.9, Math.sin(a) * (8 + b * 5)), scale(1 + Math.sin(t * 1.6 + i) * 0.09, 1 - Math.sin(t * 1.6 + i) * 0.09, 1 + Math.sin(t * 1.6 + i) * 0.09));
        } else if (this.kind === 'lava') model = chain(rotate('y', a + t * 0.05), translate(6.5 + b * 8, -3 + c * 7 + Math.sin(t * 0.6 + i) * 0.7, 0), rotate('x', t * 0.4 + i), scale(0.5 + e * 0.9));
        else if (kind === 0) model = chain(translate(Math.cos(a) * (13 + b * 22) + Math.sin(t * 0.2 + i), ((c * 26 + t * (0.35 + e * 0.3)) % 26) - 6, Math.sin(a) * (13 + b * 22)), rotate('z', Math.sin(t * 0.7 + i) * 0.08), scale(0.9 + e * 0.7));
        else model = chain(translate(Math.cos(a + t * 0.012) * (6.6 + b * 9), FLOOR + 0.02 + Math.sin(t * 1.1 + i) * 0.06, Math.sin(a + t * 0.012) * (6.6 + b * 9)), rotate('y', t * 0.1 + i), rotate('z', Math.sin(t * 0.9 + i) * 0.05), scale(1 + e * 0.5));
        const seen = this.kind === 'space' && kind === 2 ? 1 : model[13] < FLOOR + 1 ? 1 : veil(model[12], model[13], model[14]);
        if (seen < 0.02) continue;
        items.push({ mesh, model, alpha: (this.kind === 'sea' && kind === 3 ? 0.55 : 1) * seen, shadow: false });
        if (this.kind === 'loy') items.push({ mesh: this.halo, model: this.billboard([model[12], model[13] + (kind === 0 ? 0.7 : 1.15), model[14]], kind === 0 ? 2.1 : 1.3, eye), tint: rgb('#FF9A3D'), alpha: (0.38 + Math.sin(t * 5 + i * 3) * 0.05) * seen, glow: true });
      }
    });
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.watcher.disconnect();
    this.r.dispose();
  }
}
