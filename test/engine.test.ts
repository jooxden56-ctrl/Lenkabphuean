import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { generate } from '../server/games/hosBot.ts';
import { xoBot } from '../server/games/xoBot.ts';
import { draw, nearly } from '../server/games/draw.ts';
import { snakes } from '../server/games/snakes.ts';
import { WORDS } from '../server/games/drawWords.ts';
import { BOARDS, jumpsOf, squareAt, walk } from '../shared/snakes.ts';
import { ACHIEVEMENTS, MISSIONS, SHOP } from '../shared/rewards.ts';
import { decrypt, encrypt } from '../server/push.ts';
import { replay } from '../shared/solo/core.ts';
import { SOLO, SOLO_GAMES } from '../shared/solo/index.ts';
import { LANE, RUN, runner } from '../shared/solo/runner.ts';
import { axisOf, sliding, tower } from '../shared/solo/tower.ts';
import { FRUITS, HALF, RADII, SHAKE, fruit } from '../shared/solo/fruit.ts';
import { test } from 'node:test';
import { ludo } from '../server/games/ludo.ts';
import { quiz } from '../server/games/quiz.ts';
import { racing } from '../server/games/racing.ts';
import { xo } from '../server/games/xo.ts';
import { linesFor } from '../shared/xo.ts';
import { hos } from '../server/games/hos.ts';
import { applyMove, legalMoves, startBoard, type HosCell } from '../shared/hos.ts';
import { ratingChanges } from '../server/realtime/results.ts';
import type { EngineContext, GameModule } from '../server/games/module.ts';
import { boardGeometry, goalStep, isSafeCell, ringCell, ringEnd, ringSize } from '../shared/ludo.ts';
import { TRACKS, gridCar, stepCar, type CarInput, type CarState } from '../shared/racing.ts';

let seed = 1;
const rng = (max: number) => {
  seed = (seed * 48271) % 2147483647;
  return seed % max;
};
const at = (now: number, random = rng): EngineContext => ({ now, random });
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const code = (fn: () => void) => assert.throws(fn, { name: 'Error' });

function playOut(game: GameModule, state: any) {
  let now = 0, steps = 0;
  while (!game.isOver(state)) {
    now = game.wakeAt!(state)!;
    game.advance(state, at(now));
    assert.ok(++steps < 50_000, 'เกมไม่จบ');
  }
  return steps;
}

for (const n of [2, 3, 4, 5, 6, 7, 8]) {
  test(`Ludo ${n} คน: เล่นอัตโนมัติจนจบ อันดับครบทุกคน`, () => {
    for (const tokens of [1, 2, 4]) {
      const s = ludo.create(ids(n), { tokens }, undefined, at(0));
      playOut(ludo, s);
      const r = ludo.standings(s);
      assert.equal(r.length, n);
      assert.equal(r.filter((x) => x.placement === 1).length, 1);
      const winner = s.players.find((p: any) => p.id === r[0].playerId)!;
      assert.ok(winner.tokens.every((t: number) => t === goalStep(s.arms)));
    }
  });

  test(`กระดาน Ludo ${n} คน: ช่องไม่ทับกันและต่อเนื่อง`, () => {
    const arms = Math.max(4, n);
    const g = boardGeometry(arms);
    const cells = Array.from({ length: ringSize(arms) }, (_, i) => g.ringPoint(i));
    const homes = Array.from({ length: arms }, (_, a) => [0, 1, 2, 3, 4].map((i) => g.homePoint(a, i))).flat();
    const all = [...cells, ...homes];
    all.forEach((a, i) => all.forEach((b, j) => {
      if (i < j) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 0.93, `ช่อง ${i} กับ ${j} ทับกัน`);
    }));
    cells.forEach((a, i) => {
      const b = cells[(i + 1) % cells.length];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1.5);
    });
  });
}

test('Ludo: กติกาออกจากบ้าน กิน ช่องปลอดภัย และตาของผู้เล่น', () => {
  const s = ludo.create(['a', 'b'], { tokens: 2 }, undefined, at(0, () => 0));
  const dice = (n: number) => at(10, () => n - 1);
  assert.equal(s.turn, 0);
  code(() => ludo.action(s, 'b', { type: 'roll' }, dice(1)));
  code(() => ludo.action(s, 'a', { type: 'move', token: 0 }, dice(1)));
  ludo.action(s, 'a', { type: 'roll' }, dice(3));
  assert.equal(s.phase, 'pass');
  ludo.advance(s, at(s.deadline));
  assert.equal(s.turn, 1);
  ludo.action(s, 'b', { type: 'roll' }, dice(6));
  ludo.action(s, 'b', { type: 'move', token: 1 }, dice(1));
  assert.deepEqual(s.players[1].tokens, [-1, 0]);
  assert.equal(s.turn, 1, 'ทอยได้ 6 ได้ทอยอีก');

  // กินบนช่องธรรมดา
  s.turn = 0;
  s.sixes = 0;
  s.players[0].tokens = [5, -1];
  const target = ringCell(4, 0, 7)!;
  assert.ok(!isSafeCell(target));
  const stepB = Array.from({ length: ringEnd(4) + 1 }, (_, i) => i).find((i) => ringCell(4, 2, i) === target)!;
  s.players[1].tokens = [stepB, 0];
  ludo.action(s, 'a', { type: 'roll' }, dice(2));
  ludo.action(s, 'a', { type: 'move', token: 0 }, dice(1));
  assert.deepEqual(s.players[1].tokens, [-1, 0]);
  assert.equal(s.turn, 0, 'กินแล้วได้ทอยอีก');

  // เกินเส้นชัยเดินไม่ได้
  s.players[0].tokens = [goalStep(4) - 2, goalStep(4)];
  ludo.action(s, 'a', { type: 'roll' }, dice(3));
  assert.equal(s.phase, 'pass');
});

