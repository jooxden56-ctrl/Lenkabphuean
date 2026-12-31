import { boardGeometry, CELLS_PER_ARM, isSafeCell, ringSize, START_CELL, type Point } from '../../shared/ludo.ts';
import { Geo, chain, perspective, rgb, rotate, scale, translate, type Mat4, type Vec3 } from './geo.ts';
import { Renderer, type Item, type Mesh } from './renderer.ts';

export interface PawnState { key: string; point: Point; color: string; canMove: boolean; small: boolean }
interface Pawn { from: Point; to: Point; start: number; duration: number; hop: number; color: Vec3; size: number; canMove: boolean }

const ROLL_MS = 850;
/** หมุนให้แต้มที่ออกหงายขึ้น หน้าตรงข้ามรวมกันได้ 7 */
export const FACE_UP: Record<number, Mat4> = {
  1: rotate('x', 0), 6: rotate('x', Math.PI), 2: rotate('x', Math.PI / 2), 5: rotate('x', -Math.PI / 2), 3: rotate('z', Math.PI / 2), 4: rotate('z', -Math.PI / 2),
};
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

function pawnGeo() {
  const p = { color: '#FFFFFF', tint: true, gloss: 0.95 };
  const ball = Array.from({ length: 9 }, (_, i): [number, number] => { const a = -0.95 + (i / 8) * (Math.PI / 2 + 0.95); return [Math.cos(a) * 0.2, 0.83 + Math.sin(a) * 0.2]; });
  return new Geo().lathe([[0, 0], [0.33, 0], [0.36, 0.03], [0.36, 0.09], [0.31, 0.14], [0.24, 0.19], [0.17, 0.32], [0.125, 0.48], [0.115, 0.57], [0.18, 0.6], [0.18, 0.645], ...ball], p, 28);
}
export function diceGeo() {
  const g = new Geo().box(1, 1, 1, { color: '#FFFFFF', gloss: 1 }, 0.2, 5);
  for (const [face, spots] of Object.entries(PIPS)) {
    const up = FACE_UP[Number(face)];
    // ย้ายจากหน้าบนไปยังหน้าของตัวเอง ด้วยเมทริกซ์ผกผันของการหงายหน้า
    const inverse = new Float32Array([up[0], up[4], up[8], 0, up[1], up[5], up[9], 0, up[2], up[6], up[10], 0, 0, 0, 0, 1]);
    for (const [x, z] of spots) g.at(inverse, translate(x * 0.25, 0.497, z * 0.25), scale(1, 0.12, 1)).sphere(face === '1' ? 0.14 : 0.095, { color: face === '1' ? '#F2323C' : '#1B1650', gloss: 0.8 }, 14).end();
  }
  return g;
}

function boardGeo(arms: number, color: (arm: number) => string, active: (arm: number) => boolean, tokens: number) {
  const g = boardGeometry(arms), geo = new Geo(), white = { color: '#F7F9FF', gloss: 0.5 }, base = { color: '#E3E9FF', gloss: 0.5 };
  const angle = (arm: number) => -g.angleOf(arm);
  if (arms === 4) {
    geo.at(translate(0, -0.32, 0)).box(15.9, 0.6, 15.9, { color: '#5B3FE0', gloss: 0.7 }, 0.25, 4).end();
    geo.at(translate(0, -0.17, 0)).box(15.3, 0.4, 15.3, base, 0.12, 3).end();
  } else {
    const R = g.radius;
    geo.at(translate(0, -0.62, 0)).cylinder(R + 0.35, 0.58, { color: '#5B3FE0', gloss: 0.7 }, 0.2, 72).end();
    geo.at(translate(0, -0.4, 0)).cylinder(R + 0.02, 0.43, base, 0.1, 72).end();
  }
  for (let arm = 0; arm < arms; arm++) {
    const c = g.yardCenter(arm), paint = { color: active(arm) ? color(arm) : '#AEBBE6', gloss: 0.8 };
    if (arms === 4) {
      geo.at(translate(c.x, 0.1, c.y)).box(5.85, 0.26, 5.85, paint, 0.16, 4).end();
      geo.at(translate(c.x, 0.2, c.y)).box(4, 0.14, 4, white, 0.12, 3).end();
    } else {
      geo.at(translate(c.x, 0, c.y)).cylinder(g.yardRadius, 0.23, paint, 0.12, 40).end();
      geo.at(translate(c.x, 0.1, c.y)).cylinder(g.yardRadius * 0.82, 0.16, white, 0.08, 40).end();
    }
    if (active(arm)) for (let i = 0; i < tokens; i++) { const p = g.yardPoint(arm, i, tokens); geo.at(translate(p.x, 0.25, p.y)).cylinder(0.46, 0.05, paint, 0.03, 24).end(); }
    for (let i = 0; i < 5; i++) { const p = g.homePoint(arm, i); geo.at(translate(p.x, 0.06, p.y), rotate('y', angle(arm))).box(0.93, 0.14, 0.93, paint, 0.06, 2).end(); }
    const R = g.apothem / Math.cos(Math.PI / arms), a = g.angleOf(arm), h = Math.PI / arms;
    geo.flat([[0, 0], [Math.cos(a - h) * R, Math.sin(a - h) * R], [Math.cos(a + h) * R, Math.sin(a + h) * R]], 0.12, paint);
  }
  for (let cell = 0; cell < ringSize(arms); cell++) {
    const p = g.ringPoint(cell), arm = Math.floor(cell / CELLS_PER_ARM), start = cell % CELLS_PER_ARM === START_CELL;
    geo.at(translate(p.x, 0.06, p.y), rotate('y', angle(arm))).box(0.93, 0.14, 0.93, start ? { color: active(arm) ? color(arm) : '#AEBBE6', gloss: 0.8 } : white, 0.06, 2).end();
    if (isSafeCell(cell)) geo.at(translate(p.x, 0, p.y)).star(0.33, 0.14, { color: start ? '#FFFFFF' : '#FFB81C', gloss: 0.6 }).end();
  }
  return geo;
}

