import { BOARDS, JUMP_MS, LAST, ROLL_MS, STEP_MS, jumpsOf, walk, type SnakeBoard, type SnakesView } from '../../shared/snakes.ts';
import { UserError } from '../errors.ts';
import { rank, type EngineContext, type GameModule } from './module.ts';

const TURN_MS = 15_000, AWAY_MS = 1_200, OVER_MS = 5_000;
type State = SnakesView & { streak: number };

const beginTurn = (s: State, now: number) => { s.phase = 'roll'; s.deadline = now + (s.players[s.turn].absent ? AWAY_MS : TURN_MS); };
function nextTurn(s: State, now: number) {
  if (!s.players.some((p) => !p.left)) return;
  do s.turn = (s.turn + 1) % s.players.length; while (s.players[s.turn].left);
  s.streak = 0;
  beginTurn(s, now);
}
function roll(s: State, ctx: EngineContext) {
  const p = s.players[s.turn], dice = Array.from({ length: s.diceCount }, () => ctx.random(6) + 1), sum = dice.reduce((a, b) => a + b, 0);
  const path = walk(p.pos, sum), stop = path.at(-1)!, to = jumpsOf(s.board)[stop];
  p.pos = to ?? stop;
  // ออก 6 หรือลูกเต๋าคู่ได้ทอยอีก ติดกันได้ไม่เกินสองครั้ง
  const lucky = s.diceCount === 1 ? sum === 6 : dice[0] === dice[1], again = lucky && s.streak < 2 && p.pos !== LAST;
  s.streak = again ? s.streak + 1 : 0;
  s.last = { seq: (s.last?.seq ?? 0) + 1, by: p.id, dice, path, jump: to ? { from: stop, to } : null, again };
  s.phase = 'move';
  s.deadline = ctx.now + ROLL_MS + path.length * STEP_MS + (to ? JUMP_MS : 0) + 350;
}

export const snakes: GameModule<State> = {
  meta: {
    id: 'snakes', name: 'บันไดงู 3D', tagline: 'ปีนบันได หนีพญานาค ใครถึงช่อง 100 ก่อนชนะ',
    howTo: ['ผลัดกันทอยลูกเต๋าแล้วเดินตามแต้ม', 'หยุดที่ตีนบันไดได้ปีนขึ้น หยุดที่หัวงูต้องไถลลงไปหาง', 'ออก 6 หรือได้ลูกเต๋าคู่ ได้ทอยอีกครั้ง', 'ต้องถึงช่อง 100 พอดี ถ้าเกินต้องถอยกลับ'],
    mode: 'turn-based', minPlayers: 2, maxPlayers: 8, bots: 'luck',
    options: [
      { key: 'board', label: 'กระดาน', default: 'random', choices: [{ value: 'random', label: 'สุ่มกระดาน' }, ...BOARDS.map(({ value, label }) => ({ value, label }))] },
      { key: 'dice', label: 'ลูกเต๋า', default: 1, choices: [{ value: 1, label: '1 ลูก' }, { value: 2, label: '2 ลูก (จบไว)' }] },
    ],
  },
  sharedView: true,
  resumable: true,
  create(ids, options, _prepared, ctx) {
    const order = [...ids];
    for (let i = order.length - 1; i > 0; i--) { const k = ctx.random(i + 1); [order[i], order[k]] = [order[k], order[i]]; }
    const s: State = {
      board: options.board === 'random' ? BOARDS[ctx.random(BOARDS.length)].value : options.board as SnakeBoard, diceCount: Number(options.dice),
      players: order.map((id) => ({ id, pos: 0, absent: false, left: false })), turn: 0, phase: 'roll', deadline: 0, last: null, winner: null, streak: 0,
    };
    beginTurn(s, ctx.now);
    return s;
  },
  action(s, playerId, action, ctx) {
    if ((action as { type?: unknown } | null)?.type !== 'roll') throw new UserError('ทำแบบนั้นไม่ได้');
    if (s.players[s.turn].id !== playerId) throw new UserError('ยังไม่ถึงตาคุณ');
    if (s.phase !== 'roll') throw new UserError('รอตัวหมากเดินให้เสร็จก่อน');
    roll(s, ctx);
  },
  advance(s, ctx) {
    if (s.phase === 'done' || ctx.now < s.deadline) return;
    if (s.phase === 'roll') return roll(s, ctx);
    if (s.phase === 'over') { s.phase = 'done'; return; }
    if (s.players[s.turn].pos === LAST) { s.winner = s.players[s.turn].id; s.phase = 'over'; s.deadline = ctx.now + OVER_MS; return; }
    if (s.last!.again && !s.players[s.turn].left) return beginTurn(s, ctx.now);
    nextTurn(s, ctx.now);
  },
  wakeAt: (s) => (s.phase === 'done' ? null : s.deadline),
  setPresence(s, playerId, presence, ctx) {
    const i = s.players.findIndex((p) => p.id === playerId);
    if (i < 0) return;
    const p = s.players[i];
    p.absent = presence !== 'here';
    p.left ||= presence === 'left';
    if (s.turn !== i || s.phase !== 'roll') return;
    if (p.left) return nextTurn(s, ctx.now);
    s.deadline = p.absent ? Math.min(s.deadline, ctx.now + AWAY_MS) : Math.max(s.deadline, ctx.now + TURN_MS / 2);
  },
  bot: (s, playerId) => (s.phase === 'roll' && s.players[s.turn].id === playerId ? { type: 'roll' } : null),
  view({ streak: _s, ...view }): SnakesView { return view; },
  isOver: (s) => s.phase === 'done',
  standings: (s) => rank(s.players.map((p) => ({ ...p, score: p.pos })), (a, b) => b.score - a.score).map((p) => ({ playerId: p.id, placement: p.placement, score: p.score, detail: p.left ? 'ออกกลางเกม' : p.score === LAST ? 'ถึงเส้นชัย' : `ช่อง ${p.score}` })),
};
