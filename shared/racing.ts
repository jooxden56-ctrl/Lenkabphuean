/** ฟิสิกส์และสนามของ Mini Racing ใช้โค้ดเดียวกันทั้งเซิร์ฟเวอร์ (ตัดสินผล) และเบราว์เซอร์ (คาดการณ์รถของตัวเอง) */
export const TICK_MS = 1000 / 30;
export const DT = TICK_MS / 1000;
export const COUNTDOWN_MS = 4000;
export const CAR_RADIUS = 15;
export const NITRO_TICKS = 45;
export const BOOST_TICKS = 24;
const SPACING = 10;

export interface CarInput { throttle: number; steer: number; nitro: boolean }
export interface CarState {
  x: number; y: number; angle: number; vx: number; vy: number;
  /** จุดบนเส้นกลางสนามที่ใกล้ที่สุด */
  idx: number;
  /** ระยะสะสมหน่วยเป็นจุดบนเส้นกลาง ติดลบก่อนข้ามเส้นสตาร์ต */
  progress: number;
  boost: number;
  nitro: number;
  nitroHeld: boolean;
}

export interface Track {
  id: string; name: string; width: number;
  size: { w: number; h: number };
  points: { x: number; y: number; angle: number }[];
  pads: number[];
  ground: string; groundAlt: string; prop: 'tree' | 'cactus' | 'crystal';
}