test('Ludo: ทอยหกสามครั้งติดเสียตา', () => {
  const s = ludo.create(['a', 'b'], { tokens: 1 }, undefined, at(0, () => 0));
  const six = at(1, () => 5);
  for (let i = 0; i < 2; i++) {
    ludo.action(s, 'a', { type: 'roll' }, six);
    ludo.action(s, 'a', { type: 'move', token: 0 }, six);
  }
  ludo.action(s, 'a', { type: 'roll' }, six);
  assert.equal(s.phase, 'pass');
});

const bank = Array.from({ length: 5 }, (_, i) => ({ category: 'general', question: `q${i}`, choices: ['ถูก', 'ข', 'ค', 'ง'] }));

test('Quiz: ซ่อนเฉลยจนกว่าจะหมดข้อ คิดแต้มตามความเร็ว และจบครบทุกข้อ', () => {
  const s = quiz.create(ids(8), { category: 'all', rounds: 5, seconds: 10 }, bank, at(0));
  let v = quiz.view(s, 'p0') as any;
  assert.equal(v.question, '');
  quiz.advance(s, at(s.phaseEnd));
  const right = s.questions[0].choices.indexOf('ถูก');
  assert.equal(s.questions[0].answer, right);
  const start = s.phaseStart;
  quiz.action(s, 'p0', { type: 'answer', round: 0, choice: right }, at(start));
  quiz.action(s, 'p1', { type: 'answer', round: 0, choice: right }, at(start + 5000));
  quiz.action(s, 'p2', { type: 'answer', round: 0, choice: (right + 1) % 4 }, at(start + 1));
  code(() => quiz.action(s, 'p0', { type: 'answer', round: 0, choice: 0 }, at(start + 2)));
  v = quiz.view(s, 'p1') as any;
  assert.equal(v.answer, null);
  assert.ok(v.players.every((p: any) => p.choice === null));
  assert.ok(!JSON.stringify(v).includes('"correct"'));
  quiz.advance(s, at(s.phaseEnd));
  assert.deepEqual(s.players.slice(0, 3).map((p: any) => p.score), [1000, 750, 0]);
  code(() => quiz.action(s, 'p3', { type: 'answer', round: 0, choice: right }, at(s.phaseEnd - 1)));
  playOut(quiz, s);
  assert.equal(quiz.standings(s)[0].playerId, 'p0');
});

/** คนขับจำลอง: มองจุดข้างหน้าแล้วเลี้ยวเข้าหา */
export function drive(car: CarState, points: { x: number; y: number }[], look = 14): CarInput {
  const p = points[(car.idx + look) % points.length];
  let d = Math.atan2(p.y - car.y, p.x - car.x) - car.angle;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return { throttle: Math.abs(d) > 0.7 ? 0.2 : 1, steer: Math.max(-1, Math.min(1, d * 3)), nitro: false };
}

test('Racing: ทุกสนามขับครบรอบได้ในเวลาพอเหมาะ และสนามไม่ทับตัวเอง', () => {
  for (const track of TRACKS) {
    const n = track.points.length;
    for (let i = 0; i < n; i += 3) {
      for (let j = i + 40; j < n - Math.max(0, 40 - i); j += 3) {
        const d = Math.hypot(track.points[i].x - track.points[j].x, track.points[i].y - track.points[j].y);
        assert.ok(d > track.width + 10, `${track.id}: จุด ${i} กับ ${j} ห่างแค่ ${d.toFixed(0)}`);
      }
    }
    for (const p of track.points) {
      assert.ok(p.x > track.width / 2 && p.y > track.width / 2 && p.x < track.size.w - track.width / 2 && p.y < track.size.h - track.width / 2, `${track.id} ล้นขอบ`);
    }
    const car = gridCar(track, 0);
    let ticks = 0;
    while (car.progress < n) {
      stepCar(car, drive(car, track.points), track);
      assert.ok(++ticks < 30 * 60, `${track.id}: ขับไม่ครบรอบ`);
    }
    const seconds = ticks / 30;
    assert.ok(seconds > 12 && seconds < 45, `${track.id}: รอบละ ${seconds.toFixed(1)} วินาที`);
  }
});

