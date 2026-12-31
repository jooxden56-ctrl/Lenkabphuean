import type { Track } from '../../shared/racing.ts';
import { Geo, chain, perspective, rgb, rotate, scale, translate, type Mat4, type Vec3 } from './geo.ts';
import { Renderer, type Item, type Look, type Mesh } from './renderer.ts';

import { around, gold, kranok } from './sculpt.ts';

export interface CarPose { skin?: string; id: string; x: number; y: number; angle: number; speed: number; steer: number; boosting: boolean; color: string }

interface Theme { look: Look; ground: string; groundAlt: string; hill: string; hillFar: string; road: string }
const THEMES: Record<Track['prop'], Theme> = {
  tree: { ground: '#6CCB3F', groundAlt: '#7DD84C', hill: '#4DB548', hillFar: '#7FA9E8', road: '#5C6187', look: { top: '#2E7BFF', horizon: '#CDEBFF', skyLight: '#9FC4FF', groundLight: '#7FA05A', fog: [700, 2300], sun: [-0.55, 0.9, 0.4] } },
  cactus: { ground: '#F2BE72', groundAlt: '#F8CB85', hill: '#E08A4A', hillFar: '#D98C7A', road: '#6B5F7C', look: { top: '#3E8BFF', horizon: '#FFE3BD', skyLight: '#B5C4FF', groundLight: '#C08A55', fog: [700, 2300], sun: [-0.5, 0.8, 0.5] } },
  crystal: { ground: '#5B4AD1', groundAlt: '#6857DE', hill: '#4636B8', hillFar: '#8A6BFF', road: '#38346B', look: { top: '#2A1C9E', horizon: '#C08BFF', skyLight: '#A894FF', groundLight: '#6A4AC8', fog: [600, 2100], sun: [-0.5, 0.9, 0.35] } },
};
const LETTERS: Record<string, string[]> = {
  F: ['111', '100', '110', '100', '100'], I: ['1', '1', '1', '1', '1'], N: ['1001', '1101', '1011', '1001', '1001'], S: ['111', '100', '111', '001', '111'], H: ['101', '101', '111', '101', '101'],
};

function seeded(seed: number) { return () => (seed = (seed * 48271) % 2147483647) / 2147483647; }

function treeGeo(g: Geo) {
  g.cylinder(6, 26, { color: '#8A5230', gloss: 0.1 }, 1, 8);
  for (const [x, y, z, r, c] of [[0, 46, 0, 26, '#35A845'], [15, 34, 6, 17, '#2C9A3E'], [-14, 34, -7, 18, '#2C9A3E'], [-4, 58, -3, 17, '#58C24A']] as const) g.at(translate(x, y, z)).sphere(r, { color: c, gloss: 0.15 }, 12).end();
}
function cactusGeo(g: Geo) {
  const p = { color: '#2FA35F', gloss: 0.25 };
  const arm = (r: number, h: number) => g.cylinder(r, h, p, r * 0.9, 10);
  arm(9, 58);
  for (const s of [1, -1]) { g.at(translate(0, s > 0 ? 24 : 18, 0), rotate('z', (-s * Math.PI) / 2)).cylinder(6, 20, p, 5, 8).end(); g.at(translate(s * 18, s > 0 ? 20 : 14, 0)); arm(6, 24); g.end(); }
  g.at(translate(0, 58, 0)).sphere(5, { color: '#FF6FB5' }, 8).end();
}
function crystalGeo(g: Geo) {
  for (const [x, z, h, r, tilt, c] of [[0, 0, 62, 13, 0, '#6BE9FF'], [15, 4, 38, 9, -0.35, '#B79BFF'], [-13, -5, 42, 9, 0.3, '#FF8FE0']] as const) {
    g.at(translate(x, 0, z), rotate('z', tilt)).lathe([[r * 0.7, 0], [r, h * 0.6], [r, h * 0.6], [0, h]], { color: c, gloss: 1 }, 6).end();
  }
}

