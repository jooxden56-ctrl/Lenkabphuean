import { DT, random, type SoloGame, type SoloState } from './core.ts';

export const FRUITS = ['มะยม', 'ลำไย', 'ลิ้นจี่', 'มังคุด', 'เงาะ', 'ส้ม', 'แก้วมังกร', 'ทับทิม', 'มะพร้าว', 'แตงโม', 'ทุเรียน'];
export const RADII = [0.27, 0.36, 0.47, 0.58, 0.71, 0.85, 1, 1.17, 1.36, 1.57, 1.82];
/** ครึ่งความกว้างของโถ เส้นล้น และความสูงที่ปล่อย */
export const HALF = 3.25, LINE = 8, DROP_Y = 9.3;
/** การกด: 0–1000 คือตำแหน่งที่ปล่อย จากซ้ายไปขวา, SHAKE คือเขย่าโถ */
export const SHAKE = 2000;
export const COOLDOWN = 32;
const SUBSTEPS = 4, H = DT / SUBSTEPS, AUTO_DROP = 60 * 25, GRAVITY = 30, FRICTION = 0.35;

export interface Ball { id: number; kind: number; r: number; x: number; y: number; px: number; py: number; vx: number; vy: number; a: number; w: number; /** ตำแหน่งก่อนก้าวล่าสุด ใช้วาดให้ลื่น */ ox: number; oy: number; oa: number; age: number; over: number }
export interface FruitState extends SoloState { balls: Ball[]; now: number; next: number; wait: number; idle: number; ids: number; chain: number; chainLeft: number; bestChain: number; biggest: number; shakes: number }

const pick = (s: FruitState) => { const r = random(s); return r < 0.3 ? 0 : r < 0.56 ? 1 : r < 0.78 ? 2 : r < 0.92 ? 3 : 4; };
export const dropX = (code: number, kind: number) => { const room = HALF - RADII[kind] - 0.02; return -room + (Math.max(0, Math.min(1000, code)) / 1000) * room * 2; };
function add(s: FruitState, kind: number, x: number, y: number, r = RADII[kind]): Ball {
  const b: Ball = { id: ++s.ids, kind, r, x, y, px: x, py: y, vx: 0, vy: 0, a: 0, w: 0, ox: x, oy: y, oa: 0, age: 0, over: 0 };
  s.balls.push(b);
  return b;
}

/** ดันออกจากกันและลดการลื่นไถล โดย b เป็น null เมื่อชนผนัง (nx, ny) ชี้เข้าหา a */
function contact(a: Ball, b: Ball | null, nx: number, ny: number, depth: number, rub: number[]) {
  const ia = 1 / (a.r * a.r), ib = b ? 1 / (b.r * b.r) : 0, push = depth / (ia + ib);
  a.x += nx * push * ia; a.y += ny * push * ia;
  if (b) { b.x -= nx * push * ib; b.y -= ny * push * ib; }
  rub.push(nx, ny, push);
}
function rubOff(a: Ball, b: Ball | null, nx: number, ny: number, push: number) {
  const ia = 1 / (a.r * a.r), ib = b ? 1 / (b.r * b.r) : 0, tx = -ny, ty = nx;
  const slip = (a.vx - (b ? b.vx : 0)) * tx + (a.vy - (b ? b.vy : 0)) * ty - a.w * a.r - (b ? b.w * b.r : 0);
  const most = (FRICTION * push) / H, j = Math.max(-most, Math.min(most, -slip / (3 * (ia + ib))));
  a.vx += j * ia * tx; a.vy += j * ia * ty; a.w -= (2 * j * ia) / a.r;
  if (b) { b.vx -= j * ib * tx; b.vy -= j * ib * ty; b.w -= (2 * j * ib) / b.r; }
}

function physics(s: FruitState) {
  const balls = s.balls, pairs: Ball[] = [];
  for (let i = 0; i < balls.length; i++) for (let k = i + 1; k < balls.length; k++) {
    const a = balls[i], b = balls[k], dx = a.x - b.x, dy = a.y - b.y, reach = a.r + b.r + 0.5;
    if (dx * dx + dy * dy < reach * reach) pairs.push(a, b);
  }
  for (let step = 0; step < SUBSTEPS; step++) {
    for (const b of balls) { b.vy -= GRAVITY * H; b.px = b.x; b.py = b.y; b.x += b.vx * H; b.y += b.vy * H; b.a += b.w * H; }
    const touching: (Ball | null)[] = [], rub: number[] = [];
    for (let i = 0; i < pairs.length; i += 2) {
      const a = pairs[i], b = pairs[i + 1], dx = a.x - b.x, dy = a.y - b.y, sum = a.r + b.r, dd = dx * dx + dy * dy;
      if (dd >= sum * sum) continue;
      const d = Math.sqrt(dd) || 1e-6;
      contact(a, b, dx / d, dy / d, sum - d, rub);
      touching.push(a, b);
    }
    for (const b of balls) {
      if (b.y < b.r) { contact(b, null, 0, 1, b.r - b.y, rub); touching.push(b, null); }
      if (b.x < b.r - HALF) { contact(b, null, 1, 0, b.r - HALF - b.x, rub); touching.push(b, null); }
      if (b.x > HALF - b.r) { contact(b, null, -1, 0, b.x - HALF + b.r, rub); touching.push(b, null); }
    }
    for (const b of balls) {
      b.vx = ((b.x - b.px) / H) * 0.9985; b.vy = (b.y - b.py) / H; b.w *= 0.998;
      const v = b.vx * b.vx + b.vy * b.vy;
      if (v > 400) { const k = 20 / Math.sqrt(v); b.vx *= k; b.vy *= k; }
    }
    for (let i = 0; i < touching.length; i += 2) rubOff(touching[i]!, touching[i + 1], rub[(i / 2) * 3], rub[(i / 2) * 3 + 1], rub[(i / 2) * 3 + 2]);
  }
}