test('Racing: ลัดสนามหรือขับถอยหลังข้ามเส้นไม่ได้รอบ', () => {
  const track = TRACKS[0];
  const car = gridCar(track, 0);
  for (let i = 0; i < 300; i++) stepCar(car, { throttle: -1, steer: 0, nitro: false }, track);
  assert.ok(car.progress < 0);
  // ตัดข้ามไปอีกฟากของสนาม: ถูกดึงกลับจุดเดิมและไม่ได้ระยะเพิ่ม
  const cutter = gridCar(track, 0);
  const far = track.points[Math.floor(track.points.length / 2)];
  const before = cutter.progress;
  Object.assign(cutter, { x: far.x, y: far.y });
  stepCar(cutter, { throttle: 1, steer: 0, nitro: false }, track);
  assert.ok(Math.abs(cutter.progress - before) <= 8);
  assert.ok(Math.hypot(cutter.x - far.x, cutter.y - far.y) > track.width);
});

test('Racing: 8 คันแข่งจนจบ และส่งคำสั่งถี่ขึ้นไม่ทำให้เร็วขึ้น', () => {
  const s = racing.create(ids(8), { track: 'meadow', laps: 1 }, undefined, at(0));
  const track = TRACKS[0];
  let now = 0, seq = 0;
  while (!racing.isOver(s)) {
    now += racing.tickMs!;
    seq++;
    for (const r of s.racers) {
      const c = drive(r.car, track.points);
      const repeat = r.id === 'p7' ? 5 : 1;
      for (let k = 0; k < repeat; k++) racing.action(s, r.id, [seq * 5 + k, c.throttle, c.steer, 0], at(now));
    }
    racing.advance(s, at(now));
    assert.ok(now < 400_000);
  }
  const r = racing.standings(s);
  assert.equal(r.length, 8);
  assert.ok(s.racers.filter((x: any) => x.finishMs !== null).length >= 6);
  const times = s.racers.map((x: any) => x.finishMs ?? 1e9).sort((a: number, b: number) => a - b);
  const cheat = s.racers.find((x: any) => x.id === 'p7')!.finishMs ?? 1e9;
  assert.ok(cheat > times[0] * 0.9);
});

const xoOptions = { mode: 'classic', theme: 'space', target: 2, meteors: 'on' };
const newXo = (o = {}) => xo.create(['a', 'b'], { ...xoOptions, ...o }, undefined, at(0, () => 1));
const put = (s: any, ...cells: number[]) => cells.forEach((cell) => xo.action(s, s.players[s.turn].id, { type: 'place', cell }, at(1)));

test('XO: แนวชนะครบ 8 แนวในกระดานเดียว และ 49 แนวในคิวบ์', () => {
  assert.equal(linesFor('classic').length, 8);
  const cube = linesFor('cube');
  assert.equal(cube.length, 49);
  assert.equal(new Set(cube.map((l) => [...l].sort((a, b) => a - b).join())).size, 49);
});

test('XO: ชนะ เสมอ สลับคนเริ่ม และจบเมื่อครบจำนวนตา', () => {
  const s = newXo();
  code(() => xo.action(s, 'b', { type: 'place', cell: 0 }, at(1)));
  put(s, 0, 3, 1, 4);
  code(() => put(s, 0));
  put(s, 2);
  assert.deepEqual([s.phase, s.winner, s.line], ['roundEnd', 0, [0, 1, 2]]);
  code(() => put(s, 5));
  xo.advance(s, at(s.deadline));
  assert.equal(s.turn, 1, 'ตาที่สอง O เริ่ม');
  put(s, 0, 1, 2, 4, 3, 5, 7, 6, 8);
  assert.deepEqual([s.phase, s.winner], ['roundEnd', null]);
  xo.advance(s, at(s.deadline));
  put(s, 0, 3, 1, 4, 2);
  xo.advance(s, at(s.deadline));
  assert.equal(xo.isOver(s), true);
  assert.deepEqual(xo.standings(s).map((r) => [r.playerId, r.placement]), [['a', 1], ['b', 2]]);
});

test('XO คิวบ์: ชนะทแยงทะลุสามชั้น', () => {
  const s = newXo({ mode: 'cube' });
  put(s, 0, 1, 13, 2, 26);
  assert.deepEqual([s.winner, s.line], [0, [0, 13, 26]]);
});

test('XO อุกกาบาต: ทำลายหมากคู่แข่งได้ตาละครั้งและเสียตาเดิน', () => {
  const s = newXo();
  code(() => xo.action(s, 'a', { type: 'meteor', cell: 0 }, at(1)));
  put(s, 0);
  xo.action(s, 'b', { type: 'meteor', cell: 0 }, at(1));
  assert.deepEqual([s.cells[0], s.turn, s.order.length], [null, 0, 0]);
  put(s, 0);
  code(() => xo.action(s, 'b', { type: 'meteor', cell: 0 }, at(1)));
  const off = newXo({ meteors: 'off' });
  put(off, 0);
  code(() => xo.action(off, 'b', { type: 'meteor', cell: 0 }, at(1)));
});

test('XO หมากสลาย: ลงตัวที่สี่แล้วตัวแรกหาย และตัวที่หายไม่นับเป็นแนวชนะ', () => {
  const s = newXo({ mode: 'vanish' });
  put(s, 0, 3, 1, 4, 8, 7);
  put(s, 2);
  assert.equal(s.cells[0], null);
  assert.equal(s.phase, 'play', '0-1-2 ไม่ชนะเพราะ 0 หายไปแล้ว');
  assert.equal(s.last!.vanished, 0);
});

