import { BOARD_H, BOARD_W, BRUSHES, INKS, MAX_NUMBERS, applyOp, type DrawOp, type DrawPlayer, type DrawView, type Guess, type Stroke } from '../../shared/draw.ts';
import { UserError } from '../errors.ts';
import { WORDS } from './drawWords.ts';
import { rank, type EngineContext, type GameModule } from './module.ts';

const PICK_MS = 14_000, REVEAL_MS = 6_000, FEED_KEEP = 40;
interface State {
  players: (DrawPlayer & { lastGuess: number })[]; order: string[]; turn: number; rounds: number; drawMs: number;
  phase: DrawView['phase']; deadline: number; phaseMs: number; choices: string[]; word: string; hints: number[]; used: string[];
  strokes: Stroke[]; numbers: number; feed: (Guess & { only?: string })[]; ids: number; penDown: boolean;
}

const segments = new Intl.Segmenter('th', { granularity: 'grapheme' });
const letters = (w: string) => [...segments.segment(w)].map((x) => x.segment);
/** เทียบคำตอบโดยไม่สนช่องว่างและตัวพิมพ์ */
export const plain = (t: string) => t.normalize('NFC').toLowerCase().replaceAll('\u0E4D\u0E32', '\u0E33').replace(/[\s\u200B-\u200D.\-!?]/g, '');
const loose = (t: string) => plain(t).replace(/[\u0E47-\u0E4E]/g, '');
/** ต่างกันไม่เกินหนึ่งตัวอักษร หรือผิดแค่วรรณยุกต์ */
export function nearly(guess: string, word: string) {
  const a = loose(guess), b = loose(word);
  if (a === b) return true;
  if (b.length < 3 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, miss = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++miss > 1) return false;
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return miss + (a.length - i) + (b.length - j) <= 1;
}

const drawerId = (s: State) => s.order[s.turn % s.order.length];
const player = (s: State, id: string) => s.players.find((p) => p.id === id);
const phase = (s: State, name: State['phase'], ms: number, now: number) => { s.phase = name; s.phaseMs = ms; s.deadline = now + ms; };

function startTurn(s: State, ctx: EngineContext) {
  // ข้ามคนที่ออกไปแล้ว
  while (s.turn < s.order.length * s.rounds && player(s, drawerId(s))!.left) s.turn++;
  if (s.turn >= s.order.length * s.rounds) { s.phase = 'done'; return; }
  s.choices = WORDS.map((group) => { const free = group.filter((w) => !s.used.includes(w)), from = free.length ? free : group; return from[ctx.random(from.length)]; });
  s.word = ''; s.hints = []; s.strokes = []; s.numbers = 0; s.feed = []; s.penDown = false;
  for (const p of s.players) { p.guessed = false; p.gained = 0; }
  phase(s, 'pick', player(s, drawerId(s))!.absent ? 1500 : PICK_MS, ctx.now);
}
function choose(s: State, index: number, ctx: EngineContext) {
  s.word = s.choices[index];
  s.used.push(s.word);
  phase(s, 'draw', s.drawMs, ctx.now);
}
function reveal(s: State, now: number) {
  for (const p of s.players) p.score += p.gained;
  phase(s, 'reveal', REVEAL_MS, now);
}
/** เวลาที่จะเปิดตัวอักษรใบ้ตัวถัดไป */
function nextHint(s: State) {
  const n = letters(s.word).filter((c) => c.trim()).length, allowed = n >= 6 ? 3 : n >= 4 ? 2 : n >= 3 ? 1 : 0;
  return s.phase === 'draw' && s.hints.length < allowed ? s.deadline - s.phaseMs * [0.55, 0.32, 0.15][s.hints.length] : null;
}
const everyoneGuessed = (s: State) => {
  const others = s.players.filter((p) => p.id !== drawerId(s) && !p.absent && !p.left);
  return others.length > 0 && others.every((p) => p.guessed);
};

