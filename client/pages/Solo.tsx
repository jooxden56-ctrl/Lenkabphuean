import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { DT, HZ, type SoloGame, type SoloState } from '../../shared/solo/core.ts';
import { SOLO, SOLO_GAMES, type Challenge, type SoloResult, type SoloRow, type SoloScope, type SoloStart } from '../../shared/solo/index.ts';
import { RUN, type RunnerState } from '../../shared/solo/runner.ts';
import type { TowerState } from '../../shared/solo/tower.ts';
import { COOLDOWN, FRUITS, SHAKE, type FruitState } from '../../shared/solo/fruit.ts';
import { api, celebrate, getState, loadToday, refreshMe, report, useStore } from '../store.ts';
import { go } from '../router.ts';
import { Avatar, Button, Coins, Empty, Link, PLAYER_COLORS } from '../ui/kit.tsx';
import { isMuted, music, setMuted, tone } from '../ui/sound.ts';
import { useScene } from '../games/useScene.ts';
import { ShareSheet, type ShareInfo } from '../ui/overlays.tsx';
import type { Phase, SoloScene } from '../solo/scene.ts';
import { RunnerScene, type RunnerSound } from '../solo/runnerScene.ts';
import { STAGES, TowerScene, stageOf } from '../solo/towerScene.ts';
import { FRUIT_COLORS, FruitScene } from '../solo/fruitScene.ts';

const num = (n: number) => n.toLocaleString('en-US');