function merge(s: FruitState) {
  const gone = new Set<Ball>(), born: [number, number, number, number, number][] = [];
  for (let i = 0; i < s.balls.length; i++) for (let k = i + 1; k < s.balls.length; k++) {
    const a = s.balls[i], b = s.balls[k];
    if (a.kind !== b.kind || gone.has(a) || gone.has(b)) continue;
    const dx = a.x - b.x, dy = a.y - b.y, reach = a.r + b.r + 0.03;
    if (dx * dx + dy * dy > reach * reach) continue;
    gone.add(a); gone.add(b);
    born.push([a.kind + 1, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.vx + b.vx) / 2, (a.vy + b.vy) / 2]);
  }
  if (!gone.size) return;
  s.balls = s.balls.filter((b) => !gone.has(b));
  for (const [kind, x, y, vx, vy] of born) {
    s.chain = s.chainLeft > 0 ? s.chain + 1 : 1;
    s.chainLeft = 30;
    s.bestChain = Math.max(s.bestChain, s.chain);
    // ทุเรียนสองลูกรวมกันแล้วระเบิดหายไป ได้แต้มก้อนใหญ่
    s.score += (kind === FRUITS.length ? 200 : (kind * (kind + 1)) / 2) * Math.min(s.chain, 4);
    s.events.push({ type: 'merge', x, y, z: kind, n: s.chain });
    if (kind === FRUITS.length) continue;
    if (kind > s.biggest) {
      s.biggest = kind;
      s.events.push({ type: 'first', n: kind });
      if (kind >= 6 && kind % 2 === 0) s.shakes++;
    }
    // เริ่มเล็กแล้วพองขึ้น เพื่อนข้าง ๆ จะได้ไม่กระเด็น
    const b = add(s, kind, x, y, RADII[kind] * 0.72);
    b.vx = vx; b.vy = vy; b.age = 30;
  }
}

export const fruit: SoloGame<FruitState> = {
  create(seed) {
    const s: FruitState = { t: 0, rng: seed, score: 0, over: null, events: [], balls: [], now: 0, next: 0, wait: 0, idle: 0, ids: 0, chain: 0, chainLeft: 0, bestChain: 0, biggest: 4, shakes: 1 };
    s.now = pick(s); s.next = pick(s);
    return s;
  },
  act(s, code) {
    if (code === SHAKE) {
      if (!s.shakes || !s.balls.length) return;
      s.shakes--;
      for (const b of s.balls) { b.vx += (random(s) - 0.5) * 14; b.vy += 5 + random(s) * 5; }
      s.events.push({ type: 'shake' });
      return;
    }
    if (s.wait > 0) return;
    const x = dropX(code, s.now), b = add(s, s.now, x, DROP_Y);
    b.vy = -3;
    s.events.push({ type: 'drop', x, n: s.now });
    s.now = s.next; s.next = pick(s); s.wait = COOLDOWN; s.idle = 0;
  },
  step(s) {
    s.t++;
    if (s.wait > 0) s.wait--;
    if (s.chainLeft > 0) s.chainLeft--;
    if (++s.idle >= AUTO_DROP) fruit.act(s, 500);
    for (const b of s.balls) { b.ox = b.x; b.oy = b.y; b.oa = b.a; b.age++; const full = RADII[b.kind]; if (b.r < full) b.r = Math.min(full, b.r + full * 0.035); }
    physics(s);
    merge(s);
    for (const b of s.balls) {
      b.over = b.age > 70 && b.y + b.r > LINE ? b.over + 1 : 0;
      if (b.over > 100) { s.over = 'ผลไม้ล้นโถ'; s.events.push({ type: 'spill', x: b.x, y: b.y }); return; }
    }
  },
  detail: (s) => `ลูกใหญ่สุด ${FRUITS[s.biggest]} รวมต่อเนื่อง ${s.bestChain} ครั้ง`,
};
