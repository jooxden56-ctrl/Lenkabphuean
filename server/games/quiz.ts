import { INTRO_MS, QUIZ_CATEGORIES, REVEAL_MS, type QuizView } from '../../shared/quiz.ts';
import { UserError } from '../errors.ts';
import { rank, type EngineContext, type GameModule } from './module.ts';

interface Question { category: string; question: string; choices: string[]; answer: number }
interface QuizPlayer {
  id: string; score: number; streak: number; correct: number;
  choice: number | null; answeredAt: number; gained: number;
  absent: boolean; left: boolean;
}
interface QuizState {
  questions: Question[];
  round: number;
  phase: QuizView['phase'];
  phaseStart: number;
  phaseEnd: number;
  answerMs: number;
  players: QuizPlayer[];
}

function ask(s: QuizState, now: number) {
  s.phase = 'question';
  s.phaseStart = now;
  s.phaseEnd = now + s.answerMs;
  for (const p of s.players) Object.assign(p, { choice: null, gained: 0 });
}

function reveal(s: QuizState, now: number) {
  const q = s.questions[s.round];
  for (const p of s.players) {
    const right = p.choice === q.answer;
    p.streak = right ? p.streak + 1 : 0;
    if (right) {
      const speed = 1 - (p.answeredAt - s.phaseStart) / s.answerMs;
      p.gained = 500 + Math.round(500 * Math.max(0, speed)) + Math.min(p.streak - 1, 5) * 50;
      p.correct++;
      p.score += p.gained;
    }
  }
  s.phase = 'reveal';
  s.phaseStart = now;
  s.phaseEnd = now + REVEAL_MS;
}

const everyoneAnswered = (s: QuizState) => {
  const waiting = s.players.filter((p) => !p.left && !p.absent && p.choice === null);
  return waiting.length === 0 && s.players.some((p) => p.choice !== null);
};

export const quiz: GameModule<QuizState, Omit<Question, 'answer'>[]> = {
  meta: {
    id: 'quiz',
    name: 'Quiz Battle',
    tagline: 'ตอบให้ถูก และตอบให้ไวกว่าเพื่อน',
    howTo: [
      'ทุกคนเห็นคำถามพร้อมกัน เลือกคำตอบได้ครั้งเดียว',
      'ตอบถูกได้ 500 แต้ม บวกโบนัสความเร็วสูงสุดอีก 500',
      'ตอบถูกติดกันได้โบนัสเพิ่มข้อละ 50 แต้ม',
    ],
    mode: 'real-time',
    minPlayers: 2,
    maxPlayers: 8,
    options: [
      { key: 'category', label: 'หมวดคำถาม', default: 'all', choices: QUIZ_CATEGORIES },
      { key: 'rounds', label: 'จำนวนข้อ', default: 10, choices: [{ value: 5, label: '5 ข้อ' }, { value: 10, label: '10 ข้อ' }] },
      { key: 'seconds', label: 'เวลาต่อข้อ', default: 15, choices: [{ value: 10, label: '10 วินาที' }, { value: 15, label: '15 วินาที' }, { value: 20, label: '20 วินาที' }] },
    ],
  },
  resumable: true,

  async prepare(db, options) {
    const { rows } = await db.query(
      `select category, question, choices from lenkabphuean.quiz_questions
       where $1 = 'all' or category = $1 order by random() limit $2`,
      [options.category, options.rounds]);
    if (rows.length < Number(options.rounds)) throw new UserError('คำถามในหมวดนี้มีไม่พอ ลองลดจำนวนข้อ');
    return rows as Omit<Question, 'answer'>[];
  },

  create(ids, options, prepared, ctx) {
    const questions = prepared.map((q) => {
      const order = [0, 1, 2, 3];
      for (let i = 3; i > 0; i--) {
        const j = ctx.random(i + 1);
        [order[i], order[j]] = [order[j], order[i]];
      }
      return { ...q, choices: order.map((i) => q.choices[i]), answer: order.indexOf(0) };
    });
    return {
      questions, round: 0, phase: 'intro',
      phaseStart: ctx.now, phaseEnd: ctx.now + INTRO_MS,
      answerMs: Number(options.seconds) * 1000,
      players: ids.map((id) => ({
        id, score: 0, streak: 0, correct: 0, choice: null, answeredAt: 0, gained: 0, absent: false, left: false,
      })),
    };
  },

  action(s, playerId, action, ctx) {
    const a = action as { type?: unknown; choice?: unknown; round?: unknown } | null;
    const p = s.players.find((x) => x.id === playerId);
    if (!p || a?.type !== 'answer' || ![0, 1, 2, 3].includes(a.choice as number)) throw new UserError('คำตอบไม่ถูกต้อง');
    if (s.phase !== 'question' || a.round !== s.round || ctx.now >= s.phaseEnd) throw new UserError('หมดเวลาข้อนี้แล้ว');
    if (p.choice !== null) throw new UserError('คุณตอบข้อนี้ไปแล้ว');
    p.choice = a.choice as number;
    p.answeredAt = ctx.now;
    if (everyoneAnswered(s)) reveal(s, ctx.now);
  },

  advance(s, ctx) {
    if (s.phase === 'done' || ctx.now < s.phaseEnd) return;
    if (s.phase === 'intro') ask(s, ctx.now);
    else if (s.phase === 'question') reveal(s, ctx.now);
    else if (s.round + 1 < s.questions.length) {
      s.round++;
      ask(s, ctx.now);
    } else s.phase = 'done';
  },
  wakeAt: (s) => (s.phase === 'done' ? null : s.phaseEnd),

  setPresence(s, playerId, presence, ctx: EngineContext) {
    const p = s.players.find((x) => x.id === playerId);
    if (!p) return;
    p.absent = presence !== 'here';
    if (presence === 'left') p.left = true;
    if (s.phase === 'question' && everyoneAnswered(s)) reveal(s, ctx.now);
  },

  view(s, viewerId): QuizView {
    const q = s.questions[s.round];
    const open = s.phase === 'reveal' || s.phase === 'done';
    return {
      phase: s.phase, round: s.round, rounds: s.questions.length,
      phaseStart: s.phaseStart, phaseEnd: s.phaseEnd,
      category: q.category,
      question: s.phase === 'intro' ? '' : q.question,
      choices: s.phase === 'intro' ? [] : q.choices,
      answer: open ? q.answer : null,
      myChoice: s.players.find((p) => p.id === viewerId)?.choice ?? null,
      players: s.players.map((p) => ({
        id: p.id, score: p.score, streak: p.streak, answered: p.choice !== null,
        absent: p.absent, left: p.left, choice: open ? p.choice : null, gained: open ? p.gained : 0,
      })),
    };
  },

  isOver: (s) => s.phase === 'done',
  standings: (s) => rank(s.players, (a, b) => b.score - a.score).map((p) => ({
    playerId: p.id, placement: p.placement, score: p.score,
    detail: p.left ? 'ออกกลางเกม' : `ตอบถูก ${p.correct} ข้อ`,
  })),
};
