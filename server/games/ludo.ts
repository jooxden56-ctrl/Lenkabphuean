import {
  armsFor, goalStep, isSafeCell, ringCell, seatArms,
  type LudoMove, type LudoPhase, type LudoPlayer, type LudoView,
} from '../../shared/ludo.ts';
import { UserError } from '../errors.ts';
import { rank, type EngineContext, type GameModule } from './module.ts';

const TURN_MS = 20_000;
const AWAY_MS = 1_200;
const PASS_MS = 1_800;
// เผื่อเวลาให้ลูกเต๋าบนจอกลิ้งจนหยุดก่อน
const FORCED_MOVE_MS = 1_300;

interface LudoState {
  arms: number;
  players: LudoPlayer[];
  turn: number;
  phase: LudoPhase;
  dice: number | null;
  rollSeq: number;
  sixes: number;
  movable: number[];
  deadline: number;
  lastMove: LudoMove | null;
}

const current = (s: LudoState) => s.players[s.turn];

function movableTokens(s: LudoState, dice: number) {
  const goal = goalStep(s.arms);
  return current(s).tokens.flatMap((step, i) => {
    if (step === goal) return [];
    if (step < 0) return dice === 6 ? [i] : [];
    return step + dice <= goal ? [i] : [];
  });
}

function startRoll(s: LudoState, now: number) {
  s.phase = 'roll';
  s.movable = [];
  s.deadline = now + (current(s).absent ? AWAY_MS : TURN_MS);
}

function nextTurn(s: LudoState, now: number) {
  s.sixes = 0;
  s.dice = null;
  for (let i = 0; i < s.players.length; i++) {
    s.turn = (s.turn + 1) % s.players.length;
    if (!current(s).left) break;
  }
  startRoll(s, now);
}

function roll(s: LudoState, ctx: EngineContext) {
  const dice = ctx.random(6) + 1;
  s.dice = dice;
  s.rollSeq++;
  s.sixes = dice === 6 ? s.sixes + 1 : 0;
  s.movable = s.sixes === 3 ? [] : movableTokens(s, dice);
  if (!s.movable.length) {
    s.phase = 'pass';
    s.deadline = ctx.now + PASS_MS;
    return;
  }
  s.phase = 'move';
  // เหลือทางเลือกเดียว (รวมถึงหมากหลายตัวที่ยืนช่องเดียวกัน) เดินให้เลย
  const distinct = new Set(s.movable.map((t) => current(s).tokens[t]));
  s.deadline = ctx.now + (distinct.size === 1 ? FORCED_MOVE_MS : current(s).absent ? AWAY_MS : TURN_MS);
}

function targets(s: LudoState, token: number) {
  const me = current(s);
  const from = me.tokens[token];
  const to = from < 0 ? 0 : from + s.dice!;
  const cell = ringCell(s.arms, me.arm, to);
  const captured: LudoMove['captured'] = [];
  if (cell !== null && !isSafeCell(cell)) {
    for (const other of s.players) {
      if (other === me) continue;
      other.tokens.forEach((step, i) => {
        if (ringCell(s.arms, other.arm, step) === cell) captured.push({ playerId: other.id, token: i, from: step });
      });
    }
  }
  return { from, to, captured };
}

function move(s: LudoState, token: number, now: number) {
  const me = current(s);
  const { from, to, captured } = targets(s, token);
  me.tokens[token] = to;
  for (const c of captured) s.players.find((p) => p.id === c.playerId)!.tokens[c.token] = -1;
  s.lastMove = { seq: (s.lastMove?.seq ?? 0) + 1, playerId: me.id, token, from, to, captured };
  const goal = goalStep(s.arms);
  if (me.tokens.every((t) => t === goal)) {
    s.phase = 'done';
    s.movable = [];
    return;
  }
  if (s.dice === 6 || captured.length || to === goal) startRoll(s, now);
  else nextTurn(s, now);
}

/** ตัวเลือกเมื่อหมดเวลาหรือผู้เล่นหลุด: กิน > เข้าเส้นชัย > ออกจากบ้าน > ตัวที่นำอยู่ */
function autoToken(s: LudoState) {
  const goal = goalStep(s.arms);
  const value = (t: number) => {
    const m = targets(s, t);
    return m.captured.length * 1000 + (m.to === goal ? 500 : 0) + (m.from < 0 ? 300 : 0) + m.from;
  };
  return s.movable.reduce((a, b) => (value(b) > value(a) ? b : a));
}