function buildTrack(def: Omit<Track, 'points' | 'pads'> & { control: [number, number][]; padAt: number[] }): Track {
  const c = def.control;
  const raw: { x: number; y: number }[] = [];
  for (let i = 0; i < c.length; i++) {
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((o) => c[(i + o + c.length) % c.length]);
    for (let s = 0; s < 40; s++) {
      const t = s / 40;
      const f = (k: 0 | 1) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t
        + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t
        + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t);
      raw.push({ x: f(0), y: f(1) });
    }
  }
  const dist = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1], b = raw[i % raw.length];
    dist.push(dist[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = dist[raw.length];
  const n = Math.round(total / SPACING);
  const pts: { x: number; y: number }[] = [];
  for (let k = 0, j = 0; k < n; k++) {
    const d = (k / n) * total;
    while (dist[j + 1] < d) j++;
    const a = raw[j], b = raw[(j + 1) % raw.length];
    const t = (d - dist[j]) / (dist[j + 1] - dist[j] || 1);
    pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  const points = pts.map((p, i) => {
    const q = pts[(i + 1) % n], o = pts[(i - 1 + n) % n];
    return { ...p, angle: Math.atan2(q.y - o.y, q.x - o.x) };
  });
  const { control: _c, padAt, ...rest } = def;
  return { ...rest, points, pads: padAt.map((f) => Math.round(f * n)) };
}

export const TRACKS: Track[] = [
  buildTrack({
    id: 'meadow', name: 'ทุ่งดอกไม้', width: 150, size: { w: 2200, h: 1500 },
    ground: '#7ED957', groundAlt: '#72CC4C', prop: 'tree',
    control: [[1100, 1260], [1700, 1240], [1980, 960], [1820, 640], [1960, 340], [1640, 200], [1300, 400], [960, 560], [700, 260], [330, 260], [220, 620], [420, 880], [240, 1100], [500, 1240]],
    padAt: [0.2, 0.52, 0.8],
  }),
  buildTrack({
    id: 'desert', name: 'ทะเลทราย', width: 140, size: { w: 2400, h: 1600 },
    ground: '#FFD08A', groundAlt: '#F7C274', prop: 'cactus',
    control: [[1300, 1400], [1950, 1340], [2180, 1000], [1880, 780], [1500, 960], [1180, 780], [1500, 500], [2000, 440], [2020, 200], [1300, 190], [600, 200], [240, 480], [560, 760], [260, 1100], [600, 1380]],
    padAt: [0.12, 0.47, 0.68],
  }),
  buildTrack({
    id: 'crystal', name: 'ถ้ำคริสตัล', width: 135, size: { w: 2300, h: 1700 },
    ground: '#8C7BFF', groundAlt: '#7F6CF7', prop: 'crystal',
    control: [[1300, 1500], [1500, 1220], [1840, 1360], [2100, 1080], [1800, 860], [2080, 560], [1840, 220], [1400, 260], [1320, 640], [960, 760], [860, 340], [440, 220], [220, 540], [500, 860], [220, 1220], [700, 1480]],
    padAt: [0.05, 0.4, 0.9],
  }),
];
export const trackById = (id: string) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];

export function gridCar(track: Track, slot: number): CarState {
  const n = track.points.length;
  const back = 7 + Math.floor(slot / 2) * 6 + (slot % 2) * 2;
  const idx = (n - back) % n;
  const p = track.points[idx];
  const side = (slot % 2 ? 1 : -1) * track.width * 0.2;
  return {
    x: p.x - Math.sin(p.angle) * side, y: p.y + Math.cos(p.angle) * side,
    angle: p.angle, vx: 0, vy: 0, idx, progress: -back, boost: 0, nitro: 3, nitroHeld: false,
  };
}

/** หาจุดใกล้สุดเฉพาะบริเวณใกล้ตำแหน่งเดิม จึงลัดสนามเพื่อข้ามระยะทางไม่ได้ */
function locate(car: CarState, track: Track) {
  const n = track.points.length;
  let best = Infinity, delta = 0;
  for (let d = -8; d <= 8; d++) {
    const p = track.points[(car.idx + d + n) % n];
    const q = (p.x - car.x) ** 2 + (p.y - car.y) ** 2;
    if (q < best) { best = q; delta = d; }
  }
  car.idx = (car.idx + delta + n) % n;
  car.progress += delta;
  return Math.sqrt(best);
}

export function stepCar(car: CarState, input: CarInput, track: Track) {
  const cos = Math.cos(car.angle), sin = Math.sin(car.angle);
  let forward = car.vx * cos + car.vy * sin;
  let lateral = -car.vx * sin + car.vy * cos;

  if (input.nitro && !car.nitroHeld && car.nitro > 0 && car.boost < NITRO_TICKS / 2) {
    car.nitro--;
    car.boost = NITRO_TICKS;
  }
  car.nitroHeld = input.nitro;

  const off = locate(car, track);
  const onRoad = off < track.width / 2;
  if (onRoad) {
    for (const pad of track.pads) {
      if (Math.abs(car.idx - pad) <= 2) car.boost = Math.max(car.boost, BOOST_TICKS);
    }
  }
  const boosting = car.boost > 0;
  if (boosting) car.boost--;

  const top = (onRoad ? 360 : 150) * (boosting ? 1.45 : 1);
  const accel = boosting ? 620 : 330;
  if (input.throttle > 0) forward += accel * input.throttle * DT;
  else if (input.throttle < 0) forward += (forward > 0 ? 620 : 200) * input.throttle * DT;
  else forward -= Math.sign(forward) * Math.min(Math.abs(forward), 110 * DT);
  if (forward > top) forward = Math.max(top, forward - (onRoad ? 260 : 800) * DT);
  if (forward < -110) forward = -110;

  const grip = onRoad ? 7 : 4;
  lateral *= Math.exp(-grip * DT);

  const turn = Math.min(1, Math.abs(forward) / 120) * Math.sign(forward || 1);
  car.angle += input.steer * turn * (2.9 - Math.min(1.1, Math.abs(forward) / 420)) * DT;

  car.vx = forward * cos - lateral * sin;
  car.vy = forward * sin + lateral * cos;
  car.x += car.vx * DT;
  car.y += car.vy * DT;

  if (off > track.width * 1.5) {
    const p = track.points[car.idx];
    Object.assign(car, { x: p.x, y: p.y, angle: p.angle, vx: 0, vy: 0, boost: 0 });
  }
}

export const lapOf = (progress: number, track: Track) => Math.floor(progress / track.points.length);

export interface RacingCarView {
  id: string;
  x: number; y: number; angle: number; vx: number; vy: number;
  idx: number; progress: number; boost: number; nitro: number; nitroHeld: boolean;
  ack: number;
  finishMs: number | null;
  left: boolean;
}
export interface RacingView {
  trackId: string;
  laps: number;
  startAt: number;
  /** เวลาปิดการแข่งหลังมีผู้เข้าเส้นชัยคนแรก */
  closeAt: number | null;
  cars: RacingCarView[];
}
/** สิ่งที่เบราว์เซอร์ส่งทุก tick: [ลำดับ, คันเร่ง, พวงมาลัย, ไนโตร] */
export type RacingInput = [seq: number, throttle: number, steer: number, nitro: 0 | 1];
