import { useEffect, useState } from 'react';
import { QUIZ_CATEGORIES, type QuizView } from '../../shared/quiz.ts';
import { report, send, useStore } from '../store.ts';
import { Avatar, useClock } from '../ui/kit.tsx';
import type { GameProps } from '../pages/Room.tsx';

const CHOICES = [
  { color: '#E23B4E', shape: <path d="M12 3l10 18H2z" /> },
  { color: '#2F5BFF', shape: <path d="M12 2l10 10-10 10L2 12z" /> },
  { color: '#C77700', shape: <circle cx="12" cy="12" r="10" /> },
  { color: '#0E8A50', shape: <rect x="3" y="3" width="18" height="18" rx="2" /> },
];

export function QuizGame({ players, meId }: GameProps) {
  const view = useStore((s) => s.game!.view) as QuizView;
  const now = useClock(100);
  const [picked, setPicked] = useState<{ round: number; choice: number } | null>(null);
  const mine = view.myChoice ?? (picked?.round === view.round ? picked.choice : null);
  const left = Math.max(0, view.phaseEnd - now);
  const open = view.phase === 'question';
  const answer = async (choice: number) => {
    if (!open || mine !== null) return;
    setPicked({ round: view.round, choice });
    try { await send('game:action', { action: { type: 'answer', round: view.round, choice } }); } catch (err) { setPicked(null); report(err); }
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || !'1234'.includes(e.key)) return;
      void answer(Number(e.key) - 1);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const me = view.players.find((p) => p.id === meId);
  const board = [...view.players].sort((a, b) => b.score - a.score);
  if (view.phase === 'intro') {
    return <div className="quiz quiz-intro"><h2>{view.rounds} ข้อ เตรียมตัว</h2><strong key={Math.ceil(left / 1000)}>{Math.max(1, Math.ceil(left / 1000))}</strong></div>;
  }
  const verdict = view.answer === null ? null
    : me?.choice === view.answer ? `ถูกต้อง +${me?.gained}` : me?.choice === null ? 'ไม่ทันตอบข้อนี้' : 'ยังไม่ใช่ ข้อหน้าเอาใหม่';
  return (
    <div className="quiz">
      <div className="quiz-head">
        <span>ข้อ {view.round + 1} จาก {view.rounds}</span>
        <span>{QUIZ_CATEGORIES.find((c) => c.value === view.category)?.label}</span>
      </div>
      <div className={left < 4000 && open ? 'timer hurry' : 'timer'}><i style={{ width: open ? `${(left / (view.phaseEnd - view.phaseStart)) * 100}%` : '0%' }} /></div>
      <h2 className="quiz-question">{view.question}</h2>
      <div className="quiz-choices">
        {view.choices.map((c, i) => {
          const state = view.answer === null ? (mine === null ? '' : mine === i ? 'picked' : 'dim') : i === view.answer ? 'right' : mine === i ? 'wrong' : 'dim';
          return (
            <button key={`${view.round}-${i}`} className={state} style={{ background: CHOICES[i].color }} aria-disabled={!open || mine !== null} onClick={() => answer(i)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">{CHOICES[i].shape}</svg>
              <span>{c}</span>
              {state === 'right' && <em>คำตอบที่ถูก</em>}{state === 'wrong' && <em>คุณตอบ</em>}
            </button>
          );
        })}
      </div>
      <p className="quiz-verdict" role="status">{verdict ?? (mine !== null ? 'ส่งคำตอบแล้ว รอคนอื่น' : ' ')}</p>
      <ol className="quiz-board">
        {board.map((p) => {
          const u = players.find((x) => x.user.id === p.id);
          return (
            <li key={p.id} className={`${p.id === meId ? 'mine' : ''} ${p.left || p.absent ? 'away' : ''} ${p.answered && open ? 'answered' : ''}`}>
              {u && <Avatar avatar={u.user.avatar} color={u.color} size={36} />}
              <b>{p.id === meId ? 'คุณ' : u?.user.displayName ?? 'ออกแล้ว'}</b>
              <span>{p.score.toLocaleString()}</span>
              <small>{p.left ? 'ออกแล้ว' : p.absent ? 'หลุด' : open && p.answered ? 'ตอบแล้ว' : p.gained ? `+${p.gained}` : p.streak > 1 ? `ถูก ${p.streak} ข้อติด` : ''}</small>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
