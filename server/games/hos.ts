import {
  HOS_THEMES, applyMove, isKing, legalMoves, sideOf, startBoard,
  type HosCell, type HosMove, type HosTheme, type HosView, type Side,
} from '../../shared/hos.ts';
import { UserError } from '../errors.ts';
import { hosBot } from './hosBot.ts';
import { rank, type EngineContext, type GameModule } from './module.ts';

const AWAY_MS = 2_000;
const OVER_MS = 6_000;
/** จำนวนตาเดินติดกันที่ไม่มีการกินและไม่มีเบี้ยเดิน ก่อนตัดเสมอ (ฝ่ายละ 20 ตา) */
const QUIET_LIMIT = 40;

type HosState = HosView & { quiet: number; seen: Record<string, number>; offered: [number, number]; ply: number };

const other = (s: Side) => (1 - s) as Side;

function startTurn(s: HosState, now: number) {
  s.deadline = now + (s.players[s.turn].absent ? AWAY_MS : s.turnMs);
}
function finish(s: HosState, winner: Side | null, reason: NonNullable<HosView['reason']>, now: number) {
  s.phase = 'over';
  s.winner = winner;
  s.reason = reason;
  s.drawOffer = null;
  s.chain = null;
  s.deadline = now + OVER_MS;
}

function play(s: HosState, move: HosMove, now: number) {
  const side = s.turn, wasMan = !isKing(s.board[move.from]);
  const next = applyMove(s.board, move);
  s.board = next.board;
  s.last = { ...move, seq: (s.last?.seq ?? 0) + 1, by: side, promoted: next.promoted };
  if (move.captured !== null) s.players[side].taken++;
  if (move.captured !== null || wasMan) {
    s.quiet = 0;
    s.seen = {};
  } else s.quiet++;
  if (s.drawOffer === other(side)) s.drawOffer = null;
  s.chain = next.chain;
  if (s.chain !== null) return startTurn(s, now);

  s.ply++;
  s.turn = other(side);
  if (!s.board.some((c) => sideOf(c) === s.turn)) return finish(s, side, 'taken', now);
  if (!legalMoves(s.board, s.turn).length) return finish(s, side, 'stuck', now);
  const key = s.turn + s.board.join('');
  s.seen[key] = (s.seen[key] ?? 0) + 1;
  if (s.seen[key] >= 3) return finish(s, null, 'repeat', now);
  if (s.quiet >= QUIET_LIMIT) return finish(s, null, 'quiet', now);
  startTurn(s, now);
}

const worth = (board: HosCell[], side: Side) => board.reduce((sum: number, c) => (c ? sum + (isKing(c) ? 3 : 1) * (sideOf(c) === side ? 1 : -1) : sum), 0);
/** เดินแทนเมื่อหมดเวลา: มองผลของตาตัวเองและตาตอบโต้ที่แย่ที่สุด */
function autoMove(s: HosState, ctx: EngineContext): HosMove {
  const settle = (board: HosCell[], side: Side, chain: number | null): HosCell[] => {
    let b = board, c = chain;
    while (c !== null) { const m = legalMoves(b, side, c)[0]; ({ board: b, chain: c } = applyMove(b, m)); }
    return b;
  };
  const scored = legalMoves(s.board, s.turn, s.chain).map((move) => {
    const mine = applyMove(s.board, move), after = settle(mine.board, s.turn, mine.chain);
    const replies = legalMoves(after, other(s.turn)).map((r) => { const t = applyMove(after, r); return worth(settle(t.board, other(s.turn), t.chain), s.turn); });
    return { move, score: replies.length ? Math.min(...replies) : 99 };
  });
  const best = Math.max(...scored.map((x) => x.score)), pool = scored.filter((x) => x.score === best);
  return pool[ctx.random(pool.length)].move;
}