function worldGeo(track: Track, theme: Theme) {
  const g = new Geo(), n = track.points.length, half = track.width / 2, rnd = seeded(11);
  const { w, h } = track.size, tile = 170, pad = 900;
  for (let x = -pad; x < w + pad; x += tile) for (let z = -pad; z < h + pad; z += tile) {
    g.flat([[x, z], [x + tile, z], [x + tile, z + tile], [x, z + tile]], -1.5, { color: ((x + z + pad * 2) / tile) & 1 ? theme.ground : theme.groundAlt, gloss: 0 });
  }
  const side = (i: number, d: number): [number, number] => { const p = track.points[(i + n) % n]; return [p.x - Math.sin(p.angle) * d, p.y + Math.cos(p.angle) * d]; };
  const strip = (i: number, a: number, b: number, y: number, color: string, gloss = 0.1) => g.flat([side(i, a), side(i, b), side(i + 1, b), side(i + 1, a)], y, { color, gloss });
  for (let i = 0; i < n; i++) {
    strip(i, -half, half, 0, theme.road, 0.12);
    const curb = (i >> 2) & 1 ? '#F23B3B' : '#FFFFFF';
    strip(i, -half - 11, -half, 0.7, curb, 0.4);
    strip(i, half, half + 11, 0.7, curb, 0.4);
    strip(i, -half + 5, -half + 8, 0.35, '#FFFFFF');
    strip(i, half - 8, half - 5, 0.35, '#FFFFFF');
    if (i % 8 < 4) strip(i, -2, 2, 0.35, '#FFFFFF');
  }
  // เส้นสตาร์ตตาหมากรุก
  const cells = 10;
  for (let r = 0; r < 3; r++) for (let c = 0; c < cells; c++) {
    const a = -half + (c * track.width) / cells, p = track.points[0], q = (k: number, d: number): [number, number] => [p.x + Math.cos(p.angle) * k - Math.sin(p.angle) * d, p.y + Math.sin(p.angle) * k + Math.cos(p.angle) * d];
    g.flat([q(r * 11, a), q(r * 11, a + track.width / cells), q(r * 11 + 11, a + track.width / cells), q(r * 11 + 11, a)], 0.6, { color: (r + c) & 1 ? '#1B1D3A' : '#FFFFFF' });
  }
  // ซุ้มเส้นชัย
  const s = track.points[0];
  g.at(translate(s.x, 0, s.y), rotate('y', -s.angle), translate(16, 0, 0));
  for (const z of [-half - 26, half + 26]) { for (let k = 0; k < 6; k++) g.at(translate(0, 10 + k * 20, z)).box(16, 20, 16, { color: k & 1 ? '#FFFFFF' : '#F23B3B', gloss: 0.6 }, 2, 1).end(); g.at(translate(0, 128, z)).sphere(11, { color: '#FFC928', gloss: 1 }, 14).end(); }
  g.at(translate(0, 106, 0)).box(12, 36, track.width + 70, { color: '#F23B3B', gloss: 0.6 }, 4, 2).end();
  const word = [...'FINISH'], unit = 4.4, widths = word.map((l) => LETTERS[l][0].length), total = widths.reduce((a, b) => a + b + 1, -1) * unit;
  // ผู้เล่นวิ่งเข้าหาซุ้มจากด้านลบของแกน x จึงเห็นตัวอักษรจากซ้าย (z ลบ) ไปขวา
  let cursor = -total / 2;
  word.forEach((l, i) => {
    LETTERS[l].forEach((row, y) => [...row].forEach((bit, x) => { if (bit === '1') g.at(translate(-6.5, 106 + (2 - y) * unit, cursor + (x + 0.5) * unit)).box(2, unit, unit, { color: '#FFFFFF', gloss: 0.3 }, 0.1, 1).end(); }));
    cursor += (widths[i] + 1) * unit;
  });
  g.end();
  // แผ่นเร่ง
  for (const at of track.pads) {
    const p = track.points[at];
    g.at(translate(p.x, 0, p.y), rotate('y', -p.angle));
    g.flat([[-30, -half + 18], [30, -half + 18], [30, half - 18], [-30, half - 18]], 0.9, { color: '#2447D8', gloss: 0.8 });
    for (const x of [-22, -2, 18]) for (const z of [-34, 0, 34]) for (const m of [1, -1]) g.flat([[x - 6, z + m * 13], [x + 2, z + m * 13], [x + 12, z], [x + 4, z]], 1.3, { color: '#4FF2FF', glow: true });
    g.end();
  }
  // ของตกแต่งข้างทาง
  const clear = (x: number, z: number, d: number) => track.points.every((p) => Math.hypot(p.x - x, p.y - z) > half + d);
  const prop = track.prop === 'tree' ? treeGeo : track.prop === 'cactus' ? cactusGeo : crystalGeo;
  for (let i = 0, made = 0; i < 700 && made < 85; i++) {
    const x = rnd() * (w + 800) - 400, z = rnd() * (h + 800) - 400;
    if (!clear(x, z, 60)) continue;
    made++;
    g.at(translate(x, -1.5, z), rotate('y', rnd() * 6), scale(1 + rnd() * 0.9)); prop(g); g.end();
  }
  for (let i = 0, made = 0; i < 500 && made < 90; i++) {
    const x = rnd() * w, z = rnd() * h;
    if (!clear(x, z, 26)) continue;
    made++;
    if (track.prop === 'tree') g.at(translate(x, 4, z)).sphere(4 + rnd() * 2, { color: ['#FF6FB5', '#FFC928', '#FFFFFF', '#FF5B5B'][made % 4] }, 6).end();
    else g.at(translate(x, 0, z), scale(1, 0.7, 1)).sphere(8 + rnd() * 12, { color: track.prop === 'cactus' ? '#D9925A' : '#7B63F0', gloss: 0.1 }, 7).end();
  }
  // กองยางด้านนอกโค้ง
  for (let i = 0; i < n; i += 3) {
    const turn = Math.sin(track.points[(i + 10) % n].angle - track.points[(i - 10 + n) % n].angle);
    if (Math.abs(turn) < 0.55) continue;
    const [x, z] = side(i, -Math.sign(turn) * (half + 34));
    if (!clear(x, z, 26)) continue;
    const c = (i / 3) & 1 ? '#F23B3B' : '#FFFFFF';
    for (let k = 0; k < 3; k++) g.at(translate(x, 2.5 + k * 6, z)).torus(6.5, 3.6, { color: k === 1 ? c : '#2A2C4E', gloss: 0.4 }, 14).end();
  }
  // เนินและภูเขารอบสนาม
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2, near = i % 2, d = near ? 1.0 : 1.32, r = near ? 260 + rnd() * 160 : 380 + rnd() * 200;
    g.at(translate(w / 2 + Math.cos(a) * (w / 2 + 780) * d, -60, h / 2 + Math.sin(a) * (h / 2 + 780) * d), scale(1, near ? 0.55 : 0.95, 1));
    if (near) g.sphere(r, { color: theme.hill, gloss: 0 }, 18); else g.cone(r, r * 1.25, { color: theme.hillFar, gloss: 0 }, 9);
    g.end();
  }
  // บอลลูน
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, colors = ['#FF5B5B', '#FFC928', '#9B5CFF', '#17B26A', '#FF8A1F', '#12BFD6', '#FF6FB5'];
    g.at(translate(w / 2 + Math.cos(a) * w * 0.55, 300 + (i % 3) * 80, h / 2 + Math.sin(a) * h * 0.6));
    g.lathe([[8, -62], [24, -40], [44, -8], [48, 14], [38, 38], [18, 52], [0, 56]], { color: colors[i], gloss: 0.6 }, 18);
    g.lathe([[45.5, -8], [49.5, 6], [49.5, 14], [45, 26]], { color: '#FFFFFF', gloss: 0.6 }, 18);
    g.at(translate(0, -82, 0)).box(16, 12, 16, { color: '#8A5230' }).end();
    for (const x of [-6, 6]) for (const z of [-6, 6]) g.at(translate(x, -76, z)).cylinder(0.7, 16, { color: '#5A3820' }, 0.1, 5).end();
    g.end();
  }
  return g;
}