export class LudoScene {
  private r: Renderer;
  private board!: Mesh;
  private pawn: Mesh;
  private dice: Mesh;
  private ring: Mesh;
  private pawns = new Map<string, Pawn>();
  private rotation = 0;
  private arms = 4;
  private boardKey = '';
  private roll = { value: 0, start: -1e9 };
  private frame = 0;
  private dirty = true;
  private watcher: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, onLayout: () => void) {
    this.r = new Renderer(canvas, { top: '#3E6BFF', horizon: '#8FA4FF', skyLight: '#B9C6FF', groundLight: '#7A6BD8', fog: [900, 1000], sun: [-0.45, 1, 0.35] }, { sky: false });
    this.pawn = this.r.upload(pawnGeo());
    this.dice = this.r.upload(diceGeo());
    this.ring = this.r.upload(new Geo().torus(0.5, 0.055, { color: '#FFFFFF', glow: true }));
    this.watcher = new ResizeObserver(() => {
      this.r.resize(canvas.clientWidth, canvas.clientHeight, 2.6e6);
      this.dirty = true;
      this.render(performance.now());
      onLayout();
    });
    this.watcher.observe(canvas);
    const loop = (t: number) => {
      this.frame = requestAnimationFrame(loop);
      if (this.dirty || this.moving(t)) this.render(t);
    };
    this.frame = requestAnimationFrame(loop);
  }

  setBoard(arms: number, rotation: number, colors: (string | null)[], tokens: number) {
    const key = `${arms}|${rotation}|${colors.join()}|${tokens}`;
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.arms = arms;
    this.rotation = rotation;
    this.board = this.r.upload(boardGeo(arms, (a) => colors[a]!, (a) => !!colors[a], tokens));
    this.dirty = true;
  }

  setPawns(list: PawnState[]) {
    const now = performance.now(), seen = new Set<string>();
    for (const s of list) {
      seen.add(s.key);
      const old = this.pawns.get(s.key), look = { color: rgb(s.color), size: s.small ? 0.8 : 1, canMove: s.canMove };
      if (!old) { this.pawns.set(s.key, { from: s.point, to: s.point, start: 0, duration: 1, hop: 0, ...look }); continue; }
      const far = Math.hypot(old.to.x - s.point.x, old.to.y - s.point.y);
      if (far > 0.01) Object.assign(old, { from: this.where(old, now), to: s.point, start: now, duration: far > 2 ? 520 : 125, hop: far > 2 ? 2.6 : far > 0.6 ? 0.42 : 0.05 });
      Object.assign(old, look);
    }
    for (const k of this.pawns.keys()) if (!seen.has(k)) this.pawns.delete(k);
    this.dirty = true;
  }

  setDice(value: number | null, animate: boolean) {
    if (value === null) return;
    this.roll = { value, start: animate ? performance.now() : -1e9 };
    this.dirty = true;
  }

  private progress(p: Pawn, t: number) { return Math.max(0, Math.min(1, (t - p.start) / p.duration)); }
  private where(p: Pawn, t: number): Point { const k = this.progress(p, t); return { x: p.from.x + (p.to.x - p.from.x) * k, y: p.from.y + (p.to.y - p.from.y) * k }; }
  private moving(t: number) {
    return t - this.roll.start < ROLL_MS + 50 || [...this.pawns.values()].some((p) => p.canMove || t - p.start < p.duration + 50);
  }
  private spin({ x, y }: Point): Point { const c = Math.cos(this.rotation), s = Math.sin(this.rotation); return { x: x * c - y * s, y: x * s + y * c }; }

  /** พิกัดบนกระดาน (ก่อนหมุน) เป็นพิกเซลในกรอบภาพ */
  project(point: Point, height: number) { const p = this.spin(point); return this.r.project([p.x, height, p.y]); }

  private diceModel(t: number): Mat4 {
    const k = Math.min(1, (t - this.roll.start) / ROLL_MS), left = (1 - k) ** 2, size = this.arms === 4 ? 1.05 : 1.5;
    const bounce = k < 1 ? Math.abs(Math.cos(k * Math.PI * 2.5)) * left * 5 : 0;
    return chain(translate(left * 5, 0.12 + size / 2 + bounce, left * 4), rotate('y', 0.5 + left * 9), rotate('x', left * 14), rotate('z', left * 11), scale(size), FACE_UP[this.roll.value]);
  }

  private render(t: number) {
    if (!this.board) return;
    this.dirty = false;
    const R = boardGeometry(this.arms).radius + 0.5, aspect = this.r.width / this.r.height, projection = perspective(0.5, aspect, 1, 400);
    const edge = this.arms === 4 ? 8 * Math.SQRT2 : R, corner = this.arms === 4 ? Math.PI / 4 : 0;
    // จอแนวตั้งมองจากมุมสูงขึ้น กระดานจะได้ใหญ่ที่สุด
    const lean = aspect < 0.9 ? 0.4 : 0.6;
    const view = (d: number) => ({ eye: [0, d * Math.cos(lean), d * Math.sin(lean)] as Vec3, target: [0, 0, edge * 0.045] as Vec3 });
    // ถอยกล้องเท่าที่พอให้เห็นกระดานครบทุกสัดส่วนจอ
    let lo = edge, hi = edge * 14;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2, { eye, target } = view(mid);
      const f = Math.hypot(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]), fy = (target[1] - eye[1]) / f, fz = (target[2] - eye[2]) / f;
      const fits = Array.from({ length: 24 }, (_, j) => corner + (j / 24) * Math.PI * 2).every((a) => {
        const x = Math.cos(a) * edge, z = Math.sin(a) * edge;
        const cx = this.arms === 4 ? Math.max(-8, Math.min(8, x)) : x, cz = this.arms === 4 ? Math.max(-8, Math.min(8, z)) : z;
        const dy = 0.4 - eye[1], dz = cz - eye[2], depth = dy * fy + dz * fz, up = dy * -fz + dz * fy;
        return depth > 0 && Math.abs(cx * projection[0] / depth) < 0.97 && Math.abs(up * projection[5] / depth) < 0.93;
      });
      if (fits) hi = mid; else lo = mid;
    }
    const { eye, target } = view(hi), items: Item[] = [{ mesh: this.board, model: rotate('y', -this.rotation) }];
    for (const p of this.pawns.values()) {
      const k = this.progress(p, t), at = this.spin(this.where(p, t)), hop = Math.sin(k * Math.PI) * p.hop, idle = p.canMove ? Math.abs(Math.sin(t / 230)) * 0.22 : 0;
      items.push({ mesh: this.pawn, model: chain(translate(at.x, 0.14 + hop + idle, at.y), scale(1.5 * p.size)), tint: p.color });
      if (p.canMove) items.push({ mesh: this.ring, model: chain(translate(at.x, 0.2, at.y), scale(1.25 + Math.sin(t / 160) * 0.07)), shadow: false });
    }
    if (this.roll.value) items.push({ mesh: this.dice, model: this.diceModel(t) });
    this.r.draw({ projection, eye, target, shadowCenter: [0, 0, 0], shadowRadius: edge * 1.05, items });
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.watcher.disconnect();
    this.r.dispose();
  }
}
