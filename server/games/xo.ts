import { XO_MODES, XO_THEMES, layersOf, linesFor, nextToVanish, type XoMode, type XoTheme, type XoView } from '../../shared/xo.ts';
import { UserError } from '../errors.ts';
import { xoBot } from './xoBot.ts';
import { rank, type EngineContext, type GameModule } from './module.ts';

const TURN_MS = 25_000;
const AWAY_MS = 1_800;
const ROUND_END_MS = 5_500;
/** โหมดหมากสลายไม่มีวันเต็มกระดาน จึงตัดเสมอเมื่อยืดเยื้อเกินไป */
const MAX_MOVES = 80;

type XoState = XoView & { moves: number; starter: 0 | 1 };

const other = (p: 0 | 1) => (1 - p) as 0 | 1;

function startTurn(s: XoState, now: number) {
  s.deadline = now + (s.players[s.turn].absent ? AWAY_MS : TURN_MS);
}

function startRound(s: XoState, now: number) {
  s.cells = Array(layersOf(s.mode) * 9).fill(null);
  s.order = [];
  s.line = null;
  s.winner = null;
  s.moves = 0;
  s.turn = s.starter;
  s.phase = 'play';
  for (const p of s.players) p.meteor = s.meteors;
  startTurn(s, now);
}

function endRound(s: XoState, winner: 0 | 1 | null, line: number[] | null, now: number) {
  s.winner = winner;
  s.line = line;
  if (winner !== null) s.players[winner].score++;
  s.phase = 'roundEnd';
  s.deadline = now + ROUND_END_MS;
}

function afterTurn(s: XoState, now: number) {
  s.moves++;
  const line = linesFor(s.mode).find((l) => s.cells[l[0]] !== null && l.every((c) => s.cells[c] === s.cells[l[0]]));
  if (line) return endRound(s, s.cells[line[0]], line, now);
  if (s.cells.every((c) => c !== null) || s.moves >= MAX_MOVES) return endRound(s, null, null, now);
  s.turn = other(s.turn);
  startTurn(s, now);
}

function place(s: XoState, cell: number, now: number) {
  const vanished = nextToVanish(s, s.turn);
  if (vanished !== null) {
    s.cells[vanished] = null;
    s.order = s.order.filter((c) => c !== vanished);
  }
  s.cells[cell] = s.turn;
  s.order.push(cell);
  s.last = { seq: (s.last?.seq ?? 0) + 1, type: 'place', by: s.turn, cell, vanished };
  afterTurn(s, now);
}

function meteor(s: XoState, cell: number, now: number) {
  s.players[s.turn].meteor = false;
  s.cells[cell] = null;
  s.order = s.order.filter((c) => c !== cell);
  s.last = { seq: (s.last?.seq ?? 0) + 1, type: 'meteor', by: s.turn, cell, vanished: null };
  afterTurn(s, now);
}

/** ลงแทนผู้เล่นที่หมดเวลา: ชนะได้ก็ชนะ ต้องกันก็กัน ไม่งั้นสุ่ม */
function autoCell(s: XoState, ctx: EngineContext) {
  const leaving = nextToVanish(s, s.turn);
  const finish = (who: 0 | 1) => linesFor(s.mode).flatMap((l) => {
    const empty = l.filter((c) => s.cells[c] === null);
    return empty.length === 1 && l.every((c) => c === empty[0] || (s.cells[c] === who && !(who === s.turn && c === leaving))) ? empty : [];
  })[0];
  const free = s.cells.flatMap((c, i) => (c === null ? [i] : []));
  return finish(s.turn) ?? finish(other(s.turn)) ?? free[ctx.random(free.length)];
}