export const hos: GameModule<HosState> = {
  meta: {
    id: 'hos',
    name: 'หมากฮอส 3D',
    tagline: 'หมากฮอสไทยแท้ ปั้นตัวหมากทีละชิ้น',
    howTo: [
      'ฝ่ายละ 8 ตัว เบี้ยเดินทแยงไปข้างหน้าทีละช่อง และกินได้เฉพาะข้างหน้า',
      'ถ้ากินได้ต้องกิน กินต่อได้ก็ต้องกินต่อจนสุด ตัวที่ต้องกินจะเรืองแสง',
      'เดินถึงแถวสุดท้ายได้เป็นฮอส เดินทแยงได้ทุกทิศและไกลเท่าที่ทางว่าง แต่กินแล้วต้องหยุดหลังตัวที่กินทันที',
      'กินหมดหรือทำให้อีกฝ่ายไม่มีตาเดินคือชนะ ขอเสมอกันได้ และเสมอเองเมื่อตำแหน่งซ้ำสามครั้งหรือเดินฮอสวนไปมาฝ่ายละ 20 ตา',
    ],
    mode: 'turn-based',
    minPlayers: 2,
    bots: 'skill',
    maxPlayers: 2,
    options: [
      { key: 'theme', label: 'ฉากและชุดหมาก', default: 'random', choices: [{ value: 'random', label: 'สุ่มฉาก' }, ...HOS_THEMES] },
      { key: 'seconds', label: 'เวลาต่อตา', default: 45, choices: [{ value: 20, label: '20 วินาที' }, { value: 45, label: '45 วินาที' }, { value: 90, label: '90 วินาที' }] },
    ],
  },
  resumable: true,

  create(ids, options, _prepared, ctx) {
    const order = ctx.random(2) ? ids : [...ids].reverse();
    const s: HosState = {
      theme: options.theme === 'random' ? HOS_THEMES[ctx.random(HOS_THEMES.length)].value : options.theme as HosTheme,
      turnMs: Number(options.seconds) * 1000,
      players: order.map((id) => ({ id, taken: 0, absent: false, left: false })),
      board: startBoard(), turn: 0, chain: null, phase: 'play', deadline: 0, winner: null, reason: null, drawOffer: null, last: null,
      quiet: 0, seen: {}, offered: [-9, -9], ply: 0,
    };
    startTurn(s, ctx.now);
    return s;
  },

  action(s, playerId, action, ctx) {
    const a = action as { type?: unknown; from?: unknown; to?: unknown } | null;
    const me = s.players.findIndex((p) => p.id === playerId) as Side;
    if (s.phase !== 'play') throw new UserError('เกมจบแล้ว');
    if (a?.type === 'draw') {
      if (s.drawOffer === other(me)) return finish(s, null, 'agreed', ctx.now);
      if (s.drawOffer === me) throw new UserError('ขอเสมอไปแล้ว รออีกฝ่ายตอบ');
      if (s.ply - s.offered[me] < 6) throw new UserError('เพิ่งขอเสมอไป เดินต่ออีกสักหน่อยก่อน');
      s.offered[me] = s.ply;
      s.drawOffer = me;
      return;
    }
    if (a?.type === 'decline') {
      if (s.drawOffer === other(me)) s.drawOffer = null;
      return;
    }
    if (a?.type !== 'move') throw new UserError('ทำแบบนั้นไม่ได้');
    if (s.turn !== me) throw new UserError('ยังไม่ถึงตาคุณ');
    const legal = legalMoves(s.board, me, s.chain), move = legal.find((m) => m.from === a.from && m.to === a.to);
    if (!move) throw new UserError(s.chain !== null ? 'ต้องกินต่อด้วยตัวเดิม' : legal.some((m) => m.captured !== null) ? 'มีตัวที่กินได้ ต้องกินก่อน' : 'เดินช่องนั้นไม่ได้');
    play(s, move, ctx.now);
  },

  advance(s, ctx) {
    if (s.phase === 'done' || ctx.now < s.deadline) return;
    if (s.phase === 'play') play(s, autoMove(s, ctx), ctx.now);
    else s.phase = 'done';
  },
  wakeAt: (s) => (s.phase === 'done' ? null : s.deadline),

  setPresence(s, playerId, presence, ctx) {
    const i = s.players.findIndex((p) => p.id === playerId);
    if (i < 0) return;
    const p = s.players[i];
    p.absent = presence !== 'here';
    p.left ||= presence === 'left';
    if (s.phase !== 'play' || s.turn !== i) return;
    s.deadline = p.absent ? Math.min(s.deadline, ctx.now + AWAY_MS) : Math.max(s.deadline, ctx.now + s.turnMs / 2);
  },

  bot(s, playerId, level, ctx) {
    const me = s.players.findIndex((p) => p.id === playerId) as Side;
    if (s.phase !== 'play') return null;
    const lead = worth(s.board, me);
    if (s.drawOffer === other(me)) return lead <= -2 || (level === 'easy' && lead <= 0) ? { type: 'draw' } : { type: 'decline' };
    if (s.turn !== me) return null;
    const move = hosBot(s.board, me, s.chain, level, ctx.random, (m) => (s.seen[other(me) + applyMove(s.board, m).board.join('')] ?? 0) > 0);
    return { type: 'move', from: move.from, to: move.to };
  },

  view({ quiet: _q, seen: _s, offered: _o, ply: _p, ...view }): HosView { return view; },
  isOver: (s) => s.phase === 'done',
  standings(s) {
    const items = s.players.map((p, i) => ({ ...p, score: p.taken, won: s.winner === i }));
    // เกมที่จบแล้วตัดสินจากผล ไม่ใช่จำนวนตัวที่กิน
    return rank(items, (a, b) => (s.reason ? Number(b.won) - Number(a.won) : b.score - a.score)).map((p) => ({
      playerId: p.id, placement: p.placement, score: p.score, detail: p.left ? 'ออกกลางเกม' : `กินได้ ${p.taken} ตัว`,
    }));
  },
};