/** fixed คือตารางของด่านเดียว ไม่มีให้เลือกขอบเขต */
export function SoloBoard({ id, small = false, fixed }: { id: string; small?: boolean; fixed?: SoloMode }) {
  const me = useStore((s) => s.me!);
  const [scope, setScope] = useState<SoloScope>(fixed ? 'daily' : 'all');
  const [rows, setRows] = useState<SoloRow[] | null>(null);
  const dare = fixed?.kind === 'dare' ? fixed.dare.code : '';
  useEffect(() => {
    let live = true;
    setRows(null);
    (dare ? api<Challenge>('GET', `/challenges/${dare}`).then((c) => c.top) : api<SoloRow[]>('GET', `/solo/${id}/board?scope=${scope}`)).then((r) => { if (live) setRows(r); }).catch(report);
    return () => { live = false; };
  }, [id, scope]);
  const scopes: [SoloScope, string][] = [['all', 'ทุกคน'], ['friends', 'เพื่อน'], ['week', '7 วันล่าสุด']];
  return (
    <>
      {!fixed && <div className="switch" role="group" aria-label="ขอบเขตอันดับ">{scopes.map(([k, label]) => <button key={k} aria-pressed={scope === k} onClick={() => setScope(k)}>{label}</button>)}</div>}
      {rows?.length === 0 && (small ? <p className="muted">ยังไม่มีคะแนน เป็นคนแรกได้เลย</p> : <Empty title="ยังไม่มีใครขึ้นตาราง">เล่นเกมนี้สักรอบ ชื่อคุณจะอยู่ตรงนี้</Empty>)}
      {rows && rows.length > 0 && (
        <ol className={small ? 'solo-top small' : 'solo-top'}>
          {(small ? rows.slice(0, 5) : rows).map((r) => (
            <li key={r.user.id} className={`${r.user.id === me.id ? 'mine' : ''} rank-${r.rank}`}>
              <span className="place">{r.rank}</span>
              <Link to={`/u/${r.user.username}`} className="who"><Avatar avatar={r.user.avatar} frame={r.user.look.frame} size={small ? 32 : 40} /><span><b>{r.user.displayName}</b>{!small && <small>{r.detail}</small>}</span></Link>
              <b>{num(r.score)}</b>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

// ── เสียงประจำเกม ───────────────────────────────────────────────────
const SCALE = [0, 2, 4, 7, 9];
const note = (n: number) => 262 * 2 ** ((SCALE[n % 5] + 12 * Math.floor(n / 5)) / 12);
let coinRun = 0, coinAt = 0;
function runnerSound(s: RunnerSound) {
  if (s === 'coin') { coinRun = performance.now() - coinAt < 420 ? Math.min(coinRun + 1, 9) : 0; coinAt = performance.now(); tone(note(5 + coinRun), 0, 0.16, 0.07, 'triangle'); }
  if (s === 'jump') tone(300, 0, 0.2, 0.1, 'triangle', 2);
  if (s === 'land') tone(120, 0, 0.08, 0.12, 'sine', 0.7);
  if (s === 'slide') tone(420, 0, 0.26, 0.05, 'sawtooth', 0.4);
  if (s === 'dodge') tone(520, 0, 0.09, 0.05, 'triangle', 1.3);
  if (s === 'power') [0, 2, 4, 7].forEach((n, i) => tone(note(5 + n), i * 0.06, 0.3, 0.1, 'triangle'));
  if (s === 'zone') [5, 7, 8, 10].forEach((n, i) => tone(note(n), i * 0.11, 0.5, 0.1, 'triangle'));
  if (s === 'smash') { tone(180, 0, 0.3, 0.2, 'square', 0.4); tone(900, 0, 0.12, 0.06, 'square', 0.5); }
  if (s === 'stumble') { tone(160, 0, 0.22, 0.22, 'square', 0.6); tone(90, 0.12, 0.4, 0.18, 'sawtooth', 0.7); }
  if (s === 'crash') { tone(140, 0, 0.45, 0.28, 'square', 0.35); tone(70, 0.1, 0.6, 0.25, 'sawtooth', 0.6); }
}
const buzz = (ms: number) => { if (!isMuted()) navigator.vibrate?.(ms); };

// ── แต่ละเกมต่อเข้ากับหน้าเล่นตรงนี้ ─────────────────────────────────
interface Hud { chips: { label: string; value: string; left?: number; hot?: boolean }[]; next?: { color: string; name: string }; shakes?: number; note?: string }
interface Kit<S extends SoloState> {
  scene(canvas: HTMLCanvasElement, pops: RefObject<HTMLDivElement | null>): SoloScene<S>;
  hud(s: S): Hud;
  tune(): () => void;
}
const pop = (box: HTMLDivElement | null, x: number, y: number, text: string, className = '') => {
  if (!box) return;
  const el = document.createElement('span');
  el.textContent = text;
  el.className = className;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  box.append(el);
  setTimeout(() => el.remove(), 900);
};
const runnerKit: Kit<RunnerState> = {
  scene: (canvas) => new RunnerScene(canvas, PLAYER_COLORS[getState().me!.avatar.color], getState().me!.look.hero, (s) => { runnerSound(s); if (s === 'stumble' || s === 'crash' || s === 'smash') buzz(s === 'crash' ? 120 : 50); }),
  hud: (s) => ({
    chips: [
      { label: 'เหรียญ', value: String(s.coins) },
      ...(s.magnet ? [{ label: 'แม่เหล็ก', value: '', left: s.magnet / 480 }] : []), ...(s.shield ? [{ label: 'โล่', value: '', left: s.shield / 480 }] : []), ...(s.double ? [{ label: 'เหรียญ x2', value: '', left: s.double / 480 }] : []),
    ],
    note: s.stumble > 0 && !s.over ? 'ยักษ์ตามมาแล้ว อย่าสะดุดอีก!' : undefined,
  }),
  tune: () => music(294, 0.19, [0, null, 4, 7, 9, null, 7, 4, 2, null, 4, 7, 4, null, 2, null, 0, null, 4, 7, 12, null, 9, 7, 9, 7, 4, null, 2, 4, 0, null], [0, null, null, null, 7, null, null, null, 2, null, null, null, 7, null, 9, null]),
};
const towerKit: Kit<TowerState> = {
  scene: (canvas, pops) => new TowerScene(canvas, getState().me!.look.tower, (s, n) => {
    const mid = { x: canvas.clientWidth / 2, y: canvas.clientHeight * 0.33 };
    if (s === 'place') { tone(150, 0, 0.16, 0.28, 'triangle', 0.55); buzz(12); }
    if (s === 'perfect') { tone(note(4 + Math.min(n, 12)), 0, 0.45, 0.14, 'triangle'); tone(note(6 + Math.min(n, 12)), 0.05, 0.5, 0.1, 'triangle'); buzz(25); pop(pops.current, mid.x, mid.y, n >= 3 ? `เป๊ะ x${n} ตึกขยาย!` : n > 1 ? `เป๊ะ x${n}` : 'เป๊ะ!', n >= 3 ? 'hot' : ''); }
    if (s === 'miss') { tone(220, 0, 0.7, 0.2, 'sawtooth', 0.3); buzz(120); }
    if (s === 'stage') { [5, 7, 9, 10].forEach((k, i) => tone(note(k), i * 0.09, 0.5, 0.1, 'triangle')); pop(pops.current, mid.x, mid.y - 56, STAGES[n], 'stage-name'); }
  }),
  hud: (s) => ({ chips: [{ label: 'ชั้น', value: String(s.floors.length - 1) }, ...(s.combo > 1 ? [{ label: 'เป๊ะติดกัน', value: `x${s.combo}`, hot: s.combo >= 3 }] : []), { label: STAGES[stageOf(s.floors.length)], value: '' }] }),
  tune: () => music(262, 0.24, [0, null, 7, null, 12, null, 7, 9, 4, null, 7, null, 9, null, null, null, 2, null, 9, null, 14, null, 9, 7, 4, null, 2, null, 0, null, null, null], [0, null, null, null, null, null, null, null, 9, null, null, null, null, null, null, null, 2, null, null, null, null, null, null, null, 7, null, null, null, null, null, null, null]),
};
const fruitKit: Kit<FruitState> = {
  scene: (canvas, pops) => new FruitScene(canvas, (s, n) => {
    if (s === 'drop') tone(520, 0, 0.12, 0.08, 'sine', 0.6);
    if (s === 'merge') { tone(note(11 - n), 0, 0.2, 0.16, 'sine', 1.5); tone(note(13 - n), 0.05, 0.3, 0.1, 'triangle'); buzz(8 + n * 4); }
    if (s === 'first') { [5, 7, 9, 10, 12].forEach((k, i) => tone(note(k), i * 0.08, 0.5, 0.1, 'triangle')); pop(pops.current, canvas.clientWidth / 2, canvas.clientHeight * 0.3, `${FRUITS[n]}!`, 'hot'); }
    if (s === 'shake') { [0, 1, 2, 3, 4].forEach((i) => tone(110 + i * 30, i * 0.06, 0.1, 0.2, 'square', 0.7)); buzz(80); }
    if (s === 'spill') { tone(300, 0, 0.8, 0.2, 'sawtooth', 0.25); buzz(150); }
  }, (x, y, kind, chain) => pop(pops.current, x, y, `+${(kind === FRUITS.length ? 200 : (kind * (kind + 1)) / 2) * Math.min(chain, 4)}`, chain > 1 ? 'hot' : '')),
  hud: (s) => ({ chips: [{ label: 'ใหญ่สุด', value: FRUITS[s.biggest] }, ...(s.chain > 1 && s.chainLeft ? [{ label: 'ต่อเนื่อง', value: `x${s.chain}`, hot: true }] : [])], next: { color: FRUIT_COLORS[s.next], name: FRUITS[s.next] }, shakes: s.shakes }),
  tune: () => music(330, 0.27, [0, null, 4, null, 7, 9, 7, null, 4, null, 2, null, 4, null, null, null, 0, null, 4, null, 9, 7, 4, null, 2, null, 4, 2, 0, null, null, null], [0, null, 7, null, 0, null, 7, null, 5, null, 0, null, 7, null, 2, null]),
};
const KITS: Record<string, Kit<any>> = { runner: runnerKit, tower: towerKit, fruit: fruitKit };

const SWIPE = 22;
export function SoloPage({ id }: { id: string }) {
  const meta = SOLO.find((g) => g.id === id);
  return meta ? <Play id={id} /> : <div className="splash"><strong>ไม่พบเกมนี้</strong><Link to="/" className="btn btn-main">ไปหน้าเกม</Link></div>;
}

/** กระดานตัวอย่างหลังหน้าเริ่มเกม */
function demo(id: string, game: SoloGame<any>) {
  const s = game.create(5);
  if (id === 'fruit') for (let i = 0; i < 1500; i++) { if (i % 60 === 0) game.act(s, (i * 37) % 1000); game.step(s); }
  s.events.length = 0;
  return s;
}
export type SoloMode = { kind: 'daily' } | { kind: 'dare'; dare: Challenge };
interface Run { s: SoloState; token: string; inputs: number[]; last: number; acc: number; queue: number[] }
export function Play({ id, mode }: { id: string; mode?: SoloMode }) {
  const meta = SOLO.find((g) => g.id === id)!, game = SOLO_GAMES[id] as SoloGame<any>, kit = KITS[id];
  const pops = useRef<HTMLDivElement>(null), scoreEl = useRef<HTMLElement>(null), rivalEl = useRef<HTMLParagraphElement>(null);
  const { canvas, scene, life, failed } = useScene((el) => kit.scene(el, pops));
  const run = useRef<Run>(null!);
  run.current ??= { s: demo(id, game), token: '', inputs: [], last: 0, acc: 0, queue: [] };
  const aim = useRef(500), nudge = useRef(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const [count, setCount] = useState(0);
  const [hud, setHud] = useState<Hud>(() => kit.hud(run.current.s));
  const [start, setStart] = useState<SoloStart | null>(null);
  const startRef = useRef<SoloStart | null>(null);
  const [result, setResult] = useState<SoloResult | null>(null);
  const [failedSave, setFailedSave] = useState('');
  const [card, setCard] = useState(false);
  const today = useStore((s) => s.today);
  const [sharing, setSharing] = useState<ShareInfo | null>(null);
  const dare = mode?.kind === 'dare' ? mode.dare : null, daily = mode?.kind === 'daily';
  const [mute, setMute] = useState(isMuted);
  const press = useRef<{ x: number; y: number; id: number; fired: boolean } | null>(null);
  const touch = matchMedia('(pointer: coarse)').matches;

  const begin = async () => {
    const got = await api<SoloStart>('POST', `/solo/${id}/start`, daily ? { daily: true } : dare ? { challenge: dare.code } : {});
    if (daily) void loadToday();
    startRef.current = got;
    run.current = { s: game.create(got.seed), token: got.token, inputs: [], last: 0, acc: 0, queue: [] };
    aim.current = 500;
    setStart(got); setResult(null); setFailedSave(''); setCard(false); setCount(0);
    setPhase('play');
  };
  const save = async () => {
    const r = run.current;
    setFailedSave('');
    try {
      const got = await api<SoloResult>('POST', `/solo/${id}/finish`, { token: r.token, ticks: r.s.t + 1, inputs: r.inputs });
      setResult(got);
      celebrate({ ...got.news, coins: got.news.achievements.length || got.news.missions.length ? got.news.coins : 0 });
      if (got.news.coins) void refreshMe();
      void loadToday();
    } catch (err) { setFailedSave(err instanceof Error ? err.message : 'บันทึกคะแนนไม่สำเร็จ'); }
  };
  const challenge = async () => {
    const { code } = await api<{ code: string }>('POST', '/challenges', { run: result!.runId });
    setSharing({ title: 'ส่งคำท้าให้เพื่อน', text: `ท้าเล่น${meta.name} ฉันทำได้ ${num(result!.score)} แต้ม แซงให้ได้ในด่านเดียวกัน`, url: `${location.origin}/c/${code}` });
  };
  const input = (code: number) => { if (phaseRef.current === 'play') run.current.queue.push(code); };
  const pause = () => { if (phaseRef.current === 'play') setPhase('pause'); };
  const resume = () => { setCount(3); };
  useEffect(() => {
    if (!count) return;
    const t = setTimeout(() => { if (count === 1) setPhase('play'); setCount(count - 1); }, 650);
    return () => clearTimeout(t);
  }, [count]);

  // วงรอบเกม: เดินกติกาก้าวละ 1/60 วินาที แล้ววาดตามจอ
  useEffect(() => {
    if (failed) return;
    let frame = 0, last = performance.now(), told = 0, seen = '';
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const dt = Math.min(100, now - last), r = run.current, playing = phaseRef.current === 'play';
      last = now;
      if (playing && !r.s.over) {
        if (nudge.current) aim.current = Math.max(0, Math.min(1000, aim.current + nudge.current * dt * 0.75));
        r.acc += dt / 1000;
        while (r.acc >= DT && !r.s.over) {
          r.acc -= DT;
          for (const code of r.queue.splice(0)) if (!r.s.over) { r.inputs.push(r.s.t - r.last, code); r.last = r.s.t; game.act(r.s, code); }
          if (!r.s.over) game.step(r.s);
        }
        if (r.s.over) { setPhase('over'); void save(); setTimeout(() => setCard(true), id === 'tower' ? 2100 : 1300); }
      }
      if (phaseRef.current === 'ready' && id === 'tower') (r.s as TowerState).since += dt * HZ / 1000;
      scene.current?.render({ s: r.s, extra: Math.min(1, r.acc / DT), dt: phaseRef.current === 'pause' ? 0 : dt, phase: r.s.over ? 'over' : phaseRef.current, aim: Math.round(aim.current) });
      r.s.events.length = 0;
      if (scoreEl.current && scoreEl.current.textContent !== num(r.s.score)) scoreEl.current.textContent = num(r.s.score);
      if (now - told > 100) {
        told = now;
        const rival = startRef.current?.rivals.find((x) => x.score >= r.s.score), best = startRef.current?.best ?? 0;
        const aimFor = best > r.s.score && (!rival || best <= rival.score) ? `อีก ${num(best - r.s.score + 1)} ทำลายสถิติตัวเอง` : rival ? `อีก ${num(rival.score - r.s.score + 1)} แซง ${rival.name}` : startRef.current ? 'คุณนำทุกคนอยู่!' : '';
        if (rivalEl.current && rivalEl.current.textContent !== aimFor) rivalEl.current.textContent = aimFor;
        const h = kit.hud(r.s), key = JSON.stringify(h);
        if (key !== seen) { seen = key; setHud(h); }
      }
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [life, failed]);

  useEffect(() => {
    if (phase !== 'play') return;
    return kit.tune();
  }, [phase === 'play']);
  useEffect(() => {
    document.documentElement.classList.add('solo-open');
    const hide = () => { if (document.hidden) pause(); };
    document.addEventListener('visibilitychange', hide);
    addEventListener('blur', pause);
    return () => { document.documentElement.classList.remove('solo-open'); document.removeEventListener('visibilitychange', hide); removeEventListener('blur', pause); };
  }, []);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') { if (phaseRef.current === 'play') pause(); else if (phaseRef.current === 'pause') resume(); return; }
      if (phaseRef.current !== 'play') return;
      const dir = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', Space: 'u', ArrowDown: 'd', KeyS: 'd' }[e.code];
      if (!dir) return;
      e.preventDefault();
      if (id === 'fruit' && (dir === 'l' || dir === 'r')) { nudge.current = dir === 'l' ? -1 : 1; return; }
      if (e.repeat) return;
      if (id === 'runner') input({ l: RUN.left, r: RUN.right, u: RUN.jump, d: RUN.slide }[dir]!);
      else if (dir === 'u' || (dir === 'd' && id === 'fruit')) input(id === 'tower' ? 1 : Math.round(aim.current));
    };
    const up = (e: KeyboardEvent) => { if (/Arrow(Left|Right)|Key[AD]/.test(e.code)) nudge.current = 0; };
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, []);

  const point = (e: PointerEvent) => {
    const s = run.current.s as FruitState, view = scene.current as unknown as FruitScene | null;
    if (view && phaseRef.current === 'play') aim.current = view.aimAt(e.clientX - e.currentTarget.getBoundingClientRect().left, s.now);
  };
  const down = (e: PointerEvent) => {
    if (phase !== 'play') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { x: e.clientX, y: e.clientY, id: e.pointerId, fired: false };
    if (id === 'tower') input(1);
    if (id === 'fruit') point(e);
  };
  const move = (e: PointerEvent) => {
    if (id === 'fruit' && (press.current || e.pointerType === 'mouse')) point(e);
    const p = press.current;
    if (id !== 'runner' || !p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
    // ปัดต่อเนื่องได้โดยไม่ต้องยกนิ้ว แต่ต้องเปลี่ยนทิศหรือปัดไกลพอ
    if (p.fired && Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE * 2.6) return;
    input(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? RUN.left : RUN.right) : dy < 0 ? RUN.jump : RUN.slide);
    press.current = { x: e.clientX, y: e.clientY, id: p.id, fired: true };
  };
  const up = (e: PointerEvent) => {
    if (press.current?.id !== e.pointerId) return;
    press.current = null;
    if (id !== 'fruit') return;
    // แตะเร็วกว่าลูกใหม่จะพร้อมนิดเดียว รอให้พร้อมแล้วหย่อนให้เลย
    const { wait } = run.current.s as FruitState;
    if (wait === 0) input(Math.round(aim.current));
    else if (wait < COOLDOWN / 2) setTimeout(() => input(Math.round(aim.current)), wait * 1000 / HZ + 20);
  };

  if (failed) return <p className="splash">เบราว์เซอร์นี้เปิดกราฟิก 3 มิติไม่ได้ ลองอัปเดตเบราว์เซอร์หรือใช้เครื่องอื่น</p>;
  const over = phase === 'over';
  return (
    <div className={`solo solo-${id} phase-${phase}`}>
      <div className="solo-touch" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { press.current = null; }}>
        <canvas key={life} ref={canvas} aria-label={meta.name} />
      </div>
      <div className="solo-pops" ref={pops} aria-hidden="true" />

      <div className="solo-bar">
        <button className="solo-btn" aria-label="ออกจากเกม" onClick={() => go('/')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
        {(phase === 'play' || phase === 'pause') && <button className="solo-btn" aria-label="พักเกม" onClick={pause}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14" /></svg></button>}
        <button className="solo-btn" aria-label={mute ? 'เปิดเสียง' : 'ปิดเสียง'} onClick={() => { setMuted(!mute); setMute(!mute); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" />{mute ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}</svg></button>
      </div>

      <div className="solo-hud" hidden={phase === 'ready' || (over && card)}>
        <strong ref={scoreEl}>0</strong>
        <p ref={rivalEl} />
        <div className="solo-chips">{hud.chips.map((c) => <span key={c.label} className={c.hot ? 'hot' : ''}>{c.label}{c.value && <b>{c.value}</b>}{c.left !== undefined && <i style={{ transform: `scaleX(${c.left.toFixed(2)})` }} />}</span>)}</div>
      </div>
      {hud.note && phase === 'play' && <p className="solo-note" role="status">{hud.note}</p>}
      {id === 'fruit' && phase === 'play' && hud.next && (
        <div className="solo-side">
          <span className="solo-next"><small>ลูกถัดไป</small><i style={{ background: hud.next.color }} /><b>{hud.next.name}</b></span>
          <button disabled={!hud.shakes} onClick={() => input(SHAKE)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h8v16H8zM4.5 8v8M1.5 10v4M19.5 8v8M22.5 10v4" /></svg>เขย่า <b>{hud.shakes}</b></button>
        </div>
      )}
      {phase === 'play' && run.current.s.t < HZ * 3 && start?.best === 0 && <p className="solo-hint">{touch ? <>{meta.howTo[0]}<br />{meta.howTo[1]}</> : meta.keys}</p>}
      {count > 0 && <div className="race-count" key={count}>{count}</div>}

      {phase === 'ready' && (
        <section className="solo-card" aria-label={meta.name}>
          {dare && <div className="dare"><Avatar avatar={dare.user.avatar} frame={dare.user.look.frame} size={64} /><p><span><b>{dare.user.id === getState().me!.id ? 'คำท้าของคุณ' : dare.user.displayName}</b>{dare.user.id !== getState().me!.id && ' ท้าคุณ'}</span><strong>{num(dare.score)}</strong><small>{dare.detail}</small></p></div>}
          {daily && <span className="pill pill-play">ด่านประจำวัน</span>}
          <h1>{meta.name}</h1>
          <p>{daily ? 'ทุกคนเจอด่านเดียวกัน นับคะแนนที่ดีที่สุดของวันนี้' : dare ? 'คุณจะได้เล่นด่านเดียวกันทุกอย่าง' : meta.tagline}</p>
          <ul className="solo-how">{meta.howTo.map((h) => <li key={h}>{h}</li>)}</ul>
          {!touch && <p className="muted">{meta.keys}</p>}
          {daily && !today?.triesLeft ? <p className="muted">วันนี้เล่นครบแล้ว พรุ่งนี้มีด่านใหม่</p> : <Button kind="go" onClick={begin}>{daily ? `เริ่มเล่น เหลือ ${today?.triesLeft} รอบ` : dare ? 'รับคำท้า' : 'เริ่มเล่น'}</Button>}
          <details open={!!mode}><summary>{daily ? 'อันดับวันนี้' : dare ? 'คนที่รับคำท้านี้' : 'อันดับคะแนน'}</summary><SoloBoard id={id} small fixed={mode} /></details>
        </section>
      )}
      {phase === 'pause' && count === 0 && (
        <section className="solo-card" aria-label="พักเกม"><h1>พักอยู่</h1><Button kind="go" onClick={resume}>เล่นต่อ</Button>{!daily && <Button onClick={begin}>เริ่มใหม่</Button>}<Button kind="quiet" onClick={() => go('/')}>ออกจากเกม</Button></section>
      )}
      {over && card && (
        <section className="solo-card result" aria-label="ผลการเล่น" aria-live="polite">
          <p className="solo-why">{run.current.s.over}</p>
          {dare && dare.user.id !== getState().me!.id && result ? <p className={result.score > dare.score ? 'solo-best' : 'solo-why'}>{result.score > dare.score ? `ชนะคำท้าของ ${dare.user.displayName}!` : `ขาดอีก ${num(dare.score - result.score + 1)} แซง ${dare.user.displayName}`}</p>
            : result?.isBest && <p className="solo-best">{daily ? 'ดีที่สุดของคุณวันนี้!' : 'สถิติใหม่ของคุณ!'}</p>}
          <strong className="solo-score">{num(run.current.s.score)}</strong>
          <p>{game.detail(run.current.s)}</p>
          {result ? <p className="solo-rank">{result.isBest ? '' : `สถิติของคุณ ${num(result.best)} `}อันดับที่ {num(result.rank)} {daily ? 'ของวันนี้' : dare ? 'ของคำท้านี้' : 'จากทุกคน'}</p>
            : failedSave ? <p className="solo-fail" role="alert">{failedSave} <button onClick={() => void save()}>บันทึกอีกครั้ง</button></p> : <p className="muted">กำลังบันทึกคะแนน…</p>}
          {!!result?.news.coins && <p className="result-coins">ได้รับ <Coins n={result.news.coins} /></p>}
          {daily && !today?.triesLeft ? <p className="muted">วันนี้เล่นครบแล้ว พรุ่งนี้มีด่านใหม่</p> : <Button kind="go" onClick={begin}>{daily ? `เล่นอีกรอบ เหลือ ${today?.triesLeft}` : 'เล่นอีกรอบ'}</Button>}
          {result && !daily && <Button kind="play" onClick={challenge}>ท้าเพื่อนด้วยคะแนนนี้</Button>}
          {result && <SoloBoard key={result.runId} id={id} small fixed={mode} />}
          <Button kind="quiet" onClick={() => go('/')}>กลับหน้าเกม</Button>
        </section>
      )}
      {sharing && <ShareSheet info={sharing} onClose={() => setSharing(null)} />}
    </div>
  );
}