export const xo: GameModule<XoState> = {
  meta: {
    id: 'xo',
    name: 'XO 3D',
    tagline: 'XO ที่เรียงได้ทั้งแนวราบ แนวตั้ง และทะลุชั้น',
    howTo: [
      'ผลัดกันวางหมาก เรียงได้ 3 ตัวก่อนชนะตานั้น',
      'คิวบ์ 3 ชั้น: เรียงในชั้นเดียว ทะลุสามชั้น หรือทแยงข้ามชั้นก็ได้ ลากเพื่อหมุนดูรอบกระดาน',
      'หมากสลาย: มีหมากได้คนละ 3 ตัว ลงตัวใหม่แล้วตัวเก่าสุดจะหายไป ตัวที่กำลังจะหายจะกะพริบ',
      'อุกกาบาต: ใช้ทำลายหมากคู่แข่งได้ตาละครั้ง แต่จะเสียตาเดินนั้นไป',
    ],
    mode: 'turn-based',
    minPlayers: 2,
    bots: 'skill',
    maxPlayers: 2,
    options: [
      { key: 'mode', label: 'โหมด', default: 'cube', choices: [...XO_MODES] },
      { key: 'theme', label: 'ฉาก', default: 'random', choices: [{ value: 'random', label: 'สุ่มฉาก' }, ...XO_THEMES] },
      { key: 'target', label: 'ชนะกี่ตา', default: 2, choices: [{ value: 1, label: '1 ตา' }, { value: 2, label: '2 ตา' }, { value: 3, label: '3 ตา' }] },
      { key: 'meteors', label: 'พลังอุกกาบาต', default: 'on', choices: [{ value: 'on', label: 'เปิด' }, { value: 'off', label: 'ปิด' }] },
    ],
  },
  resumable: true,

  create(ids, options, _prepared, ctx) {
    const order = ctx.random(2) ? ids : [...ids].reverse();
    const s: XoState = {
      mode: options.mode as XoMode,
      theme: options.theme === 'random' ? XO_THEMES[ctx.random(XO_THEMES.length)].value : options.theme as XoTheme,
      target: Number(options.target), meteors: options.meteors === 'on',
      players: order.map((id) => ({ id, score: 0, meteor: false, absent: false, left: false })),
      cells: [], order: [], turn: 0, starter: 0, round: 1, phase: 'play', deadline: 0, line: null, winner: null, last: null, moves: 0,
    };
    startRound(s, ctx.now);
    return s;
  },

  action(s, playerId, action, ctx) {
    const a = action as { type?: unknown; cell?: unknown } | null;
    if (s.phase !== 'play') throw new UserError('รอตาใหม่สักครู่');
    if (s.players[s.turn].id !== playerId) throw new UserError('ยังไม่ถึงตาคุณ');
    const cell = a?.cell as number;
    if (!Number.isInteger(cell) || cell < 0 || cell >= s.cells.length) throw new UserError('ช่องไม่ถูกต้อง');
    if (a?.type === 'place') {
      if (s.cells[cell] !== null) throw new UserError('ช่องนี้มีหมากแล้ว');
      return place(s, cell, ctx.now);
    }
    if (a?.type === 'meteor') {
      if (!s.players[s.turn].meteor) throw new UserError('ใช้อุกกาบาตในตานี้ไปแล้ว');
      if (s.cells[cell] !== other(s.turn)) throw new UserError('เลือกหมากของคู่แข่ง');
      return meteor(s, cell, ctx.now);
    }
    throw new UserError('ทำแบบนั้นไม่ได้');
  },

  advance(s, ctx) {
    if (s.phase === 'done' || ctx.now < s.deadline) return;
    if (s.phase === 'play') return place(s, autoCell(s, ctx), ctx.now);
    // เสมอหลายตาติดกันก็จบได้ ไม่เล่นวนไปเรื่อย ๆ
    if (s.players.some((p) => p.score >= s.target) || s.round >= s.target * 2 + 1) {
      s.phase = 'done';
      return;
    }
    s.round++;
    s.starter = other(s.starter);
    startRound(s, ctx.now);
  },
  wakeAt: (s) => (s.phase === 'done' ? null : s.deadline),

  setPresence(s, playerId, presence, ctx) {
    const i = s.players.findIndex((p) => p.id === playerId);
    if (i < 0) return;
    const p = s.players[i];
    p.absent = presence !== 'here';
    p.left ||= presence === 'left';
    if (s.phase !== 'play' || s.turn !== i) return;
    s.deadline = p.absent ? Math.min(s.deadline, ctx.now + AWAY_MS) : Math.max(s.deadline, ctx.now + TURN_MS / 2);
  },

  bot: (s, playerId, level, ctx) => (s.phase === 'play' && s.players[s.turn].id === playerId ? xoBot(s, level, ctx.random) : null),

  view({ moves: _m, starter: _s, ...view }): XoView { return view; },
  isOver: (s) => s.phase === 'done',
  standings: (s) => rank(s.players, (a, b) => b.score - a.score).map((p) => ({
    playerId: p.id, placement: p.placement, score: p.score, detail: p.left ? 'ออกกลางเกม' : `ชนะ ${p.score} ตา`,
  })),
};