const whole = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
/** รับเฉพาะคำสั่งวาดที่รูปแบบถูกต้อง และตัดข้อมูลส่วนเกินทิ้ง */
function cleanOp(s: State, op: any): DrawOp {
  if (op?.t === 'begin' && whole(op.c, INKS.length - 1) && whole(op.w, BRUSHES.length - 1) && whole(op.x, BOARD_W) && whole(op.y, BOARD_H)) return { t: 'begin', c: op.c, w: op.w, x: op.x, y: op.y };
  if (op?.t === 'move' && s.penDown && Array.isArray(op.p) && op.p.length % 2 === 0 && op.p.length > 0 && op.p.length <= 200 && op.p.every((n: unknown, i: number) => whole(n, i & 1 ? BOARD_H : BOARD_W))) return { t: 'move', p: op.p };
  if (op?.t === 'undo' || op?.t === 'clear') return { t: op.t };
  throw new UserError('วาดไม่ได้');
}

export const draw: GameModule<State> = {
  meta: {
    id: 'draw', name: 'วาดรูปทายคำ', tagline: 'คนหนึ่งวาด ที่เหลือแย่งกันทาย ยิ่งไวยิ่งได้แต้ม',
    howTo: ['ผลัดกันเป็นคนวาด เลือกหนึ่งคำจากสามคำแล้ววาดให้เพื่อนทาย', 'พิมพ์คำตอบในช่องทาย ทายถูกก่อนได้แต้มมากกว่า', 'คนวาดได้แต้มทุกครั้งที่มีคนทายถูก', 'เวลาผ่านไปจะมีตัวอักษรใบ้ ห้ามเขียนตัวหนังสือในรูปนะ'],
    mode: 'turn-based', minPlayers: 3, maxPlayers: 8,
    options: [
      { key: 'rounds', label: 'วาดคนละกี่รอบ', default: 2, choices: [{ value: 1, label: '1 รอบ' }, { value: 2, label: '2 รอบ' }, { value: 3, label: '3 รอบ' }] },
      { key: 'seconds', label: 'เวลาวาด', default: 80, choices: [{ value: 50, label: '50 วินาที' }, { value: 80, label: '80 วินาที' }, { value: 120, label: '120 วินาที' }] },
    ],
  },
  resumable: true,
  create(ids, options, _prepared, ctx) {
    const order = [...ids];
    for (let i = order.length - 1; i > 0; i--) { const k = ctx.random(i + 1); [order[i], order[k]] = [order[k], order[i]]; }
    const s: State = {
      players: order.map((id) => ({ id, score: 0, gained: 0, guessed: false, absent: false, left: false, lastGuess: 0 })), order, turn: 0, rounds: Number(options.rounds), drawMs: Number(options.seconds) * 1000,
      phase: 'pick', deadline: 0, phaseMs: 0, choices: [], word: '', hints: [], used: [], strokes: [], numbers: 0, feed: [], ids: 0, penDown: false,
    };
    startTurn(s, ctx);
    return s;
  },
  action(s, playerId, action, ctx) {
    const a = action as { type?: unknown; index?: unknown; op?: unknown; text?: unknown } | null, mine = drawerId(s) === playerId, me = player(s, playerId)!;
    if (a?.type === 'pick') {
      if (!mine || s.phase !== 'pick') throw new UserError('ยังเลือกคำไม่ได้');
      if (!whole(a.index, 2)) throw new UserError('เลือกคำจากสามคำนี้');
      return choose(s, a.index, ctx);
    }
    if (a?.type === 'draw') {
      if (!mine || s.phase !== 'draw') throw new UserError('ยังไม่ถึงตาคุณวาด');
      const op = cleanOp(s, a.op), size = op.t === 'move' ? op.p.length : 2;
      if ((op.t === 'begin' || op.t === 'move') && s.numbers + size > MAX_NUMBERS) throw new UserError('รูปนี้ละเอียดเต็มที่แล้ว ลบบางเส้นก่อน');
      if (op.t === 'undo') s.numbers -= s.strokes.at(-1)?.p.length ?? 0; else if (op.t === 'clear') s.numbers = 0; else s.numbers += size;
      s.penDown = op.t === 'begin' || (op.t === 'move' && s.penDown);
      applyOp(s.strokes, op);
      return { relay: { turn: s.turn, op } };
    }
    if (a?.type === 'guess') {
      const text = String(a.text ?? '').trim().slice(0, 60);
      if (s.phase !== 'draw') throw new UserError('ยังไม่ถึงเวลาทาย');
      if (mine) throw new UserError('คนวาดทายไม่ได้');
      if (me.guessed) throw new UserError('คุณทายถูกแล้ว');
      if (!text) throw new UserError('พิมพ์คำตอบก่อน');
      if (ctx.now - me.lastGuess < 400) throw new UserError('ทายเร็วเกินไป');
      me.lastGuess = ctx.now;
      const right = plain(text) === plain(s.word), close = !right && nearly(text, s.word);
      s.feed = [...s.feed, { id: ++s.ids, by: playerId, text: right ? '' : text, kind: right ? 'right' : close ? 'close' : 'wrong', only: close ? playerId : undefined } as State['feed'][number]].slice(-FEED_KEEP);
      if (!right) return;
      const first = !s.players.some((p) => p.guessed);
      me.guessed = true;
      me.gained = 50 + Math.round(100 * Math.max(0, s.deadline - ctx.now) / s.phaseMs) + (first ? 25 : 0);
      player(s, drawerId(s))!.gained += 30;
      if (everyoneGuessed(s)) reveal(s, ctx.now);
      return;
    }
    throw new UserError('ทำแบบนั้นไม่ได้');
  },
  advance(s, ctx) {
    if (s.phase === 'done') return;
    const hint = nextHint(s);
    if (hint !== null && ctx.now >= hint) {
      const free = letters(s.word).map((c, i) => (c.trim() && !s.hints.includes(i) ? i : -1)).filter((i) => i >= 0);
      s.hints.push(free[ctx.random(free.length)]);
      return;
    }
    if (ctx.now < s.deadline) return;
    if (s.phase === 'pick') return choose(s, ctx.random(3), ctx);
    if (s.phase === 'draw') return reveal(s, ctx.now);
    s.turn++;
    startTurn(s, ctx);
  },
  wakeAt: (s) => (s.phase === 'done' ? null : Math.min(s.deadline, nextHint(s) ?? Infinity)),
  setPresence(s, playerId, presence, ctx) {
    const p = player(s, playerId);
    if (!p) return;
    p.absent = presence !== 'here';
    p.left ||= presence === 'left';
    if (s.phase === 'done' || s.phase === 'reveal') return;
    // คนวาดออกไปแล้ว เฉลยแล้วเริ่มตาถัดไป หลุดชั่วคราวยังรอกลับมาวาดต่อได้
    if (p.left && drawerId(s) === playerId) { if (s.phase === 'pick') s.word = s.choices[0]; return reveal(s, ctx.now); }
    if (s.phase === 'draw' && everyoneGuessed(s)) reveal(s, ctx.now);
  },
  checkChat(s, _playerId, text) {
    if (s.phase === 'draw' && plain(text).includes(plain(s.word))) throw new UserError('ข้อความนี้เฉลยคำตอบ ใช้ช่องทายแทน');
  },
  view(s, viewer, full): DrawView {
    const drawer = drawerId(s) ?? s.order[0], me = viewer ? player(s, viewer) : undefined, open = s.phase === 'reveal' || s.phase === 'done';
    const knows = open || viewer === drawer || !!me?.guessed;
    return {
      players: s.players.map(({ lastGuess: _l, ...p }) => p), drawer, turn: s.turn, turns: s.order.length * s.rounds, round: Math.min(s.rounds, Math.floor(s.turn / s.order.length) + 1), rounds: s.rounds,
      phase: s.phase, deadline: s.deadline, phaseMs: s.phaseMs, choices: s.phase === 'pick' && viewer === drawer ? s.choices : null,
      word: s.word && knows ? s.word : null, mask: letters(s.word).map((c, i) => (!c.trim() ? ' ' : knows || s.hints.includes(i) ? c : null)),
      feed: s.feed.filter((g) => !g.only || g.only === viewer).map(({ only: _o, ...g }) => g), strokes: full ? s.strokes : undefined,
    };
  },
  isOver: (s) => s.phase === 'done',
  standings: (s) => rank(s.players, (a, b) => b.score - a.score).map((p) => ({ playerId: p.id, placement: p.placement, score: p.score, detail: p.left ? 'ออกกลางเกม' : `${p.score} แต้ม` })),
};
