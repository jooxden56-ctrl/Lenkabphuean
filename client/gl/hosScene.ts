import { isKing, legalMoves, sideOf, type HosTheme, type HosView, type Side } from '../../shared/hos.ts';
import { Geo, chain, cross, normalize, perspective, rgb, rotate, scale, sub, translate, type Mat4, type Vec3 } from './geo.ts';
import { BOARDS, MOVERS, PIECES, PROPS, glassCup, pieceGeo } from './hosModels.ts';
import { Renderer, type Item, type Look, type Mesh } from './renderer.ts';
import { clamp, easeOut, seeded } from './sculpt.ts';

/** จอแคบมองจากสูงกว่า จะได้เห็นกระดานใหญ่ */
const PITCH = innerWidth > innerHeight ? 0.8 : 0.98;
const FOV = 0.62;
const TRAY = 5.55;
const LOOKS: Record<HosTheme, { look: Look; mark: string; dust: string; drift: number }> = {
  royal: { mark: '#FFD36B', dust: '#FFD98A', drift: 0.12, look: { scenic: 5, top: '#000000', horizon: '#6A2430', skyLight: '#E8B9A8', groundLight: '#B5613A', fog: [500, 900], sun: [-0.55, 0.85, -0.35] } },
  cafe: { mark: '#7CFFB8', dust: '#FFF1D0', drift: 0.06, look: { scenic: 6, top: '#000000', horizon: '#FFE3BD', skyLight: '#CFE0F2', groundLight: '#B5906A', fog: [500, 900], sun: [0.6, 0.85, -0.3] } },
  himmapan: { mark: '#7CFFF0', dust: '#9CFFE8', drift: 0.22, look: { scenic: 7, top: '#000000', horizon: '#0A3A44', skyLight: '#8FD8E8', groundLight: '#3A7A86', fog: [500, 900], sun: [-0.35, 0.95, 0.3] } },
};

interface Piece { side: Side; king: boolean; cell: number; from: Vec3; to: Vec3; start: number; ms: number; hop: number; crowned: number; takenBy: Side | null }
interface Particle { p: Vec3; v: Vec3; color: Vec3; life: number; max: number; size: number }
export type HosSound = 'slide' | 'land' | 'take' | 'crown' | 'win';

export const cellPoint = (cell: number): Vec3 => [(cell & 7) - 3.5, 0, (cell >> 3) - 3.5];
/** ที่วางตัวที่ถูกกิน เรียงหน้าฝั่งคนที่กินได้ */
const trayPoint = (by: Side, n: number): Vec3 => [(by === 0 ? 1 : -1) * (-3.5 + n), -0.12, (by === 0 ? 1 : -1) * TRAY];

export class HosScene {
  private r: Renderer;
  private kind: HosTheme;
  private board: Mesh; private men: Mesh[]; private kings: Mesh[]; private halo: Mesh; private disc: Mesh; private ring: Mesh; private glass: Mesh | null;
  private props: { mesh: Mesh; x: number; z: number }[];
  private movers: { mesh: Mesh; count: number }[];
  private spark: [Vec3, Vec3];
  private pieces: Piece[] = [];
  private view: HosView | null = null;
  private me: Side | -1 = -1;
  private particles: Particle[] = [];
  private rings: { p: Vec3; start: number; color: Vec3 }[] = [];
  private timers: ReturnType<typeof setTimeout>[] = [];
  private yaw = 0; private pitch = 0.2; private yawTo = 0; private pitchTo = PITCH;
  private zoom = 1.35;
  private frame = 0;
  private last = performance.now();
  private started = performance.now();
  private wonAt = 0;
  private nextBurst = 0;
  private watcher: ResizeObserver;
  private onSound: (s: HosSound) => void;
  selected: number | null = null;
  hover: number | null = null;