test('XO: เล่นอัตโนมัติจนจบได้ทุกโหมด และผู้เล่นอัตโนมัติไม่พลาดตาชนะ', () => {
  for (const mode of ['classic', 'cube', 'vanish']) for (let i = 0; i < 20; i++) playOut(xo, xo.create(['a', 'b'], { ...xoOptions, mode, theme: 'random', target: 3 }, undefined, at(0)));
  const s = newXo();
  put(s, 0, 3, 1, 4);
  xo.advance(s, at(s.deadline));
  assert.equal(s.winner, 0);
});

/** วาดกระดานจากพิกัด [แถว, หลัก, ตัว] */
const hosBoard = (...pieces: [number, number, HosCell][]) => { const b: HosCell[] = Array(64).fill(0); for (const [r, c, p] of pieces) b[r * 8 + c] = p; return b; };
const sq = (r: number, c: number) => r * 8 + c;
const newHos = (board?: HosCell[]) => { const s = hos.create(['a', 'b'], { theme: 'royal', seconds: 45 }, undefined, at(0, () => 1)); if (board) s.board = board; return s; };
const go = (s: any, from: number, to: number) => hos.action(s, s.players[s.turn].id, { type: 'move', from, to }, at(1));

test('หมากฮอส: ตั้งกระดานฝ่ายละ 8 ตัว และตาแรกเดินได้ 7 แบบ', () => {
  const b = startBoard();
  assert.equal(b.filter((c) => c === 1).length, 8);
  assert.equal(b.filter((c) => c === 2).length, 8);
  assert.equal(b[sq(7, 0)], 1, 'มุมซ้ายล่างเป็นช่องดำ');
  assert.equal(legalMoves(b, 0).length, 7);
  assert.equal(legalMoves(b, 1).length, 7);
});

test('หมากฮอส: เบี้ยเดินและกินไปข้างหน้าเท่านั้น และบังคับกิน', () => {
  const back = hosBoard([4, 3, 1], [5, 4, 2]);
  assert.ok(legalMoves(back, 0).every((m) => m.captured === null && m.to >> 3 === 3));
  const s = newHos(hosBoard([5, 2, 1], [4, 3, 2], [6, 7, 1], [0, 1, 2]));
  code(() => go(s, sq(6, 7), sq(5, 6)));
  code(() => hos.action(s, 'b', { type: 'move', from: sq(0, 1), to: sq(1, 0) }, at(1)));
  go(s, sq(5, 2), sq(3, 4));
  assert.deepEqual([s.board[sq(4, 3)], s.players[0].taken, s.turn], [0, 1, 1]);
});

test('หมากฮอส: กินต่อเนื่องต้องใช้ตัวเดิมจนสุด', () => {
  const s = newHos(hosBoard([7, 0, 1], [6, 1, 2], [4, 3, 2], [7, 4, 1], [6, 5, 2], [0, 1, 2]));
  go(s, sq(7, 0), sq(5, 2));
  assert.deepEqual([s.turn, s.chain], [0, sq(5, 2)]);
  code(() => go(s, sq(7, 4), sq(5, 6)));
  go(s, sq(5, 2), sq(3, 4));
  assert.deepEqual([s.turn, s.chain, s.players[0].taken], [1, null, 2]);
});

test('หมากฮอส: ฮอสเดินไกล กินไกล แต่ต้องหยุดหลังตัวที่กินทันที และกระโดดสองตัวติดกันไม่ได้', () => {
  assert.equal(legalMoves(hosBoard([7, 0, 3]), 0).length, 7);
  const far = legalMoves(hosBoard([7, 0, 3], [3, 4, 2]), 0);
  assert.deepEqual(far, [{ from: sq(7, 0), to: sq(2, 5), captured: sq(3, 4) }]);
  assert.ok(legalMoves(hosBoard([7, 0, 3], [3, 4, 2], [2, 5, 2]), 0).every((m) => m.captured === null));
  assert.ok(legalMoves(hosBoard([7, 0, 3], [4, 3, 1], [3, 4, 2]), 0).every((m) => m.from !== sq(7, 0)));
});

test('หมากฮอส: ถึงแถวสุดท้ายได้เป็นฮอสและจบตาทันที', () => {
  const b = hosBoard([2, 1, 1], [1, 2, 2], [1, 4, 2]);
  const r = applyMove(b, { from: sq(2, 1), to: sq(0, 3), captured: sq(1, 2) });
  assert.deepEqual([r.promoted, r.chain, r.board[sq(0, 3)]], [true, null, 3]);
});

test('หมากฮอส: ชนะเมื่อกินหมดหรืออีกฝ่ายเดินไม่ได้', () => {
  const s = newHos(hosBoard([5, 2, 1], [4, 3, 2]));
  go(s, sq(5, 2), sq(3, 4));
  assert.deepEqual([s.phase, s.winner, s.reason], ['over', 0, 'taken']);
  hos.advance(s, at(s.deadline));
  assert.deepEqual(hos.standings(s).map((r) => [r.playerId, r.placement]), [['a', 1], ['b', 2]]);
  const stuck = newHos(hosBoard([6, 1, 1], [7, 2, 1], [5, 0, 2], [6, 7, 1]));
  go(stuck, sq(6, 7), sq(5, 6));
  assert.deepEqual([stuck.winner, stuck.reason], [0, 'stuck']);
});

