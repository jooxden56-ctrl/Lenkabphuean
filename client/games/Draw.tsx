import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { BOARD_H, BOARD_W, BRUSHES, INKS, MAX_NUMBERS, type DrawView } from '../../shared/draw.ts';
import { report, send, toast, useStore } from '../store.ts';
import { Avatar, Button, useClock } from '../ui/kit.tsx';
import { tone } from '../ui/sound.ts';
import type { GameProps } from '../pages/Room.tsx';
import { Painter, board, drawOp } from './drawBoard.ts';

const INK_NAMES = ['กรมท่า', 'ขาว ใช้ลบ', 'เทา', 'แดง', 'ส้ม', 'เหลือง', 'เขียว', 'ฟ้า', 'น้ำเงิน', 'ม่วง', 'ชมพู', 'น้ำตาล', 'เนื้อ', 'สีรุ้ง'];
const act = (action: object) => send('game:action', { action });

function Board({ canDraw, ink, brush }: { canDraw: boolean; ink: number; brush: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pen = useRef<{ id: number; last: [number, number]; wait: number[] } | null>(null);
  useEffect(() => {
    const painter = new Painter(canvas.current!);
    let frame = 0;
    const loop = () => { painter.paint(); frame = requestAnimationFrame(loop); };
    loop();
    // รวมจุดที่ลากแล้วส่งวินาทีละ 20 ครั้ง
    const timer = setInterval(flush, 50);
    return () => { cancelAnimationFrame(frame); clearInterval(timer); };
  }, []);
  useEffect(() => { if (!canDraw) pen.current = null; }, [canDraw]);
  const flush = () => {
    const p = pen.current;
    while (p?.wait.length) drawOp({ t: 'move', p: p.wait.splice(0, 200) }, false);
  };
  const spot = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvas.current!.getBoundingClientRect(), fit = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v * max)));
    return [fit((e.clientX - r.left) / r.width, BOARD_W), fit((e.clientY - r.top) / r.height, BOARD_H)];
  };
  const full = () => board.strokes.reduce((n, s) => n + s.p.length, 0) > MAX_NUMBERS - 1500;
  const down = (e: PointerEvent) => {
    if (!canDraw || pen.current || e.button) return;
    if (full()) return toast('รูปนี้ละเอียดเต็มที่แล้ว ลบบางเส้นก่อน');
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = spot(e);
    pen.current = { id: e.pointerId, last: [x, y], wait: [] };
    drawOp({ t: 'begin', c: ink, w: brush, x, y });
  };
  const move = (e: PointerEvent) => {
    const p = pen.current;
    let stroke = board.strokes.at(-1);
    if (!p || p.id !== e.pointerId || !stroke) return;
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of all.length ? all : [e]) {
      const [x, y] = spot(ev);
      if (Math.hypot(x - p.last[0], y - p.last[1]) < 4) continue;
      // เส้นยาวมากแบ่งเป็นเส้นใหม่ต่อจากจุดเดิม
      if (stroke.p.length > 1200) {
        flush();
        if (full()) { pen.current = null; return toast('รูปนี้ละเอียดเต็มที่แล้ว ลบบางเส้นก่อน'); }
        drawOp({ t: 'begin', c: ink, w: brush, x: p.last[0], y: p.last[1] });
        stroke = board.strokes.at(-1)!;
      }
      p.last = [x, y];
      p.wait.push(x, y);
      stroke.p.push(x, y);
    }
  };
  const up = (e: PointerEvent) => { if (pen.current?.id === e.pointerId) { flush(); pen.current = null; } };
  return <canvas ref={canvas} className={canDraw ? 'draw-canvas mine' : 'draw-canvas'} aria-label="กระดานวาดรูป" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />;
}