export const ludo: GameModule<LudoState> = {
  meta: {
    id: 'ludo',
    name: 'Ludo',
    tagline: 'ทอยเต๋า ไล่กิน แล้วพาหมากกลับบ้าน',
    howTo: [
      'ทอยได้ 6 จึงนำหมากออกจากบ้านได้ และได้ทอยอีกครั้ง',
      'เดินไปตกช่องเดียวกับคู่แข่ง หมากของเขาต้องกลับบ้าน ยกเว้นช่องรูปดาวและช่องออกตัว',
      'กินได้หรือพาหมากเข้าเส้นชัยได้ ก็ได้ทอยอีกครั้ง แต่ทอยได้ 6 ติดกันสามครั้งจะเสียตา',
      'ต้องทอยได้แต้มพอดีจึงเข้าเส้นชัย ใครพาหมากกลับครบทุกตัวก่อนชนะ',
    ],
    mode: 'turn-based',
    minPlayers: 2,
    maxPlayers: 8,
    options: [{
      key: 'tokens', label: 'หมากต่อคน', default: 2,
      choices: [{ value: 1, label: '1 ตัว (เร็วมาก)' }, { value: 2, label: '2 ตัว' }, { value: 4, label: '4 ตัว (คลาสสิก)' }],
    }],
  },
  resumable: true,

  create(ids, options, _prepared, ctx) {
    const seats = seatArms(ids.length);
    const s: LudoState = {
      arms: armsFor(ids.length),
      players: ids.map((id, i) => ({
        id, arm: seats[i], tokens: Array(Number(options.tokens)).fill(-1), absent: false, left: false,
      })),
      turn: ctx.random(ids.length),
      phase: 'roll', dice: null, rollSeq: 0, sixes: 0, movable: [], deadline: 0, lastMove: null,
    };
    startRoll(s, ctx.now);
    return s;
  },

  action(s, playerId, action, ctx) {
    const a = action as { type?: unknown; token?: unknown } | null;
    if (current(s).id !== playerId) throw new UserError('ยังไม่ถึงตาคุณ');
    if (a?.type === 'roll' && s.phase === 'roll') return roll(s, ctx);
    if (a?.type === 'move' && s.phase === 'move') {
      if (!s.movable.includes(a.token as number)) throw new UserError('หมากตัวนี้เดินไม่ได้');
      return move(s, a.token as number, ctx.now);
    }
    throw new UserError('ตอนนี้ทำแบบนั้นไม่ได้');
  },

  advance(s, ctx) {
    if (s.phase === 'done' || ctx.now < s.deadline) return;
    if (s.phase === 'roll') roll(s, ctx);
    else if (s.phase === 'move') move(s, autoToken(s), ctx.now);
    else nextTurn(s, ctx.now);
  },
  wakeAt: (s) => (s.phase === 'done' ? null : s.deadline),

  setPresence(s, playerId, presence, ctx) {
    const p = s.players.find((x) => x.id === playerId);
    if (!p) return;
    p.absent = presence !== 'here';
    const isTurn = current(s) === p && s.phase !== 'done';
    if (presence === 'left') {
      p.left = true;
      p.tokens = p.tokens.map(() => -1);
      if (isTurn) nextTurn(s, ctx.now);
    } else if (isTurn && (s.phase === 'roll' || s.phase === 'move')) {
      s.deadline = presence === 'away'
        ? Math.min(s.deadline, ctx.now + AWAY_MS)
        : Math.max(s.deadline, ctx.now + TURN_MS / 2);
    }
  },

  view: (s): LudoView => ({
    arms: s.arms, players: s.players, turn: s.turn, phase: s.phase, dice: s.dice,
    rollSeq: s.rollSeq, movable: s.movable, deadline: s.deadline, lastMove: s.lastMove,
  }),

  isOver: (s) => s.phase === 'done',

  standings(s) {
    const goal = goalStep(s.arms);
    const items = s.players.map((p) => ({
      playerId: p.id, left: p.left,
      home: p.tokens.filter((t) => t === goal).length,
      score: p.tokens.reduce((sum, t) => sum + t + 1, 0),
    }));
    return rank(items, (a, b) => b.home - a.home || b.score - a.score).map((i) => ({
      playerId: i.playerId, placement: i.placement, score: i.score,
      detail: i.left ? 'ออกกลางเกม' : `ถึงบ้าน ${i.home} ตัว`,
    }));
  },
};