test('หมากฮอส: เสมอจากการตกลง ตำแหน่งซ้ำ และเดินวน', () => {
  const s = newHos();
  hos.action(s, 'a', { type: 'draw' }, at(1));
  code(() => hos.action(s, 'a', { type: 'draw' }, at(1)));
  hos.action(s, 'b', { type: 'decline' }, at(1));
  code(() => hos.action(s, 'a', { type: 'draw' }, at(1)));
  hos.action(s, 'b', { type: 'draw' }, at(1));
  hos.action(s, 'a', { type: 'draw' }, at(1));
  assert.deepEqual([s.phase, s.winner, s.reason], ['over', null, 'agreed']);
  assert.deepEqual(hos.standings(s).map((r) => r.placement), [1, 1]);
  const loop = newHos(hosBoard([7, 0, 3], [0, 1, 4]));
  for (let i = 0; i < 20 && loop.phase === 'play'; i++) { go(loop, i % 2 ? sq(6, 1) : sq(7, 0), i % 2 ? sq(7, 0) : sq(6, 1)); if (loop.phase === 'play') go(loop, i % 2 ? sq(1, 0) : sq(0, 1), i % 2 ? sq(0, 1) : sq(1, 0)); }
  assert.equal(loop.reason, 'repeat');
});

test('หมากฮอส: เล่นอัตโนมัติจนจบ และจำนวนตัวที่กินตรงกับที่หายไป', () => {
  for (let i = 0; i < 40; i++) {
    const s = hos.create(['a', 'b'], { theme: 'random', seconds: 20 }, undefined, at(0));
    playOut(hos, s);
    assert.equal(s.board.filter(Boolean).length + s.players[0].taken + s.players[1].taken, 16);
    assert.ok(s.reason);
  }
});

test('ทุกเกม: ผู้เล่นที่ออกกลางเกมได้อันดับท้าย', () => {
  for (const [game, options, prepared] of [[ludo, { tokens: 2 }, undefined], [quiz, { seconds: 10 }, bank], [racing, { track: 'desert', laps: 1 }, undefined]] as const) {
    const s = (game as GameModule).create(ids(3), options as any, prepared, at(0));
    game.setPresence(s, 'p0', 'left', at(1));
    const r = game.standings(s);
    assert.equal(r.at(-1)!.playerId, 'p0');
    assert.ok(JSON.parse(JSON.stringify(s)));
  }
});

test('Elo: ผู้ชนะได้แต้ม ผลรวมใกล้ศูนย์ และชนะคนเก่งกว่าได้มากกว่า', () => {
  const even = ratingChanges([{ rating: 1000, placement: 1 }, { rating: 1000, placement: 2 }]);
  assert.deepEqual(even, [16, -16]);
  const upset = ratingChanges([{ rating: 900, placement: 1 }, { rating: 1300, placement: 2 }]);
  assert.ok(upset[0] > 16);
  const four = ratingChanges([1, 2, 3, 4].map((placement) => ({ rating: 1000, placement })));
  assert.ok(Math.abs(four.reduce((a, b) => a + b, 0)) <= 2);
});

// ── เกมเล่นคนเดียว ─────────────────────────────────────────────────

/** เล่นแบบสุ่มกดจนจบ คืนสถานะสุดท้ายกับรายการกด */
function soloRun(id: string, seed: number) {
  const game = SOLO_GAMES[id], s = game.create(seed), inputs: number[] = [];
  let last = 0;
  const rnd = (n: number) => ((s.t * 48271 + seed * 7) % 2147483647) % n;
  while (!s.over && s.t < 60 * 600) {
    const code = id === 'runner' ? (s.t % 23 === 0 ? 1 + rnd(4) : null) : id === 'tower' ? (s.t % 5 === 0 && Math.abs(sliding(s)[axisOf(s.floors.length)] - s.floors.at(-1)[axisOf(s.floors.length)]) < 0.5 ? 1 : null)
      : s.t % 41 === 0 ? (s.t % 4100 === 0 ? SHAKE : rnd(1001)) : null;
    if (code !== null) { inputs.push(s.t - last, code); last = s.t; game.act(s, code); }
    if (!s.over) game.step(s);
    s.events.length = 0;
  }
  return { s, inputs };
}

test('เกมเดี่ยว: ทุกเกมเล่นจนจบ และเล่นซ้ำจากรายการกดได้คะแนนเดิมทุกครั้ง', async () => {
  for (const { id } of SOLO) for (const seed of [3, 77, 901]) {
    const { s, inputs } = soloRun(id, seed);
    assert.ok(s.over, `${id} ต้องจบ`);
    const again = await replay(SOLO_GAMES[id], seed, s.t + 1, inputs, async () => {});
    assert.equal(again.score, s.score);
    assert.equal(again.over, s.over);
    assert.equal(SOLO_GAMES[id].detail(again), SOLO_GAMES[id].detail(s));
  }
});