  constructor(canvas: HTMLCanvasElement, kind: HosTheme, skins: (string | undefined)[], onSound: (s: HosSound) => void) {
    this.kind = kind;
    this.onSound = onSound;
    const r = this.r = new Renderer(canvas, LOOKS[kind].look), board = new Geo(), set = PIECES[kind]();
    BOARDS[kind](board);
    // รางวางตัวที่ถูกกิน
    if (kind !== 'cafe') for (const s of [1, -1]) board.at(translate(0, -0.3, s * TRAY)).box(8.5, 0.3, 1.02, kind === 'royal' ? { color: '#D99A2E', gloss: 1, finish: 'metal' } : { color: '#5E7F86', gloss: 0.4, finish: 'marble' }, 0.1, 2).end();
    this.board = r.upload(board);
    this.men = ([0, 1] as const).map((s) => r.upload(pieceGeo(set, s, false, skins[s])));
    this.kings = ([0, 1] as const).map((s) => r.upload(pieceGeo(set, s, true, skins[s])));
    this.spark = [rgb(set.spark[0]), rgb(set.spark[1])];
    this.halo = r.upload(new Geo().halo());
    this.disc = r.upload(new Geo().at(rotate('x', -Math.PI / 2)).halo().end());
    this.ring = r.upload(new Geo().torus(1, 0.05, { color: '#FFFFFF', tint: true, glow: true }, 40));
    this.glass = kind === 'cafe' ? r.upload(glassCup()) : null;
    this.props = PROPS[kind].map((p) => { const g = new Geo().at(translate(p.x, 0, p.z)); p.build(g); return { mesh: r.upload(g), x: p.x, z: p.z }; });
    this.movers = MOVERS[kind].map((m) => ({ mesh: r.upload(m.build()), count: m.count }));
    this.watcher = new ResizeObserver(() => r.resize(canvas.clientWidth, canvas.clientHeight, 2.2e6));
    this.watcher.observe(canvas);
    r.resize(canvas.clientWidth, canvas.clientHeight, 2.2e6);
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop);
      const dt = Math.min(100, now - this.last);
      this.last = now;
      r.adapt(dt);
      this.draw(now, dt);
    };
    this.frame = requestAnimationFrame(loop);
  }

  setView(view: HosView, me: number) {
    const old = this.view, now = performance.now(), event = view.last;
    this.view = view;
    this.me = me as Side | -1;
    if (!old) { this.yaw = this.yawTo = me === 1 ? Math.PI : 0; }
    if (!old || !event || event.seq !== (old.last?.seq ?? 0) + 1) {
      if (!old || event?.seq !== old.last?.seq) this.rebuild(view);
    } else {
      const mover = this.pieces.find((p) => p.takenBy === null && p.cell === event.from), victim = event.captured === null ? null : this.pieces.find((p) => p.takenBy === null && p.cell === event.captured);
      if (!mover) return this.rebuild(view);
      const far = Math.abs((event.to >> 3) - (event.from >> 3)), ms = victim ? 430 + far * 50 : 230 + far * 60;
      this.send(mover, cellPoint(event.to), now, ms, victim ? 1.05 : 0.16);
      mover.cell = event.to;
      this.onSound('slide');
      this.later(ms, () => {
        const p = cellPoint(event.to);
        this.rings.push({ p: [p[0], 0.05, p[2]], start: performance.now(), color: this.spark[event.by] });
        this.burst([p[0], 0.12, p[2]], victim ? 16 : 7, victim ? 1.7 : 0.8, this.spark[event.by]);
        this.onSound('land');
        if (event.promoted) {
          mover.king = true;
          mover.crowned = performance.now();
          this.burst([p[0], 0.5, p[2]], 46, 2.6, rgb('#FFD36B'));
          this.onSound('crown');
        }
      });
      if (victim) {
        const nth = this.pieces.filter((p) => p.takenBy === event.by).length;
        victim.takenBy = event.by;
        victim.cell = -1;
        this.later(ms * 0.62, () => {
          this.burst([...victim.to], 22, 2, this.spark[1 - event.by]);
          this.onSound('take');
          this.send(victim, trayPoint(event.by, nth), performance.now(), 780, 2.4);
        });
      }
    }
    if (view.phase !== 'play' && old?.phase === 'play' && view.winner !== null) this.wonAt = now + 900;
  }
  private later(ms: number, run: () => void) { this.timers.push(setTimeout(run, ms)); }
  private send(p: Piece, to: Vec3, now: number, ms: number, hop: number) { Object.assign(p, { from: this.where(p, now), to, start: now, ms, hop }); }
  private rebuild(view: HosView) {
    this.timers.forEach(clearTimeout);
    const still = { start: 0, ms: 1, hop: 0, crowned: 0 };
    this.pieces = view.board.flatMap((c, cell): Piece[] => (c ? [{ side: sideOf(c)!, king: isKing(c), cell, from: cellPoint(cell), to: cellPoint(cell), takenBy: null, ...still }] : []));
    view.players.forEach((p, by) => { for (let n = 0; n < p.taken; n++) { const at = trayPoint(by as Side, n); this.pieces.push({ side: (1 - by) as Side, king: false, cell: -1, from: at, to: at, takenBy: by as Side, ...still }); } });
  }
  private where(p: Piece, now: number): Vec3 {
    const k = clamp((now - p.start) / p.ms), e = k * k * (3 - 2 * k);
    return [p.from[0] + (p.to[0] - p.from[0]) * e, p.from[1] + (p.to[1] - p.from[1]) * e + Math.sin(k * Math.PI) * p.hop, p.from[2] + (p.to[2] - p.from[2]) * e];
  }
  private burst(p: Vec3, n: number, power: number, color: Vec3) {
    for (let i = 0; i < n && this.particles.length < 160; i++) {
      const a = Math.random() * 6.28, k = power * (0.35 + Math.random()), life = 450 + Math.random() * 650;
      this.particles.push({ p: [...p], v: [Math.cos(a) * k, 0.8 + Math.random() * power * 1.3, Math.sin(a) * k], color: i % 4 ? color : [1, 0.95, 0.8], life, max: life, size: 0.08 + Math.random() * 0.13 });
    }
  }

  orbit(dx: number, dy: number) {
    const home = this.me === 1 ? Math.PI : 0;
    this.yawTo = clamp(this.yawTo - dx * 0.006, home - 1.3, home + 1.3);
    this.pitchTo = clamp(this.pitchTo + dy * 0.005, 0.3, 1.45);
  }
  resetCamera() { this.yawTo = this.me === 1 ? Math.PI : 0; this.pitchTo = PITCH; }

  /** ช่องใกล้นิ้วที่สุดจากรายการที่เลือกได้ */
  pick(x: number, y: number, cells: number[]): number | null {
    let best: number | null = null, score = 1;
    for (const cell of cells) {
      const [px, , pz] = cellPoint(cell), at = this.r.project([px, 0.12, pz]);
      if (!at) continue;
      const reach = Math.max(22, (this.r.height / at.depth) * 1.05), s = Math.hypot(at.x - x, at.y - y) / reach;
      if (s < score) { score = s; best = cell; }
    }
    return best;
  }

  private billboard(p: Vec3, size: number, eye: Vec3): Mat4 {
    const f = normalize(sub(eye, p)), r = normalize(cross([0, 1, 0], f)), u = cross(f, r);
    return new Float32Array([r[0] * size, r[1] * size, r[2] * size, 0, u[0] * size, u[1] * size, u[2] * size, 0, f[0], f[1], f[2], 0, p[0], p[1], p[2], 1]);
  }

  private draw(now: number, dt: number) {
    const v = this.view, t = (now - this.started) / 1000, s = dt / 1000, aspect = this.r.width / this.r.height, theme = LOOKS[this.kind];
    if (!v || !this.r.width) return;
    const won = this.wonAt && now > this.wonAt ? (now - this.wonAt) / 1000 : 0, ease = 1 - Math.exp(-dt / 140);
    if (won) { this.yawTo += s * 0.22; this.pitchTo += (0.4 - this.pitchTo) * ease * 0.4; }
    this.yaw += (this.yawTo + Math.sin(t * 0.3) * 0.02 - this.yaw) * ease;
    // เปิดเกมด้วยมุมต่ำให้เห็นฉาก แล้วค่อยลอยขึ้นมองกระดาน
    this.pitch += (this.pitchTo - this.pitch) * (t < 3 ? 1 - Math.exp(-dt / 620) : ease);
    this.zoom += (1 - this.zoom) * (1 - Math.exp(-dt / 420));

    // ถอยกล้องให้เห็นขอบกระดานครบทั้งจอกว้างและจอแคบ
    const half = Math.tan(FOV / 2), dist = Math.max(5.35 / (half * aspect) + 3.4, (4.6 * Math.sin(this.pitch) + 1.5) / half + 2.6) * this.zoom;
    // มุมต่ำเงยกล้องขึ้นให้เห็นขอบฟ้า
    const target: Vec3 = [0, -0.35 + Math.max(0, 0.6 - this.pitch) * 9, 0], eye: Vec3 = [Math.sin(this.yaw) * Math.cos(this.pitch) * dist, Math.sin(this.pitch) * dist, Math.cos(this.yaw) * Math.cos(this.pitch) * dist];
    const forward = normalize(sub(target, eye)), items: Item[] = [{ mesh: this.board }];
    const veil = (x: number, y: number, z: number) => clamp(((x - eye[0]) * forward[0] + (y - eye[1]) * forward[1] + (z - eye[2]) * forward[2] - (dist - 6.5)) / 3);
    const mark = rgb(theme.mark), add = (mesh: Mesh, model: Mat4, tint: Vec3, alpha: number) => items.push({ mesh, model, tint, alpha, glow: true });

    for (const p of this.props) {
      const near = Math.hypot(p.x, p.z) < 9, alpha = near ? 1 : veil(p.x, 0, p.z);
      if (alpha > 0.02) items.push({ mesh: p.mesh, alpha, shadow: near });
    }
    this.ambient(items, t, eye, veil);

    if (v.last && v.phase === 'play') for (const c of [v.last.from, v.last.to]) { const [x, , z] = cellPoint(c); add(this.disc, chain(translate(x, 0.025, z), scale(0.62)), mark, 0.42); }
    const mine = v.phase === 'play' && v.turn === this.me, moves = mine ? legalMoves(v.board, v.turn, v.chain) : [], movable = new Set(moves.map((m) => m.from)), must = moves.some((m) => m.captured !== null);
    for (const c of movable) {
      const [x, , z] = cellPoint(c), on = this.selected === c || this.hover === c;
      add(this.ring, chain(translate(x, 0.05, z), scale(0.478, 0.6, 0.478)), must ? rgb('#FF7A3D') : mark, on ? 1 : (must ? 0.8 : 0.55) + Math.sin(now / 260) * 0.12);
    }
    for (const m of moves) if (m.from === this.selected) {
      const [x, , z] = cellPoint(m.to), beat = 1 + Math.sin(now / 190) * 0.1;
      add(this.disc, chain(translate(x, 0.03, z), scale(0.5 * beat)), mark, this.hover === m.to ? 1.5 : 1);
      add(this.ring, chain(translate(x, 0.06, z), scale(0.2 * beat, 0.6, 0.2 * beat)), mark, 0.95);
      if (m.captured !== null) { const [cx, , cz] = cellPoint(m.captured); add(this.disc, chain(translate(cx, 0.03, cz), scale(0.75)), rgb('#FF3B3B'), 1); }
    }

    for (const p of this.pieces) {
      const [x, y, z] = this.where(p, now), moving = now - p.start < p.ms, picked = p.cell >= 0 && p.cell === this.selected && !moving;
      const crown = p.crowned ? clamp((now - p.crowned) / 700) : 1, cheer = won && p.takenBy === null && p.side === v.winner ? Math.abs(Math.sin(now / 260 + p.cell)) * 0.26 * clamp(won) : 0;
      const land = now - p.start - p.ms, squash = land > 0 && land < 170 ? Math.sin((land / 170) * Math.PI) * 0.1 * Math.min(1, p.hop) : 0;
      // เบี้ยหันลายเข้าหาเจ้าของ ฮอสหันหน้าไปทางคู่แข่ง
      const face = p.side === 0 ? Math.PI / 2 : -Math.PI / 2, size = p.takenBy === null ? 1.02 : 0.86;
      const model = chain(translate(x, y + (picked ? 0.2 + Math.sin(now / 240) * 0.035 : 0) + cheer, z), rotate('y', face + (crown < 1 ? (1 - easeOut(crown)) * 9 : 0) + (moving && p.takenBy !== null ? ((now - p.start) / p.ms) * 6.28 : 0)), scale(size * (1 + squash), size * (1 - squash) * (crown < 1 ? 0.25 + easeOut(crown) * 0.75 : 1), size * (1 + squash)));
      items.push({ mesh: (p.king ? this.kings : this.men)[p.side], model });
      if (p.king && p.takenBy === null) add(this.halo, this.billboard([x, y + 0.55, z], 0.95, eye), this.spark[p.side], 0.2 + Math.sin(t * 2 + p.cell) * 0.05);
      if (crown < 1) add(this.halo, this.billboard([x, y + 0.6, z], 2.6, eye), rgb('#FFD36B'), (1 - crown) * 0.9);
    }

    this.rings = this.rings.filter((r) => now - r.start < 520);
    for (const r of this.rings) { const k = easeOut((now - r.start) / 520); add(this.ring, chain(translate(...r.p), scale(0.3 + k * 0.55, 0.6, 0.3 + k * 0.55)), r.color, (1 - k) * 0.9); }
    if (won) {
      if (!this.nextBurst) this.onSound('win');
      if (now > this.nextBurst) { this.nextBurst = now + 380; const a = Math.random() * 6.28; this.burst([Math.cos(a) * 4.6, 1 + Math.random() * 1.6, Math.sin(a) * 4.6], 24, 2.6, this.spark[v.winner!]); }
    }
    this.particles = this.particles.filter((p) => (p.life -= dt) > 0);
    for (const p of this.particles) {
      p.v[1] -= 4.2 * s;
      const drag = Math.exp(-s * 1.3);
      for (let i = 0; i < 3; i++) { p.v[i] *= drag; p.p[i] += p.v[i] * s; }
      add(this.halo, this.billboard(p.p, p.size * (0.5 + p.life / p.max), eye), p.color, Math.min(1, (p.life / p.max) * 1.6));
    }
    this.r.draw({ projection: perspective(FOV, aspect, 0.5, 500), eye, target, shadowCenter: [0, 0, 0], shadowRadius: 9.5, items, time: t });
  }

  private ambient(items: Item[], t: number, eye: Vec3, veil: (x: number, y: number, z: number) => number) {
    const theme = LOOKS[this.kind], rnd = seeded(55), dust = rgb(theme.dust);
    for (let i = 0; i < 30; i++) {
      const a = rnd() * 6.28, d = 3 + rnd() * 9, y = ((rnd() * 9 + t * theme.drift * (0.5 + rnd())) % 9) - 1.2, w = Math.sin(t * (0.3 + rnd() * 0.5) + i) * 0.6;
      items.push({ mesh: this.halo, model: this.billboard([Math.cos(a) * d + w, y, Math.sin(a) * d - w], this.kind === 'himmapan' ? 0.1 + rnd() * 0.12 : 0.05 + rnd() * 0.06, eye), tint: dust, alpha: (0.3 + rnd() * 0.5) * (0.6 + 0.4 * Math.sin(t * 2 + i * 1.7)), glow: true });
    }
    if (this.glass) for (const [x, z] of [[6.35, -2.1], [-6.35, 2.1]]) items.push({ mesh: this.glass, model: translate(x, -0.38, z), alpha: 0.15, shadow: false });
    // ไอร้อนจากกาแฟและกาน้ำ
    if (this.kind === 'cafe') for (const [x, y, z] of [[6.55, 0.5, 2.2], [2.35, 1.3, -7.1]]) for (let k = 0; k < 7; k++) {
      const f = (t * 0.28 + k / 7) % 1;
      items.push({ mesh: this.halo, model: this.billboard([x + Math.sin(t * 0.9 + k * 2 + f * 4) * 0.16 * (1 + f), y + f * 1.7, z], 0.32 + f * 0.6, eye), tint: [1, 0.96, 0.9], alpha: Math.sin(f * Math.PI) * 0.06, glow: true });
    }
    this.movers.forEach(({ mesh, count }, kind) => {
      const q = seeded(90 + kind * 17);
      for (let i = 0; i < count; i++) {
        const a = q() * 6.28, b = q(), c = q(), e = q();
        let model: Mat4;
        if (this.kind === 'royal') { const y = 7 - ((c * 11 + t * (0.45 + e * 0.35)) % 11); model = chain(translate(Math.cos(a) * (5.5 + b * 6) + Math.sin(t * 0.8 + i) * 0.7, y, Math.sin(a) * (5.5 + b * 6)), rotate('x', t * (0.7 + e) + i), rotate('z', t * 0.6 + i), scale(1.3)); }
        else if (kind === 0) { const w = a + t * (0.12 + e * 0.14); model = chain(translate(Math.cos(w) * (5.6 + b * 3), 0.8 + c * 2.6 + Math.sin(t * 1.3 + i) * 0.4, Math.sin(w) * (5.6 + b * 3)), rotate('y', -w - Math.PI / 2), scale(0.75, 1, Math.abs(Math.sin(t * 7 + i * 2)) * 0.75 + 0.12)); }
        else if (kind === 1) model = chain(translate(Math.cos(a) * (8.5 + b * 9), -6.45 + Math.sin(t + i) * 0.05, Math.sin(a) * (8.5 + b * 9)), rotate('y', i + t * 0.05), scale(1.3 + e));
        else model = chain(translate(Math.cos(a) * (19 + b * 9), -1 + c * 7 + Math.sin(t * 0.4 + i) * 0.5, Math.sin(a) * (19 + b * 9)), rotate('y', t * 0.05 + i), scale(0.9 + e * 1.2));
        const alpha = model[13] < -5 ? 1 : veil(model[12], model[13], model[14]);
        if (alpha > 0.02) items.push({ mesh, model, alpha, shadow: false });
      }
    });
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.timers.forEach(clearTimeout);
    this.watcher.disconnect();
    this.r.dispose();
  }
}
