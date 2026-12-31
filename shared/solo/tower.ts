import { DT, random, type SoloGame, type SoloState } from './core.ts';

export const START_SIZE = 4;
const REACH = 5.2, PERFECT = 0.14, AUTO_DROP = 60 * 20;

export interface Floor { x: number; z: number; w: number; d: number }
export interface TowerState extends SoloState { seed: number; floors: Floor[]; combo: number; best: number; since: number }

/** เลื่อนตามแกน x และ z สลับกันทีละชั้น */
export const axisOf = (n: number): 'x' | 'z' => (n & 1 ? 'x' : 'z');
/** ตำแหน่งของชั้นที่กำลังเลื่อน ณ เวลา (เศษของก้าวได้ ใช้ตอนวาด) */
export function sliding(s: TowerState, extra = 0): Floor {
  const top = s.floors[s.floors.length - 1], n = s.floors.length;
  // แต่ละด่านมีจังหวะของแต่ละชั้นต่างกัน
  const speed = (3.4 + 5 * (n / (n + 55))) * (0.84 + 0.36 * random({ rng: Math.imul(s.seed, 31) + n * 7919 }));
  const path = ((s.since + extra) * DT * speed) % (REACH * 4), out = path < REACH * 2 ? path - REACH : REACH * 3 - path;
  const at = n & 2 ? out : -out;
  return axisOf(n) === 'x' ? { ...top, x: at } : { ...top, z: at };
}

export const tower: SoloGame<TowerState> = {
  create: (seed) => ({ seed, t: 0, rng: seed, score: 0, over: null, events: [], floors: [{ x: 0, z: 0, w: START_SIZE, d: START_SIZE }], combo: 0, best: 0, since: 0 }),
  act(s) {
    if (s.since < 6) return;
    const top = s.floors[s.floors.length - 1], cur = sliding(s), axis = axisOf(s.floors.length), size = axis === 'x' ? 'w' : 'd';
    const off = cur[axis] - top[axis], n = s.floors.length;
    s.since = 0;
    if (Math.abs(off) <= PERFECT) {
      s.combo++;
      s.best = Math.max(s.best, s.combo);
      const next = { ...top };
      if (s.combo >= 3) { next.w = Math.min(START_SIZE, next.w + 0.2); next.d = Math.min(START_SIZE, next.d + 0.2); }
      s.floors.push(next);
      s.score += 1 + Math.min(s.combo, 5);
      s.events.push({ type: 'perfect', x: next.x, y: n, z: next.z, n: s.combo });
      return;
    }
    s.combo = 0;
    const left = top[size] - Math.abs(off);
    if (left <= 0.02) {
      s.over = 'วางพลาด';
      s.events.push({ type: 'miss', x: cur.x, y: n, z: cur.z });
      return;
    }
    const next = { ...top, [size]: left, [axis]: top[axis] + off / 2 };
    s.floors.push(next);
    s.score += 1;
    s.events.push({ type: 'place', x: next.x, y: n, z: next.z, n: off });
  },
  step(s) {
    s.t++;
    if (++s.since >= AUTO_DROP) tower.act(s, 1);
  },
  detail: (s) => `สูง ${s.floors.length - 1} ชั้น ตรงเป๊ะติดกันสูงสุด ${s.best}`,
};