test('วิ่งหนียักษ์: ทุกแถวมีเลนที่ผ่านได้ กระโดดข้ามของต่ำ ลอดของสูง', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const s = runner.create(seed);
    for (let i = 0; i < 60 * 240; i++) { s.obstacles.forEach((o) => { o.hit = true; }); runner.step(s); }
    const rows = new Map<number, string[]>();
    for (const o of s.obstacles) rows.set(o.z, [...(rows.get(o.z) ?? []), o.kind]);
    for (const kinds of rows.values()) assert.ok(kinds.length < 3 || kinds.some((k) => k === 'low' || k === 'high'), 'ห้ามตันทั้งสามเลน');
  }
  const one = (kind: 'low' | 'high' | 'block', code: number | null, at: number) => {
    const s = runner.create(9);
    s.pickups = []; s.nextRow = 1e9;
    s.obstacles = [{ id: 1, kind, lane: 0, z: 12, len: kind === 'block' ? 5 : 0.7, hit: false }];
    for (let i = 0; i < 180 && !s.over; i++) { if (code !== null && s.z >= at) { runner.act(s, code); code = null; } runner.step(s); }
    return s;
  };
  assert.equal(one('low', RUN.jump, 9).over, null);
  assert.equal(one('high', RUN.slide, 9).over, null);
  assert.equal(one('block', RUN.left, 6).over, null);
  for (const k of ['low', 'high', 'block'] as const) assert.equal(one(k, null, 0).over, 'ชนเต็มแรง');
  assert.equal(one('high', RUN.jump, 9).over, 'ชนเต็มแรง');
});

test('วิ่งหนียักษ์: ชนข้างครั้งแรกสะดุดและเด้งกลับเลน ครั้งที่สองโดนจับ โล่กันได้หนึ่งครั้ง', () => {
  const beside = () => { const s = runner.create(9); s.pickups = []; s.nextRow = 1e9; s.obstacles = [{ id: 1, kind: 'block', lane: 1, z: 5, len: 60, hit: false }, { id: 2, kind: 'block', lane: 1, z: 5, len: 60, hit: false }]; while (s.z < 9) runner.step(s); return s; };
  const s = beside();
  s.obstacles[1].hit = true;
  runner.act(s, RUN.right);
  for (let i = 0; i < 30; i++) runner.step(s);
  assert.ok(s.stumble > 0 && !s.over && s.lane === 0 && s.x === 0);
  s.obstacles.forEach((o) => { o.hit = false; });
  runner.act(s, RUN.right);
  for (let i = 0; i < 30; i++) runner.step(s);
  assert.equal(s.over, 'ยักษ์จับได้');
  const safe = beside();
  safe.shield = 200;
  safe.obstacles[1].hit = true;
  runner.act(safe, RUN.right);
  for (let i = 0; i < 30; i++) runner.step(safe);
  assert.ok(!safe.over && safe.shield === 0 && safe.stumble === 0 && safe.x === LANE);
});

test('ตึกเสียดฟ้า: ตัดส่วนเกิน วางเป๊ะได้แต้มเพิ่มและขยายคืน วางหลุดแล้วจบ', () => {
  const s = tower.create(1);
  const dropAt = (off: number) => { const a = axisOf(s.floors.length); for (let i = 0; i < 5000; i++) { tower.step(s); const d = sliding(s)[a] - s.floors.at(-1)![a]; if (s.since > 8 && Math.abs(d - off) < 0.09) { tower.act(s, 1); return d; } } throw new Error('ไม่ถึงตำแหน่ง'); };
  const off = dropAt(1);
  assert.ok(Math.abs(s.floors[1].w - (4 - off)) < 1e-9 && Math.abs(s.floors[1].x - off / 2) < 1e-9);
  assert.equal(s.score, 1);
  for (let i = 0; i < 3; i++) dropAt(0);
  assert.equal(s.combo, 3);
  assert.equal(s.score, 1 + 2 + 3 + 4);
  assert.ok(Math.abs(s.floors.at(-1)!.w - (4 - off + 0.2)) < 1e-9);
  dropAt(-4.6);
  assert.equal(s.over, 'วางพลาด');
});

test('ผลไม้รวมร่าง: ลูกเหมือนกันรวมเป็นลูกถัดไป ไม่ทะลุโถ และล้นแล้วจบ', () => {
  const s = fruit.create(4);
  s.now = 2; s.next = 2;
  fruit.act(s, 500);
  for (let i = 0; i < 90; i++) fruit.step(s);
  fruit.act(s, 500);
  for (let i = 0; i < 120; i++) fruit.step(s);
  assert.deepEqual(s.balls.map((b) => b.kind), [3]);
  assert.equal(s.score, 6);
  for (const seed of [8, 9]) {
    const { s: end } = soloRun('fruit', seed);
    assert.equal(end.over, 'ผลไม้ล้นโถ');
    for (const b of end.balls) assert.ok(Math.abs(b.x) + b.r < HALF + 0.12 && b.y > b.r - 0.12, 'ต้องอยู่ในโถ');
    for (const b of end.balls) for (const c of end.balls) if (b !== c && b.age > 60 && c.age > 60) assert.ok(Math.hypot(b.x - c.x, b.y - c.y) > (b.r + c.r) * 0.86, 'ไม่ซ้อนกัน');
  }
  assert.equal(FRUITS.length, RADII.length);
});

// ── บอท ────────────────────────────────────────────────────────────