/** รถหันไปทาง +x ความยาวราว 44 หน่วยเท่ากับตัวชนในฟิสิกส์ */
export function kartGeo(skin = '') {
  const mine = { color: '#FFFFFF', tint: true, gloss: 1 }, royal = skin === 'kart-gold', neon = skin === 'kart-neon', tuk = skin === 'kart-tuktuk';
  const g = new Geo(), body = royal ? gold('#F0B53A') : neon ? { color: '#1B1E40', gloss: 1 } : mine, dark = { color: '#23264D', gloss: 0.7 }, white = royal ? { color: '#A3142A', gloss: 1 } : neon ? { color: '#3CF2FF', glow: true } : tuk ? { color: '#FFC928', gloss: 1 } : { color: '#F7F8FF', gloss: 0.7 }, metal = { color: '#B9C3E6', gloss: 1 };
  g.at(translate(0, 7, 0)).box(38, 5, 17, body, 2.2, 3).end();
  g.at(translate(14, 9.5, 0), rotate('z', -0.16)).box(17, 6, 14, body, 2.6, 3).end();
  for (const s of [1, -1]) g.at(translate(-2, 8.5, s * 10.5)).box(15, 6.5, 6, body, 2.6, 3).end();
  g.at(translate(23, 6, 0)).box(4, 3.4, 23, white, 1.5, 2).end();
  g.at(translate(16, 13, 0), rotate('z', -0.16)).box(9, 0.8, 4, white, 0.3, 1).end();
  g.at(translate(-19, 17, 0)).box(7, 1.6, 26, body, 0.7, 2).end();
  for (const s of [1, -1]) { g.at(translate(-19, 17.5, s * 13)).box(8, 6, 1.6, white, 0.6, 1).end(); g.at(translate(-18, 12, s * 7)).box(2, 10, 1.6, dark, 0.5, 1).end(); g.at(translate(-21.5, 8, s * 5), rotate('z', Math.PI / 2)).cylinder(2.1, 7, metal, 0.5, 10).end(); }
  g.at(translate(-9.5, 14, 0), rotate('z', 0.18)).box(3.6, 13, 13, dark, 1.6, 2).end();
  g.at(translate(6.5, 15.5, 0), rotate('z', 1.0)).torus(4, 0.8, dark, 14).end();
  // คนขับ
  const suit = { color: '#F2F4FF', gloss: 0.4 };
  g.at(translate(-4.5, 9, 0)).lathe([[0, 0], [5.4, 1], [6, 5], [5, 10], [3, 13], [0, 13.6]], suit, 14).end();
  for (const s of [1, -1]) { g.at(translate(-3, 18.5, s * 5), rotate('z', -1.95), rotate('x', s * 0.12)).cylinder(1.8, 10, suit, 1.6, 8).end(); g.at(translate(6, 15.3, s * 3.8)).sphere(2.1, { color: '#23264D' }, 8).end(); }
  g.at(translate(-3.5, 28.5, 0));
  g.sphere(8.2, mine, 22);
  g.at(rotate('x', Math.PI / 2)).torus(8.1, 0.9, white, 24).end();
  g.at(translate(1.7, -0.6, 0), scale(1, 0.62, 0.92)).sphere(7.6, { color: '#1B1D3A', gloss: 1 }, 18).end();
  g.end();
  if (tuk) { // หลังคาตุ๊กตุ๊ก
    for (const x of [-17, 11]) for (const s of [1, -1]) g.at(translate(x, 9, s * 9.5)).cylinder(0.8, 34, { color: '#D7DCE6', gloss: 1, finish: 'metal' }, 0.2, 8).end();
    g.at(translate(-3, 44, 0)).box(36, 3, 24, white, 1.4, 3).end().at(translate(-3, 46, 0)).box(30, 2, 19, mine, 0.9, 2).end();
    g.at(translate(14.5, 44.6, 0)).box(2.4, 4, 13, { color: '#FFE9A0', glow: true }, 0.8, 1).end();
    for (const s of [1, -1]) for (let k = 0; k < 6; k++) g.at(translate(-17 + k * 5.6, 41.6, s * 12)).sphere(1.1, { color: k & 1 ? '#FF4F6D' : '#5AF0A0', glow: true }, 7).end();
  }
  if (royal) {
    for (const s of [1, -1]) for (let k = 0; k < 4; k++) { g.at(translate(12 - k * 8, 11, s * 11.5), rotate('y', s > 0 ? 0 : Math.PI)); kranok(g, 9, 1.2, gold('#FFD777')); g.end(); }
    g.at(translate(26, 7, 0), rotate('y', Math.PI / 2)); kranok(g, 17, 2, gold('#FFD777')); g.end();
    g.at(translate(-19, 17, 0)).lathe([[2.4, 0], [3.4, 3], [2.6, 6], [3, 8], [1.4, 13], [1.8, 15], [0.5, 23], [0, 27]], gold(), 14).end();
    around(8, (a) => g.at(translate(-3.5, 34.5, 0), rotate('y', a), translate(6, 0, 0)).cone(1.4, 5, gold(), 7).end());
  }
  if (neon) {
    for (const s of [1, -1]) { g.at(translate(0, 5, s * 14)).box(34, 1, 1, { color: '#FF4BE1', glow: true }, 0.3, 1).end(); g.at(translate(14, 13.4, s * 5), rotate('z', -0.16)).box(15, 0.7, 1, { color: '#3CF2FF', glow: true }, 0.2, 1).end(); g.at(translate(-19, 24, s * 11), rotate('x', s * -0.35)).box(9, 11, 1.2, { color: '#1B1E40', gloss: 1 }, 0.5, 1).at(translate(0, 5.6, 0)).box(9, 0.8, 1.4, { color: '#FF4BE1', glow: true }, 0.3, 1).end().end(); }
  }
  return g;
}
export function wheelGeo() {
  // เพลาอยู่ตามแกน z
  const g = new Geo().at(rotate('x', Math.PI / 2), translate(0, -3, 0)).cylinder(6.2, 6, { color: '#23264D', gloss: 0.5 }, 1.6, 20);
  g.at(translate(0, -0.3, 0)).cylinder(3.6, 6.6, { color: '#E3E9FF', gloss: 1 }, 0.5, 14).end();
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.at(translate(Math.cos(a) * 2.3, -0.5, Math.sin(a) * 2.3)).cylinder(0.7, 7, { color: '#5A5F88' }, 0.1, 6).end(); }
  return g.end();
}
const flameGeo = () => new Geo().at(rotate('z', Math.PI / 2)).cone(3.4, 20, { color: '#FF7A1A', glow: true }, 10).at(translate(0, 0.2, 0)).cone(1.9, 13, { color: '#FFF1A0', glow: true }, 10).end().end();