export function DrawGame({ players, meId }: GameProps) {
  const view = useStore((s) => s.game!.view) as DrawView;
  const now = useClock(250);
  const [ink, setInk] = useState(0);
  const [brush, setBrush] = useState(1);
  const [text, setText] = useState('');
  const feed = useRef<HTMLUListElement>(null);
  const user = (id: string) => players.find((p) => p.user.id === id);
  const name = (id: string) => (id === meId ? 'คุณ' : user(id)?.user.displayName ?? 'ผู้เล่นที่ออกไป');
  const mine = view.drawer === meId, me = view.players.find((p) => p.id === meId), drawing = view.phase === 'draw';
  const left = Math.max(0, view.deadline - now), ranked = [...view.players].sort((a, b) => b.score - a.score);
  const last = view.feed.at(-1);

  useEffect(() => { feed.current?.scrollTo({ top: feed.current.scrollHeight }); }, [last?.id]);
  useEffect(() => {
    if (last?.kind === 'right') [523, 659, 784].forEach((f, i) => tone(f, i * 0.08, 0.3, 0.12, 'triangle'));
    if (last?.kind === 'close') tone(440, 0, 0.2, 0.1, 'triangle', 1.2);
  }, [last?.id]);
  useEffect(() => {
    setText('');
    if (view.phase === 'pick' && mine) [392, 523].forEach((f, i) => tone(f, i * 0.12, 0.35, 0.14, 'triangle'));
    if (view.phase === 'reveal') [659, 523, 587, 784].forEach((f, i) => tone(f, i * 0.1, 0.4, 0.1, 'triangle'));
  }, [view.phase, view.turn]);
  const seconds = Math.ceil(left / 1000);
  useEffect(() => { if (drawing && seconds <= 5 && seconds > 0) tone(880, 0, 0.08, 0.08, 'square'); }, [seconds, drawing]);

  const guess = async (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    setText('');
    try { await act({ type: 'guess', text: clean }); } catch (err) { setText(clean); report(err); }
  };

  return (
    <div className="draw">
      <header className="draw-head">
        <span>รอบ {view.round}/{view.rounds}</span>
        <div className="draw-word" aria-label={mine && view.word ? `คำที่ต้องวาด ${view.word}` : `คำมี ${view.mask.filter((c) => c !== ' ').length} ตัวอักษร`}>
          {view.phase === 'pick' ? <b>{mine ? 'เลือกคำที่จะวาด' : `${name(view.drawer)} กำลังเลือกคำ`}</b>
            : view.word ? <><small>{mine && drawing ? 'วาดคำว่า' : 'คำตอบ'}</small><b>{view.word}</b></>
            : view.mask.map((c, i) => (c === ' ' ? <i key={i} className="gap" /> : <i key={i} className={c ? 'open' : ''}>{c}</i>))}
        </div>
        <strong className={seconds <= 10 && drawing ? 'hurry' : ''}>{view.phase === 'done' ? '' : seconds}</strong>
      </header>

      <ol className="draw-players">
        {ranked.map((p) => {
          const u = user(p.id);
          return (
            <li key={p.id} className={`${p.guessed ? 'got' : ''} ${p.absent || p.left ? 'away' : ''} ${p.id === meId ? 'mine' : ''}`}>
              {u && <Avatar avatar={u.user.avatar} frame={u.user.look.frame} color={u.color} size={38} />}
              <b>{name(p.id)}</b><span>{p.score}{p.gained > 0 && <em>+{p.gained}</em>}</span>
              {p.id === view.drawer && view.phase !== 'done' && <svg viewBox="0 0 24 24" role="img" aria-label="กำลังวาด"><path d="M4 20l1-5L16 4l4 4L9 19z" /></svg>}
            </li>
          );
        })}
      </ol>

      <div className="draw-stage">
        <Board canDraw={mine && drawing} ink={ink} brush={brush} />
        {view.choices && (
          <div className="draw-over"><p>เลือกหนึ่งคำแล้ววาดให้เพื่อนทาย</p>
            {view.choices.map((w, i) => <Button key={w} kind={(['go', 'main', 'play'] as const)[i]} onClick={() => act({ type: 'pick', index: i })}>{w}<small>{['ง่าย', 'กลาง', 'ยาก'][i]}</small></Button>)}
          </div>
        )}
        {view.phase === 'pick' && !mine && <div className="draw-over wait">{user(view.drawer) && <Avatar avatar={user(view.drawer)!.user.avatar} frame={user(view.drawer)!.user.look.frame} size={84} />}<p>เตรียมทายได้เลย</p></div>}
        {(view.phase === 'reveal' || view.phase === 'done') && (
          <div className="draw-reveal" role="status"><span>คำตอบคือ</span><strong>{view.word}</strong><small>{view.players.some((p) => p.guessed) ? `ทายถูก ${view.players.filter((p) => p.guessed).length} คน` : 'รอบนี้ไม่มีใครทายถูก'}</small></div>
        )}
      </div>

      {mine && drawing ? (
        <div className="draw-tools">
          <div className="draw-inks" role="group" aria-label="สี">{INKS.map((c, i) => <button key={c} aria-label={INK_NAMES[i]} aria-pressed={ink === i} onClick={() => setInk(i)}><i style={{ background: c === 'rainbow' ? 'conic-gradient(#FF5B5B, #FFD93C, #3DDC84, #3CC8FF, #A56BFF, #FF5B5B)' : c }} /></button>)}</div>
          <div className="draw-brushes" role="group" aria-label="ขนาดเส้น">{BRUSHES.map((b, i) => <button key={b} aria-label={`เส้นขนาด ${i + 1}`} aria-pressed={brush === i} onClick={() => setBrush(i)}><i style={{ width: 6 + i * 7, height: 6 + i * 7 }} /></button>)}
            <button onClick={() => drawOp({ t: 'undo' })} aria-label="ย้อนหนึ่งเส้น"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg></button>
            <button onClick={() => drawOp({ t: 'clear' })} aria-label="ล้างกระดาน"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg></button>
          </div>
        </div>
      ) : me && !mine && (
        <form className="draw-guess" onSubmit={guess}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={60} disabled={!drawing || me.guessed} placeholder={me.guessed ? 'ทายถูกแล้ว รอเพื่อนคนอื่น' : drawing ? 'พิมพ์คำตอบ' : 'รอคนวาดเริ่ม'} aria-label="คำตอบ" autoComplete="off" enterKeyHint="send" />
          <button className="btn btn-go" type="submit" disabled={!drawing || me.guessed}>ทาย</button>
        </form>
      )}
      <ul className="draw-feed" ref={feed} aria-live="polite">
        {view.feed.map((g) => <li key={g.id} className={g.kind}>{g.kind === 'right' ? <><b>{name(g.by)}</b> ทายถูกแล้ว!</> : g.kind === 'close' ? <><b>{g.text}</b> ใกล้มากแล้ว!</> : <><b>{name(g.by)}</b> {g.text}</>}</li>)}
      </ul>
    </div>
  );
}