test('บอทหมากฮอส: หาตาเดินได้ตรงกับกติกากลางทุกตำแหน่ง และระดับโหดชนะระดับง่าย', () => {
  let seed = 7;
  const random = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
  for (let game = 0; game < 40; game++) {
    let board = startBoard(), side: 0 | 1 = 0, chain: number | null = null;
    for (let ply = 0; ply < 120; ply++) {
      const a: string[] = legalMoves(board, side, chain).map((m) => `${m.from}-${m.to}-${m.captured}`).sort();
      const b = generate(Int8Array.from(board), side, chain ?? -1).map((m) => `${m & 63}-${(m >> 6) & 63}-${m >> 12 ? (m >> 12) - 1 : null}`).sort();
      assert.deepEqual(b, a);
      if (!a.length) break;
      const all = legalMoves(board, side, chain), next = applyMove(board, all[random(all.length)]);
      board = next.board; chain = next.chain;
      if (chain === null) side = (1 - side) as 0 | 1;
    }
  }
  let points = 0;
  for (let game = 0; game < 4; game++) {
    const ctx = { now: 0, random }, s = hos.create(['a', 'b'], { theme: 'cafe', seconds: 45 }, undefined, ctx), hard = s.players[game % 2].id;
    for (let i = 0; i < 400 && s.phase === 'play'; i++) { const id = s.players[s.turn].id; hos.action(s, id, hos.bot!(s, id, id === hard ? 'hard' : 'easy', ctx), ctx); }
    points += s.winner === null ? 0.5 : Number(s.players[s.winner].id === hard);
  }
  assert.ok(points >= 3, `ระดับโหดได้ ${points}/4`);
});

test('บอท XO: ปิดทางชนะ คว้าชัยเมื่อทำได้ และระดับโหดไม่แพ้คลาสสิก', () => {
  let seed = 11;
  const random = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
  const at = (cells: (0 | 1 | null)[], turn: 0 | 1) => xoBot({ mode: 'classic', cells, order: [], turn, players: [0, 1].map((i) => ({ id: `${i}`, score: 0, meteor: false, absent: false, left: false })) }, 'hard', random);
  assert.deepEqual(at([0, 0, null, 1, 1, null, null, null, null], 0), { type: 'place', cell: 2 });
  assert.deepEqual(at([0, 0, null, 1, null, null, null, null, null], 1), { type: 'place', cell: 2 });
  for (const mode of ['classic', 'cube', 'vanish']) for (let game = 0; game < 4; game++) {
    const ctx = { now: 0, random }, s = xo.create(['a', 'b'], { mode, theme: 'sea', target: 1, meteors: mode === 'classic' ? 'off' : 'on' }, undefined, ctx), hard = s.players[game % 2].id;
    for (let i = 0; i < 90 && s.phase === 'play'; i++) { const id = s.players[s.turn].id; xo.action(s, id, xo.bot!(s, id, id === hard ? 'hard' : 'easy', ctx), ctx); }
    if (mode === 'classic') assert.ok(s.winner === null || s.players[s.winner].id === hard);
  }
});

test('แจ้งเตือน: ข้อความที่เข้ารหัสแล้วอุปกรณ์ปลายทางถอดกลับได้', () => {
  const device = createECDH('prime256v1'), auth = randomBytes(16);
  device.generateKeys();
  const sealed = encrypt({ endpoint: 'https://fcm.googleapis.com/x', p256dh: device.getPublicKey().toString('base64url'), auth: auth.toString('base64url') }, 'มาเล่นกัน');
  assert.equal(decrypt(sealed, device, auth), 'มาเล่นกัน');
});

// ── วาดรูปทายคำ และบันไดงู ─────────────────────────────────────────