export class RacingScene {
  private r: Renderer;
  private world: Mesh; private karts = new Map<string, Mesh>(); private wheel: Mesh; private flame: Mesh;
  private yaw: number | null = null;
  private spin = new Map<string, { angle: number; steer: number }>();
  private wide = 0;
  private eye: Vec3 = [0, 60, 0];

  constructor(canvas: HTMLCanvasElement, track: Track) {
    const theme = THEMES[track.prop];
    this.r = new Renderer(canvas, theme.look);
    this.world = this.r.upload(worldGeo(track, theme));
    this.wheel = this.r.upload(wheelGeo());
    this.flame = this.r.upload(flameGeo());
  }
  private kart(skin = '') { let m = this.karts.get(skin); if (!m) this.karts.set(skin, m = this.r.upload(kartGeo(skin))); return m; }
  resize(w: number, h: number) { this.r.resize(w, h, 2.2e6); }

  render(cars: CarPose[], focusId: string, dt: number, t: number) {
    const focus = cars.find((c) => c.id === focusId) ?? cars[0];
    if (!focus) return;
    this.r.adapt(dt);
    this.yaw ??= focus.angle;
    const turn = Math.atan2(Math.sin(focus.angle - this.yaw), Math.cos(focus.angle - this.yaw));
    this.yaw += turn * (1 - Math.exp(-dt / 170));
    this.wide += ((focus.boosting ? 1 : 0) - this.wide) * (1 - Math.exp(-dt / 180));
    const cx = Math.cos(this.yaw), cz = Math.sin(this.yaw), aspect = this.r.width / this.r.height, back = 118 + this.wide * 18;
    this.eye = [focus.x - cx * back, 72, focus.y - cz * back];
    const target: Vec3 = [focus.x + cx * 70, 13, focus.y + cz * 70];
    const fov = (aspect > 1 ? 0.98 : 1.22) + this.wide * 0.12;
    const items: Item[] = [{ mesh: this.world }];
    for (const c of cars) {
      const s = this.spin.get(c.id) ?? { angle: 0, steer: 0 };
      s.angle = (s.angle - (c.speed * dt) / 1000 / 6.2) % (Math.PI * 2);
      s.steer += (c.steer - s.steer) * (1 - Math.exp(-dt / 80));
      this.spin.set(c.id, s);
      const base: Mat4 = chain(translate(c.x, 0, c.y), rotate('y', -c.angle)), tint = rgb(c.color);
      const lean = chain(base, translate(0, Math.sin(t / 45 + c.x) * Math.min(1, c.speed / 200) * 0.25, 0), rotate('x', s.steer * 0.05));
      items.push({ mesh: this.kart(c.skin), model: lean, tint });
      for (const [x, z, front] of [[14.5, 12.5, 1], [14.5, -12.5, 1], [-13.5, 12.5, 0], [-13.5, -12.5, 0]]) {
        items.push({ mesh: this.wheel, model: chain(base, translate(x, front ? 5.6 : 6.2, z), rotate('y', front ? -s.steer * 0.42 : 0), rotate('z', s.angle), scale(front ? 0.9 : 1)) });
      }
      if (c.boosting) for (const z of [5, -5]) items.push({ mesh: this.flame, model: chain(lean, translate(-28, 8, z), scale(1 + Math.sin(t / 22 + z) * 0.35, 1, 1)), shadow: false });
    }
    this.r.draw({
      projection: perspective(fov, aspect, 6, 5200), eye: this.eye, target,
      shadowCenter: [focus.x + cx * 200, 0, focus.y + cz * 200], shadowRadius: 420, items,
    });
  }
  label(x: number, y: number) { return this.r.project([x, 44, y]); }
  dispose() { this.r.dispose(); }
}