test('วาดรูปทายคำ: เลือกคำ วาด ใบ้ ทาย ให้แต้ม และไม่หลุดคำตอบ', () => {
  let now = 1000;
  const ctx = () => ({ now, random: (n: number) => Math.floor(now * 7) % n });
  const s = draw.create(['a', 'b', 'c'], { rounds: 1, seconds: 50 }, undefined, ctx()), drawer = s.order[0], [g1, g2] = s.order.slice(1);
  const see = (id: string | null, full = false) => draw.view(s, id, full) as any;
  assert.ok(see(drawer).choices.length === 3 && see(g1).choices === null);
  assert.throws(() => draw.action(s, g1, { type: 'pick', index: 0 }, ctx()), /เลือกคำ/);
  draw.action(s, drawer, { type: 'pick', index: 1 }, ctx());
  const word = s.word;
  assert.ok(see(drawer).word === word && see(g1).word === null && !JSON.stringify(see(g1)).includes(word) && see(g1).mask.every((c: any) => c === null || c === ' '));
  assert.throws(() => draw.action(s, drawer, { type: 'draw', op: { t: 'move', p: [1, 2] } }, ctx()), /วาดไม่ได้/);
  assert.deepEqual(draw.action(s, drawer, { type: 'draw', op: { t: 'begin', c: 3, w: 1, x: 10, y: 20, z: 1 } }, ctx()), { relay: { turn: 0, op: { t: 'begin', c: 3, w: 1, x: 10, y: 20 } } });
  draw.action(s, drawer, { type: 'draw', op: { t: 'move', p: [30, 40, 50, 60] } }, ctx());
  for (const op of [{ t: 'move', p: [1] }, { t: 'move', p: [2000, 1] }, { t: 'begin', c: 99, w: 0, x: 0, y: 0 }, { t: 'move', p: Array(402).fill(1) }, null]) assert.throws(() => draw.action(s, drawer, { type: 'draw', op }, ctx()));
  assert.throws(() => draw.action(s, g1, { type: 'draw', op: { t: 'clear' } }, ctx()), /ไม่ถึงตา/);
  assert.deepEqual(see(g1, true).strokes, [{ c: 3, w: 1, p: [10, 20, 30, 40, 50, 60] }]);
  assert.equal(see(g1).strokes, undefined);
  assert.throws(() => draw.checkChat!(s, g1, `คำตอบคือ ${word} แน่`), /เฉลย/);
  assert.throws(() => draw.action(s, drawer, { type: 'guess', text: word }, ctx()), /ทายไม่ได้/);
  draw.action(s, g1, { type: 'guess', text: 'ไม่ใช่แน่' }, ctx());
  assert.throws(() => draw.action(s, g1, { type: 'guess', text: word }, ctx()), /เร็วเกินไป/);
  while (draw.wakeAt!(s)! < s.deadline) { now = draw.wakeAt!(s)!; draw.advance(s, ctx()); }
  assert.equal(see(g1).mask.filter((c: any) => c && c !== ' ').length, s.hints.length);
  now += 500;
  draw.action(s, g1, { type: 'guess', text: ` ${word} ` }, ctx());
  assert.ok(see(g1).word === word && see(g2).word === null && see(g2).feed.at(-1).kind === 'right' && see(g2).feed.at(-1).text === '');
  draw.action(s, g2, { type: 'guess', text: word }, ctx());
  assert.equal(s.phase, 'reveal');
  const score = (id: string) => s.players.find((p) => p.id === id)!.score;
  assert.ok(score(g1) > score(g2) && score(drawer) === 60);
  now = s.deadline; draw.advance(s, ctx());
  assert.ok(drawer !== see(null).drawer && s.strokes.length === 0);
  draw.setPresence(s, see(null).drawer, 'left', ctx());
  assert.equal(s.phase, 'reveal');
  for (let i = 0; i < 50 && !draw.isOver(s); i++) { now = draw.wakeAt!(s)!; draw.advance(s, ctx()); }
  assert.ok(draw.isOver(s) && draw.standings(s).length === 3);
});

test('วาดรูปทายคำ: คำใกล้เคียงและคลังคำ', () => {
  assert.ok(nearly('ชาง', 'ช้าง') && nearly('กระตาย', 'กระต่าย') && nearly('ตุกตุก', 'ตุ๊กตุ๊ก') && !nearly('แมว', 'หมา') && !nearly('ทะเลทราย', 'ทะเล'));
  const all = WORDS.flat();
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.every((w) => w.length >= 2 && w.length <= 24) && WORDS.every((g) => g.length >= 60));
});

test('บันไดงู: กระดานถูกต้อง เดินคดเคี้ยว ถอยเมื่อเกิน และเล่นจนจบ', () => {
  for (const b of BOARDS) {
    const jumps = Object.entries(jumpsOf(b.value)).map(([a, c]) => [Number(a), c]), ends = jumps.map((j) => j[1]);
    for (const [from, to] of jumps) assert.ok(from > 1 && from < 100 && to >= 1 && to < 100 && !(to in jumpsOf(b.value)) && squareAt(from).row !== squareAt(to).row, `${b.value} ${from}`);
    assert.equal(new Set(ends).size, ends.length);
  }
  assert.deepEqual([squareAt(1), squareAt(10), squareAt(11), squareAt(100)], [{ col: 0, row: 0 }, { col: 9, row: 0 }, { col: 9, row: 1 }, { col: 0, row: 9 }]);
  assert.deepEqual(walk(97, 6), [98, 99, 100, 99, 98, 97]);
  let seed = 5, now = 0;
  const ctx = () => ({ now, random: (n: number) => (seed = (seed * 48271) % 2147483647) % n });
  for (const [count, dice] of [[2, 1], [8, 2]]) {
    const ids = Array.from({ length: count }, (_, i) => `p${i}`), s = snakes.create(ids, { board: 'random', dice }, undefined, ctx());
    assert.throws(() => snakes.action(s, s.players[1].id, { type: 'roll' }, ctx()), /ไม่ถึงตา/);
    for (let i = 0; i < 20000 && s.phase !== 'done'; i++) {
      if (s.phase === 'roll' && i % 2) snakes.action(s, s.players[s.turn].id, { type: 'roll' }, ctx()); else { now = snakes.wakeAt!(s)!; snakes.advance(s, ctx()); }
      if (i === 40 && count === 8) snakes.setPresence(s, s.players[3].id, 'left', ctx());
    }
    assert.ok(s.winner && snakes.standings(s)[0].playerId === s.winner && snakes.standings(s)[0].score === 100);
  }
});

test('รางวัล: รหัสไม่ซ้ำ และทุกช่องมีของ', () => {
  for (const l of [ACHIEVEMENTS, SHOP, MISSIONS.flat()] as { id: string }[][]) assert.equal(new Set(l.map((x) => x.id)).size, l.length);
});
