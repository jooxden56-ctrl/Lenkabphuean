/**
 * ทดสอบผ่านเซิร์ฟเวอร์จริง: HTTP + Socket.IO + PostgreSQL + Redis
 * ต้องตั้ง TEST_DATABASE_URL และ TEST_REDIS_URL (ข้อมูลใน Redis ฐานนั้นจะถูกล้าง)
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createECDH, randomBytes } from 'node:crypto';
import { decrypt } from '../server/push.ts';
import { thaiDay, featuredGame, missionsFor } from '../server/rewards.ts';
import { MISSIONS, SHOP, streakBonus, type DailyView } from '../shared/rewards.ts';
import { io, type Socket } from 'socket.io-client';
import { startServer } from '../server/app.ts';
import { connectRedis } from '../server/redis.ts';
import type { Config } from '../server/config.ts';
import type { Ack, Friend, GameUpdate, LeaderboardRow, MatchSummary, PublicUser, RoomView } from '../shared/types.ts';
import type { LudoView } from '../shared/ludo.ts';
import type { QuizView } from '../shared/quiz.ts';
import type { XoView } from '../shared/xo.ts';
import { legalMoves, type HosView } from '../shared/hos.ts';
import { SOLO_GAMES, type SoloResult, type SoloRow, type SoloStart } from '../shared/solo/index.ts';
import { sliding } from '../shared/solo/tower.ts';
import type { DrawView } from '../shared/draw.ts';
import { trackById, type RacingView } from '../shared/racing.ts';

const databaseUrl = process.env.TEST_DATABASE_URL;
const redisUrl = process.env.TEST_REDIS_URL;
if (!databaseUrl || !redisUrl) throw new Error('ต้องตั้ง TEST_DATABASE_URL และ TEST_REDIS_URL');

const run = randomBytes(3).toString('hex');
const config: Config = { port: 0, databaseUrl, databaseSsl: 'off', redisUrl, cookieSecure: false, trustProxy: 1, admins: [`t${run}_admin`] };
const timings = { lobbyGraceMs: 600, gameGraceMs: 1500, botThinkMs: 5 };
let server: Awaited<ReturnType<typeof startServer>>;
let counter = 0;

/** รับคำขอแจ้งเตือนแทนบริการของเบราว์เซอร์ */
const pushed: { url: string; body: Buffer; auth: string }[] = [];
let pushStatus = 201;
const fakePush = (async (url: string, init: RequestInit) => {
  pushed.push({ url, body: Buffer.from(init.body as Uint8Array), auth: (init.headers as Record<string, string>).Authorization });
  return new Response(null, { status: pushStatus });
}) as unknown as typeof fetch;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(what: string, read: () => T | Promise<T>, ms = 5000): Promise<NonNullable<T>> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await read();
    if (v) return v as NonNullable<T>;
    if (Date.now() > end) throw new Error(`รอไม่สำเร็จ: ${what}`);
    await sleep(15);
  }
}

class Player {
  user!: PublicUser;
  cookie = '';
  // ผู้เล่นแต่ละคนมาจากคนละ IP จึงไม่ชนตัวจำกัดการสมัคร
  ip = `10.0.0.${counter % 250}`;
  socket!: Socket;
  room: RoomView | null = null;
  game: GameUpdate<any> | null = null;
  chat: string[] = [];
  events: [string, any][] = [];
  updates = 0;

  async http<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(`http://127.0.0.1:${server.port}/api${path}`, {
      method, headers: { 'Content-Type': 'application/json', Cookie: this.cookie, 'X-Forwarded-For': this.ip, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() as T };
  }
  static async create(online = true) {
    const p = new Player();
    const username = `t${run}_${counter++}`;
    const r = await p.http<PublicUser>('POST', '/auth/register', { username, displayName: `ผู้เล่น ${counter}`, password: 'correct horse' });
    assert.equal(r.status, 201);
    p.user = r.data;
    if (online) await p.connect();
    return p;
  }
  async connect() {
    this.socket = io(`http://127.0.0.1:${server.port}`, {
      transports: ['websocket'], reconnection: false, forceNew: true, extraHeaders: { Cookie: this.cookie },
    });
    this.socket.on('room:state', (r: RoomView | null) => { this.room = r; });
    this.socket.on('room:chat', (m: { text: string }) => { this.chat.push(m.text); });
    this.socket.on('game:state', (g: GameUpdate) => { this.game = g; this.updates++; });
    for (const e of ['invite', 'dm', 'friends:changed', 'room:kicked', 'me:changed']) this.socket.on(e, (d: unknown) => this.events.push([e, d]));
    await new Promise<void>((ok, no) => { this.socket.on('connect', () => ok()); this.socket.on('connect_error', no); });
    await this.send('hello');
  }
  async ask<T = any>(event: string, payload: unknown = {}): Promise<Ack<T>> {
    return this.socket.timeout(5000).emitWithAck(event, payload);
  }
  async send<T = any>(event: string, payload: unknown = {}): Promise<T> {
    const r = await this.ask<T>(event, payload);
    if (!r.ok) throw new Error(`${event}: ${r.error}`);
    return r.data;
  }
  async fails(event: string, payload: unknown, match: RegExp) {
    const r = await this.ask(event, payload);
    assert.ok(!r.ok, `${event} ควรถูกปฏิเสธ`);
    assert.match(r.error, match);
  }
}

const everyone: Player[] = [];
async function makePlayers(n: number) {
  const ps = await Promise.all(Array.from({ length: n }, () => Player.create()));
  everyone.push(...ps);
  return ps;
}
async function startMatch(ps: Player[], gameId: string, options: object) {
  const room = await ps[0].send<RoomView>('room:create', { gameId, options, maxPlayers: 8 });
  for (const p of ps.slice(1)) {
    await p.send('room:join', { code: room.code });
    await p.send('room:ready', { ready: true });
  }
  await ps[0].send('room:start');
  await Promise.all(ps.map((p) => until('เกมเริ่ม', () => p.room?.status === 'playing' && p.game?.gameId === gameId)));
  return room.code;
}
const results = (p: Player, ms = 60_000) => until('ผลการแข่ง', () => (p.room?.status === 'finished' && p.room.results?.every((r) => r.xpGained > 0) ? p.room.results : null), ms);
const leaveAll = (ps: Player[]) => Promise.all(ps.map((p) => p.ask('room:leave')));

before(async () => {
  const redis = connectRedis(redisUrl);
  await redis.flushdb();
  await redis.quit();
  server = await startServer(config, timings, { fetch: fakePush });
});
after(async () => {
  everyone.forEach((p) => p.socket?.disconnect());
  await server.close();
});

test('สมาชิก: สมัคร เข้าสู่ระบบ แก้โปรไฟล์ และออกจากระบบ', async () => {
  const p = await Player.create(false);
  const cookie = p.cookie;
  assert.equal((await p.http('GET', '/me')).data.username, p.user.username);
  const again = new Player();
  assert.equal((await again.http('POST', '/auth/register', { username: p.user.username.toUpperCase(), password: 'correct horse' })).status, 409);
  assert.equal((await again.http('POST', '/auth/register', { username: 'ab', password: 'correct horse' })).status, 400);
  assert.equal((await again.http('POST', '/auth/register', { username: `x${run}`, password: 'short' })).status, 400);
  assert.equal((await again.http('POST', '/auth/login', { username: p.user.username, password: 'wrong' })).status, 401);
  assert.equal((await again.http('GET', '/me')).status, 401);
  assert.equal((await again.http('POST', '/auth/login', { username: p.user.username, password: 'correct horse' })).status, 200);
  assert.equal((await p.http('PATCH', '/me', { displayName: 'ชื่อใหม่', avatar: { face: 3, color: 5 } })).data.displayName, 'ชื่อใหม่');
  assert.equal((await p.http('PATCH', '/me', { displayName: 'ร้าย' }, { Origin: 'https://evil.example' })).status, 403);
  await p.http('POST', '/auth/logout');
  p.cookie = cookie;
  assert.equal((await p.http('GET', '/me')).status, 401);
  const { rows } = await server.db.query('select password_hash from lenkabphuean.users where id = $1', [p.user.id]);
  assert.match(rows[0].password_hash, /^scrypt\$/);
});

test('ฐานข้อมูล: ทุกตารางอยู่ใน schema ของตัวเองและเปิด RLS', async () => {
  const { rows } = await server.db.query(
    `select n.nspname as schema, c.relname as name, c.relrowsecurity as rls from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and n.nspname in ('public', 'lenkabphuean')`);
  assert.equal(rows.length, 18);
  assert.ok(rows.every((r) => r.schema === 'lenkabphuean' && r.rls));
});

test('ซ็อกเก็ต: ปฏิเสธผู้ที่ไม่ได้เข้าสู่ระบบ', async () => {
  const p = new Player();
  await assert.rejects(p.connect(), /unauthorized/);
  p.socket.disconnect();
});

test('ห้อง: เข้าออก สิทธิ์หัวหน้า ห้องเต็ม แชต และรายการห้องสาธารณะ', async () => {
  const ps = await makePlayers(4);
  const [host, a, b, c] = ps;
  const room = await host.send<RoomView>('room:create', { gameId: 'quiz', maxPlayers: 3, isPublic: true, options: { rounds: 999 } });
  assert.equal(room.options.rounds, 10, 'ตัวเลือกที่ไม่รู้จักใช้ค่าเริ่มต้น');
  const lobby = await c.send<{ code: string }[]>('lobby:watch');
  assert.ok(lobby.some((r) => r.code === room.code));
  await host.fails('room:start', {}, /อย่างน้อย 2/);
  await a.send('room:join', { code: room.code.toLowerCase() });
  await a.fails('room:create', { gameId: 'ludo' }, /ห้องอื่น/);
  await host.fails('room:start', {}, /กดพร้อม/);
  await a.fails('room:start', {}, /หัวหน้าห้อง/);
  await b.send('room:join', { code: room.code });
  await c.fails('room:join', { code: room.code }, /เต็ม/);
  await c.fails('room:join', { code: 'ZZZZZ' }, /ไม่พบห้อง/);
  await c.fails('room:chat', { text: 'x' }, /ไม่ได้อยู่ในห้อง/);
  await a.send('room:chat', { text: 'สวัสดี <b>' });
  await until('แชตถึงทุกคน', () => [host, b].every((p) => p.chat.includes('สวัสดี <b>')));
  assert.ok(!c.chat.length);
  await a.fails('room:kick', { userId: b.user.id }, /หัวหน้าห้อง/);
  await host.send('room:kick', { userId: b.user.id });
  await until('ถูกนำออก', () => b.events.some(([e]) => e === 'room:kicked') && b.room === null);
  await host.send('room:leave');
  await until('ย้ายหัวหน้า', () => a.room?.hostId === a.user.id);
  await a.send('room:leave');
  await c.fails('room:join', { code: room.code }, /ไม่พบห้อง/);
  const quick1 = await a.send<RoomView>('room:quick', { gameId: 'ludo' });
  const quick2 = await b.send<RoomView>('room:quick', { gameId: 'ludo' });
  assert.equal(quick1.code, quick2.code, 'เล่นด่วนจับเข้าห้องเดียวกัน');
  await leaveAll([a, b]);
});

test('เพื่อน: คำขอ สถานะออนไลน์ คำชวน และข้อความส่วนตัว', async () => {
  const [a, b, c] = await makePlayers(3);
  assert.deepEqual((await a.http('POST', '/friends', { username: b.user.username })).data, { accepted: false });
  assert.equal((await a.http('POST', '/friends', { username: b.user.username })).status, 409);
  assert.equal((await a.http('POST', `/friends/${b.user.id}/accept`)).status, 404, 'ตอบรับคำขอของตัวเองไม่ได้');
  await a.fails('dm:send', { userId: b.user.id, text: 'hi' }, /เฉพาะเพื่อน/);
  assert.equal((await b.http<Friend[]>('GET', '/friends')).data[0].status, 'incoming');
  assert.equal((await b.http('POST', `/friends/${a.user.id}/accept`)).status, 200);
  const f = (await a.http<Friend[]>('GET', '/friends')).data[0];
  assert.equal(f.status, 'accepted');
  assert.equal(f.online, true);
  await a.send('dm:send', { userId: b.user.id, text: 'มาเล่นกัน' });
  await until('ข้อความถึง', () => b.events.some(([e, d]) => e === 'dm' && d.body === 'มาเล่นกัน'));
  assert.equal((await b.http<Friend[]>('GET', '/friends')).data[0].unread, 1);
  assert.equal((await b.http('GET', `/dm/${a.user.id}`)).data[0].body, 'มาเล่นกัน');
  assert.equal((await b.http<Friend[]>('GET', '/friends')).data[0].unread, 0);
  assert.equal((await c.http('GET', `/dm/${a.user.id}`)).status, 403);
  const room = await a.send<RoomView>('room:create', { gameId: 'racing' });
  await a.fails('room:invite', { userId: c.user.id }, /เฉพาะเพื่อน/);
  await a.send('room:invite', { userId: b.user.id });
  await until('คำชวน', () => b.events.some(([e, d]) => e === 'invite' && d.code === room.code));
  assert.equal((await b.http<Friend[]>('GET', '/friends')).data[0].room?.code, room.code);
  b.socket.disconnect();
  await until('เพื่อนออฟไลน์', async () => (await a.http<Friend[]>('GET', '/friends')).data[0].online === false);
  await a.http('DELETE', `/friends/${b.user.id}`);
  assert.equal((await a.http<Friend[]>('GET', '/friends')).data.length, 0);
  await a.send('room:leave');
});

async function playLudo(ps: Player[]) {
  let lastRoll = -1, lastMove = -1;
  await until('Ludo จบ', async () => {
    if (ps[0].room?.status === 'finished') return true;
    const v: LudoView = ps[0].game!.view;
    const turn = ps.find((p) => p.user.id === v.players[v.turn].id);
    if (!turn) return false;
    if (v.phase === 'roll' && lastRoll !== v.rollSeq) {
      lastRoll = v.rollSeq;
      await turn.send('game:action', { action: { type: 'roll' } });
    } else if (v.phase === 'move' && lastMove !== v.rollSeq) {
      lastMove = v.rollSeq;
      await turn.ask('game:action', { action: { type: 'move', token: v.movable[0] } });
    }
    return false;
  }, 240_000);
}

test('Ludo 2 คน: เล่นจนจบ ทุกจอเห็นตรงกัน บันทึกผล อันดับ และประวัติ', { timeout: 260_000 }, async () => {
  // ใช้กติกาเร่งเวลาไม่ได้เพราะเป็นเซิร์ฟเวอร์จริง จึงใช้หมาก 1 ตัว
  const ps = await makePlayers(2);
  await startMatch(ps, 'ludo', { tokens: 1 });
  const v: LudoView = ps[0].game!.view;
  const other = ps.find((p) => p.user.id !== v.players[v.turn].id)!;
  await other.fails('game:action', { action: { type: 'roll' } }, /ยังไม่ถึงตา/);
  await playLudo(ps);
  const r = await results(ps[0]);
  assert.deepEqual(ps[0].game!.view, ps[1].game!.view);
  assert.deepEqual(r.map((x) => x.placement), [1, 2]);
  assert.deepEqual(r.map((x) => x.ratingAfter), [1016, 984]);
  const winner = ps.find((p) => p.user.id === r[0].playerId)!;
  const history = (await winner.http<MatchSummary[]>('GET', '/matches')).data;
  assert.equal(history.length, 1);
  assert.equal(history[0].players[0].user.id, winner.user.id);
  const board = (await winner.http<LeaderboardRow[]>('GET', '/leaderboard?game=ludo')).data;
  assert.ok(board.some((x) => x.user.id === winner.user.id && x.wins === 1 && x.value === 1016));
  assert.ok((await winner.http<LeaderboardRow[]>('GET', '/leaderboard?game=ludo&period=week')).data.some((x) => x.value === 16));
  const profile = (await winner.http('GET', `/users/${winner.user.username}`)).data;
  assert.deepEqual(profile.stats, [{ gameId: 'ludo', rating: 1016, played: 1, wins: 1 }]);
  assert.ok(profile.user.xp > 0);
  await leaveAll(ps);
});

test('XO 3D 2 คน: เล่นคิวบ์จนจบ ทุกจอเห็นตรงกัน และห้องรับได้แค่สองคน', { timeout: 60_000 }, async () => {
  const [a, b, c] = await makePlayers(3);
  const code = (await a.send<RoomView>('room:create', { gameId: 'xo', options: { mode: 'cube', target: 1, theme: 'loy' }, maxPlayers: 8 })).code;
  await b.send('room:join', { code });
  await c.fails('room:join', { code }, /เต็ม/);
  await a.send('room:configure', { gameId: 'quiz' });
  await c.send('room:join', { code });
  await a.fails('room:configure', { gameId: 'xo' }, /ไม่เกิน 2 คน/);
  await c.send('room:leave');
  await a.send('room:configure', { gameId: 'xo', options: { mode: 'cube', target: 1, theme: 'loy' } });
  await b.send('room:ready', { ready: true });
  await a.send('room:start');
  await until('เริ่ม', () => a.game?.gameId === 'xo' && b.game?.gameId === 'xo');
  const view = () => a.game!.view as XoView;
  assert.equal(view().theme, 'loy');
  const who = (i: number) => [a, b].find((p) => p.user.id === view().players[i].id)!;
  await who(1).fails('game:action', { action: { type: 'place', cell: 0 } }, /ยังไม่ถึงตา/);
  for (const [i, cell] of [[0, 0], [1, 1], [0, 13], [1, 2], [0, 26]]) await who(i).send('game:action', { action: { type: 'place', cell } });
  await until('ชนะ', () => [a, b].every((p) => (p.game!.view as XoView).phase === 'roundEnd'));
  assert.deepEqual(a.game!.view, b.game!.view);
  const r = await results(a, 10_000);
  assert.equal(r[0].playerId, view().players[0].id);
  await leaveAll([a, b]);
});

test('เกมเดี่ยว: เซิร์ฟเวอร์คิดคะแนนเอง กันผลปลอม กันส่งซ้ำ และจัดอันดับเพื่อน', { timeout: 60_000 }, async () => {
  const [a, b, c] = await makePlayers(3);
  // ตึก: วางรอบแรกให้พลาดเร็ว ใช้เวลาไม่กี่วินาทีตามจริง
  const play = (seed: number, floors: number) => {
    const game = SOLO_GAMES.tower, s = game.create(seed), inputs: number[] = [];
    let last = 0;
    while (!s.over) {
      const top = s.floors.at(-1), n = s.floors.length, axis = n & 1 ? 'x' : 'z', off = Math.abs(sliding(s)[axis] - top[axis]);
      if (s.since > 8 && (n > floors ? off > 4.5 : off < 0.4)) { inputs.push(s.t - last, 1); last = s.t; game.act(s, 1); }
      if (!s.over) game.step(s);
    }
    return { ticks: s.t + 1, inputs, score: s.score };
  };
  const round = async (p: Player, floors: number) => {
    const start = (await p.http<SoloStart>('POST', '/solo/tower/start')).data, r = play(start.seed, floors);
    const early = await p.http('POST', '/solo/tower/finish', { token: start.token, ticks: r.ticks, inputs: r.inputs });
    if (r.ticks > 260) { assert.equal(early.status, 400, 'ส่งผลเร็วกว่าเวลาจริงไม่ได้'); await sleep((r.ticks / 60 - 3) * 1000 + 200); }
    const done = early.status === 200 ? early : await p.http('POST', '/solo/tower/finish', { token: start.token, ticks: r.ticks, inputs: r.inputs });
    assert.equal(done.status, 200);
    assert.equal(done.data.score, r.score);
    return { start, r, result: done.data as SoloResult };
  };
  const first = await round(a, 1);
  assert.ok(first.result.isBest && first.start.best === 0);
  assert.equal((await a.http('POST', '/solo/tower/finish', { token: first.start.token, ticks: first.r.ticks, inputs: first.r.inputs })).status, 409);
  const better = await round(b, 4);
  assert.ok(better.result.score > first.result.score);
  // ผลที่ยังไม่จบ รอบของคนอื่น เกมผิด และข้อมูลเสีย ต้องถูกปฏิเสธ
  const s = (await a.http<SoloStart>('POST', '/solo/tower/start')).data;
  assert.ok(s.best === first.result.score && s.rivals.some((r) => r.score === better.result.score));
  assert.equal((await b.http('POST', '/solo/tower/finish', { token: s.token, ticks: 10, inputs: [] })).status, 409);
  assert.equal((await a.http('POST', '/solo/fruit/finish', { token: s.token, ticks: 10, inputs: [] })).status, 409);
  assert.equal((await a.http('POST', '/solo/tower/finish', { token: s.token, ticks: 10, inputs: [1] })).status, 400);
  assert.equal((await a.http('POST', '/solo/tower/finish', { token: s.token, ticks: 10, inputs: [], score: 999999 })).status, 400);
  assert.equal((await a.http('POST', '/solo/__proto__/start')).status, 404);
  assert.equal((await new Player().http('POST', '/solo/tower/start')).status, 401);
  // อันดับ
  await a.http('POST', '/friends', { username: b.user.username });
  await b.http('POST', '/friends', { username: a.user.username });
  const all = (await c.http<SoloRow[]>('GET', '/solo/tower/board?scope=all')).data.filter((r) => [a.user.id, b.user.id].includes(r.user.id));
  assert.deepEqual(all.map((r) => r.user.id), [b.user.id, a.user.id]);
  assert.equal((await c.http<SoloRow[]>('GET', '/solo/tower/board?scope=friends')).data.length, 0);
  assert.deepEqual((await a.http<SoloRow[]>('GET', '/solo/tower/board?scope=friends')).data.map((r) => r.score), [better.result.score, first.result.score]);
  assert.equal((await c.http('GET', `/users/${b.user.username}`)).data.solo.tower, better.result.score);
});

test('บัญชี: กู้ด้วยรหัสครั้งเดียว เปลี่ยนรหัสผ่านแล้วเครื่องอื่นหลุด', async () => {
  const p = await Player.create(false), code = (p.user as any).recoveryCode as string, name = p.user.username;
  assert.match(code, /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
  const thief = new Player();
  assert.equal((await thief.http('POST', '/auth/recover', { username: name, code: 'AAAA-AAAA-AAAA-AAAA', password: 'new password 1' })).status, 401);
  const other = new Player();
  const ok = await other.http('POST', '/auth/recover', { username: name.toUpperCase(), code: code.toLowerCase().replaceAll('-', ' '), password: 'new password 1' });
  assert.equal(ok.status, 200);
  assert.notEqual(ok.data.recoveryCode, code);
  assert.equal((await p.http('GET', '/me')).status, 401, 'เครื่องเดิมต้องหลุด');
  assert.equal((await thief.http('POST', '/auth/recover', { username: name, code, password: 'new password 2' })).status, 401, 'รหัสเดิมใช้ซ้ำไม่ได้');
  assert.equal((await p.http('POST', '/auth/login', { username: name, password: 'correct horse' })).status, 401);
  assert.equal((await p.http('POST', '/auth/login', { username: name, password: 'new password 1' })).status, 200);
  assert.equal((await p.http('POST', '/me/password', { password: 'wrong', next: 'new password 3' })).status, 403);
  await sleep(5);
  assert.equal((await p.http('POST', '/me/password', { password: 'new password 1', next: 'new password 3' })).status, 200);
  assert.equal((await p.http('GET', '/me')).status, 200);
  assert.equal((await other.http('GET', '/me')).status, 401);
  assert.equal((await p.http('POST', '/me/recovery', { password: 'new password 3' })).status, 200);
  const me = (await p.http('GET', '/me')).data;
  assert.ok(me.hasRecovery && !('recoveryCode' in me) && !JSON.stringify(me).includes('hash'));
});

test('บล็อกและรายงาน: กันเพื่อน ข้อความ และห้อง เก็บหลักฐาน ผู้ดูแลระงับบัญชีได้', async () => {
  const [a, b] = await makePlayers(2);
  await a.http('POST', '/friends', { username: b.user.username });
  await b.http('POST', '/friends', { username: a.user.username });
  const { code } = await a.send<RoomView>('room:create', { gameId: 'xo', isPublic: true });
  await b.send('room:join', { code });
  await b.send('room:chat', { text: 'คำหยาบ' });
  await a.send('room:chat', { text: 'หยุดนะ' });
  assert.equal((await a.http('POST', `/reports/${b.user.id}`, { reason: 'nope' })).status, 400);
  assert.equal((await a.http('POST', `/reports/${b.user.id}`, { reason: 'rude', note: 'พูดไม่ดี' })).status, 201);
  assert.equal((await a.http('POST', `/blocks/${b.user.id}`)).status, 200);
  await b.send('room:leave');
  await assert.rejects(b.send('room:join', { code }), /เข้าห้องนี้ไม่ได้/);
  assert.notEqual((await b.send<RoomView>('room:quick', { gameId: 'xo' })).code, code);
  assert.equal((await a.http<Friend[]>('GET', '/friends')).data.length, 0);
  await assert.rejects(b.send('dm:send', { userId: a.user.id, text: 'หวัดดี' }), /เฉพาะเพื่อน/);
  assert.equal((await b.http('POST', '/friends', { username: a.user.username })).status, 404);
  assert.deepEqual((await a.http('GET', '/blocks')).data.map((u: PublicUser) => u.id), [b.user.id]);
  await a.http('DELETE', `/blocks/${b.user.id}`);
  assert.equal((await b.http('POST', '/friends', { username: a.user.username })).status, 201);
  // ผู้ดูแล
  assert.equal((await a.http('GET', '/admin/reports')).status, 404);
  const admin = new Player();
  await admin.http('POST', '/auth/register', { username: `t${run}_admin`, displayName: 'ผู้ดูแล', password: 'correct horse' });
  const report = (await admin.http('GET', '/admin/reports')).data.find((r: any) => r.target.id === b.user.id);
  assert.deepEqual([report.reason, report.note, report.evidence, report.suspended], ['rude', 'พูดไม่ดี', ['คำหยาบ'], false]);
  await admin.http('POST', `/admin/users/${b.user.id}/suspend`, { on: true });
  await until('ถูกตัดการเชื่อมต่อ', () => !b.socket.connected);
  assert.equal((await b.http('GET', '/me')).status, 401);
  assert.equal((await b.http('POST', '/auth/login', { username: b.user.username, password: 'correct horse' })).status, 403);
  await admin.http('POST', `/admin/reports/${report.id}/resolve`);
  assert.ok(!(await admin.http('GET', '/admin/reports')).data.some((r: any) => r.id === report.id));
});

test('แจ้งเตือน: ส่งถึงเพื่อนที่ไม่ได้เปิดเว็บ ปฏิเสธปลายทางแปลก และลบอุปกรณ์ที่ถอนแล้ว', async () => {
  const [a, b] = await makePlayers(2);
  await a.http('POST', '/friends', { username: b.user.username });
  await b.http('POST', '/friends', { username: a.user.username });
  const device = createECDH('prime256v1'), auth = randomBytes(16);
  device.generateKeys();
  const keys = { p256dh: device.getPublicKey().toString('base64url'), auth: auth.toString('base64url') };
  assert.ok(Buffer.from((await b.http('GET', '/push/key')).data.key, 'base64url').length === 65);
  for (const endpoint of ['http://fcm.googleapis.com/a', 'https://localhost/a', 'https://evilfcm.googleapis.com.example.com/a', 'https://fcm.googleapis.com:8443/a', 'https://169.254.169.254/latest'])
    assert.equal((await b.http('POST', '/push', { endpoint, keys })).status, 400, endpoint);
  assert.equal((await b.http('POST', '/push', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'AAAA', auth: keys.auth } })).status, 400);
  assert.equal((await b.http('POST', '/push', { endpoint: `https://fcm.googleapis.com/fcm/send/${run}`, keys })).status, 201);
  assert.ok((await a.http<Friend[]>('GET', '/friends')).data[0].reachable);
  const { code } = await a.send<RoomView>('room:create', { gameId: 'xo' });
  pushed.length = 0;
  await a.send('room:invite', { userId: b.user.id });
  assert.equal(pushed.length, 0, 'คนที่เปิดเว็บอยู่ไม่ต้องแจ้งซ้ำ');
  b.socket.disconnect();
  await sleep(80);
  await a.send('room:invite', { userId: b.user.id });
  const first = await until('แจ้งเตือน', () => pushed[0]), body = JSON.parse(decrypt(first.body, device, auth));
  assert.equal(body.url, `/room/${code}`);
  assert.match(first.auth, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
  pushStatus = 410;
  await a.send('dm:send', { userId: b.user.id, text: 'อยู่ไหน' });
  await until('ลบอุปกรณ์', async () => !(await a.http<Friend[]>('GET', '/friends')).data[0].reachable);
  pushStatus = 201;
});

test('บอท: เปิดห้องแล้วเริ่มทันที เล่นจนจบ ได้เหรียญแต่ไม่กระทบเรตติ้ง', { timeout: 60_000 }, async () => {
  const [p] = await makePlayers(1);
  await assert.rejects(p.send('room:bot', { gameId: 'quiz', level: 'easy' }), /ยังไม่มีบอท/);
  await assert.rejects(p.send('room:bot', { gameId: 'hos', level: 'god' }), /ยังไม่มีบอท/);
  const room = await p.send<RoomView>('room:bot', { gameId: 'hos', level: 'easy' });
  assert.ok(room.status === 'playing' && room.bot === 'easy' && !room.isPublic);
  const other = await Player.create();
  await assert.rejects(other.send('room:join', { code: room.code }), /เริ่มเกมไปแล้ว|เต็ม/);
  while (p.room?.status !== 'finished') {
    const v = await until('ตาเรา', () => { const g = p.game?.view as HosView | undefined; return p.room?.status === 'finished' ? 'end' : g && (g.phase !== 'play' || g.players[g.turn].id === p.user.id) ? g : null; }, 9000);
    if (v === 'end') break;
    if (v.phase !== 'play') { await sleep(100); continue; }
    const m = legalMoves(v.board, v.turn, v.chain)[0], seq = v.last?.seq ?? 0;
    await p.send('game:action', { action: { type: 'move', from: m.from, to: m.to } });
    await until('เดินแล้ว', () => ((p.game!.view as HosView).last?.seq ?? 0) > seq);
  }
  await until('เหรียญ', () => p.room?.results?.some((r) => r.playerId === p.user.id && (r.coinsGained ?? 0) >= 2));
  const seen = (await p.http('GET', `/users/${p.user.username}`)).data;
  assert.ok(seen.stats.length === 0 && seen.user.xp === 0 && seen.achievements.includes('first'));
  assert.ok((await p.http('GET', '/me')).data.coins >= 22);
  assert.equal((await p.http('GET', '/matches')).data.length, 0);
  await p.send('room:configure', { bot: 'hard' });
  await until('เปลี่ยนระดับ', () => p.room?.bot === 'hard');
  await assert.rejects(p.send('room:configure', { gameId: 'quiz' }), /ยังไม่มีบอท/);
  await p.send('room:start');
  await p.send('room:leave');
  assert.equal(p.room, null);
  await assert.rejects(p.send('room:join', { code: room.code }), /ไม่พบห้อง/);
});

test('ภารกิจ เหรียญตรา และร้านค้า: รับได้ครั้งเดียว ซื้อเมื่อเหรียญพอ เพื่อนเห็นของที่ใส่', async () => {
  const [p, q] = await makePlayers(2), day = thaiDay(), { db } = server;
  const today = (await p.http<DailyView>('GET', '/today')).data;
  assert.deepEqual(today.missions.map((m) => m.id), missionsFor(p.user.id, day).map((m) => m.id));
  assert.ok(today.missions.every((m, i) => MISSIONS[i].some((x) => x.id === m.id)) && today.streak === 0);
  assert.equal((await p.http('POST', `/missions/${today.missions[0].id}/claim`)).status, 400);
  assert.equal((await p.http('POST', '/missions/nope/claim')).status, 404);
  for (const m of today.missions) await db.query('insert into lenkabphuean.progress (user_id, day, metric, value) values ($1, $2, $3, $4) on conflict (user_id, day, metric) do update set value = excluded.value', [p.user.id, day, m.metric, m.target]);
  await db.query("update lenkabphuean.users set streak = 6, streak_day = $2::date - 1 where id = $1", [p.user.id, day]);
  let coins = 0;
  for (const m of today.missions) {
    const both = await Promise.all([p.http('POST', `/missions/${m.id}/claim`), p.http('POST', `/missions/${m.id}/claim`)]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], 'กดซ้ำได้รางวัลครั้งเดียว');
    coins += m.coins;
  }
  const done = (await p.http<DailyView>('GET', '/today')).data;
  assert.ok(done.allClaimed && done.streak === 7);
  coins += streakBonus(7) + 150; // เหรียญตราครบ 7 วัน
  assert.equal((await p.http('GET', '/me')).data.coins, coins);
  // ร้านค้า
  const cheap = SHOP.find((i) => i.slot === 'frame')!, dear = SHOP.reduce((a, b) => (b.price > a.price ? b : a));
  await db.query('update lenkabphuean.users set coins = $2 where id = $1', [p.user.id, cheap.price + 5]);
  assert.equal((await p.http('POST', '/items/buy', { item: dear.id })).status, 400);
  assert.equal((await p.http('POST', '/items/equip', { slot: dear.slot, item: dear.id })).status, 403);
  const buys = await Promise.all([1, 2, 3].map(() => p.http('POST', '/items/buy', { item: cheap.id })));
  assert.equal(buys.filter((r) => r.status === 200).length, 1);
  const me = (await p.http('GET', '/me')).data;
  assert.ok(me.coins === 5 && me.look.frame === cheap.id);
  assert.equal((await q.http('GET', `/users/${p.user.username}`)).data.user.look.frame, cheap.id);
  assert.ok(!('coins' in (await q.http('GET', `/users/${p.user.username}`)).data.user), 'คนอื่นไม่เห็นยอดเหรียญ');
  assert.equal((await p.http('POST', '/items/equip', { slot: 'frame', item: null })).data.look.frame, undefined);
});

test('ด่านประจำวันและคำท้า: ด่านเดียวกันทุกคน จำกัดรอบ แจ้งเจ้าของเมื่อถูกแซง', { timeout: 60_000 }, async () => {
  const [a, b] = await makePlayers(2), game = featuredGame(thaiDay()), wrong = Object.keys(SOLO_GAMES).find((g) => g !== game)!;
  const one = (await a.http<SoloStart>('POST', `/solo/${game}/start`, { daily: true })).data, two = (await b.http<SoloStart>('POST', `/solo/${game}/start`, { daily: true })).data;
  assert.ok(one.seed === two.seed && one.triesLeft === 2);
  assert.equal((await a.http('POST', `/solo/${wrong}/start`, { daily: true })).status, 409);
  const tries = await Promise.all([1, 2, 3, 4].map(() => a.http('POST', `/solo/${game}/start`, { daily: true })));
  assert.equal(tries.filter((r) => r.status === 200).length, 2, 'วันละ 3 รอบ');
  // คำท้าในเกมตึก: ปล่อยพลาดเร็ว ๆ
  const play = (seed: number, floors: number) => {
    const g = SOLO_GAMES.tower, s = g.create(seed), inputs: number[] = [];
    let last = 0;
    while (!s.over) {
      const top = s.floors.at(-1), axis = s.floors.length & 1 ? 'x' : 'z', off = Math.abs(sliding(s)[axis as 'x'] - top[axis]);
      if (s.since > 8 && (s.floors.length > floors ? off > 4.5 : off < 0.4)) { inputs.push(s.t - last, 1); last = s.t; g.act(s, 1); }
      if (!s.over) g.step(s);
    }
    return { ticks: s.t + 1, inputs };
  };
  const round = async (p: Player, floors: number, body: object) => {
    const start = (await p.http<SoloStart>('POST', '/solo/tower/start', body)).data, r = play(start.seed, floors);
    await sleep(Math.max(0, (r.ticks / 60 - 2.8) * 1000));
    const done = await p.http<SoloResult>('POST', '/solo/tower/finish', { token: start.token, ...r });
    assert.equal(done.status, 200);
    return { start, result: done.data };
  };
  const mine = await round(a, 1, {});
  assert.ok(mine.result.news.coins > 0);
  assert.equal((await b.http('POST', '/challenges', { run: mine.result.runId })).status, 404, 'ใช้รอบของคนอื่นท้าไม่ได้');
  const { code } = (await a.http('POST', '/challenges', { run: mine.result.runId })).data;
  const seen = await new Player().http('GET', `/challenges/${code}`);
  assert.ok(seen.status === 200 && seen.data.score === mine.result.score && seen.data.user.id === a.user.id && !('seed' in seen.data));
  const news: string[] = [];
  a.socket.on('news', (t: string) => news.push(t));
  const reply = await round(b, 4, { challenge: code });
  assert.equal(reply.start.seed, mine.start.seed);
  assert.ok(reply.result.score > mine.result.score);
  await until('เจ้าของรู้ว่าถูกแซง', () => news.length === 1);
  await until('เหรียญตราคำท้า', async () => (await a.http('GET', `/users/${a.user.username}`)).data.achievements.includes('dare'));
  assert.deepEqual((await a.http('GET', `/challenges/${code}`)).data.top.map((r: SoloRow) => r.user.id), [b.user.id]);
  assert.equal((await a.http('GET', '/challenges/ZZZZZZZZ')).status, 404);
});

test('วาดรูปทายคำ 3 คน: เส้นถึงทุกจอทันที คนกลับเข้ามาเห็นรูปครบ และคำตอบไม่หลุด', { timeout: 60_000 }, async () => {
  const ps = await makePlayers(3);
  await startMatch(ps, 'draw', { rounds: 1, seconds: 50 });
  const view = (p: Player) => p.game!.view as DrawView;
  await until('ทุกจอพร้อม', () => ps.every((p) => p.game));
  const drawer = ps.find((p) => view(p).drawer === p.user.id)!, [g1, g2] = ps.filter((p) => p !== drawer), relays: any[] = [];
  g1.socket.on('game:relay', (r: any) => relays.push(r));
  await drawer.send('game:action', { action: { type: 'pick', index: 0 } });
  await until('เริ่มวาด', () => ps.every((p) => view(p).phase === 'draw'));
  const word = view(drawer).word!;
  assert.ok(word && view(g1).word === null);
  drawer.socket.emit('game:input', { type: 'draw', op: { t: 'begin', c: 0, w: 1, x: 5, y: 5 } });
  drawer.socket.emit('game:input', { type: 'draw', op: { t: 'move', p: [10, 10, 20, 20] } });
  await until('เส้นมาถึง', () => relays.length === 2);
  g2.socket.disconnect();
  await sleep(60);
  g2.game = null;
  await g2.connect();
  assert.deepEqual((await until('ภาพเต็ม', () => g2.game?.view as DrawView)).strokes, [{ c: 0, w: 1, p: [5, 5, 10, 10, 20, 20] }]);
  await g1.fails('room:chat', { text: `เฉลย ${word}` }, /เฉลยคำตอบ/);
  await g1.send('game:action', { action: { type: 'guess', text: word } });
  await until('คนทายถูกเห็นคำ', () => view(g1).word === word);
  assert.ok(!JSON.stringify(view(g2)).includes(word));
  await g2.send('game:action', { action: { type: 'guess', text: word } });
  await until('เฉลย', () => view(drawer).phase === 'reveal' && view(drawer).players.find((p) => p.id === drawer.user.id)!.score === 60);
  await leaveAll(ps);
});

test('หมากฮอส 2 คน: เล่นผ่านเซิร์ฟเวอร์จนจบ ทุกจอเห็นตรงกันทุกตา', { timeout: 90_000 }, async () => {
  const ps = await makePlayers(2);
  await startMatch(ps, 'hos', { theme: 'cafe', seconds: 90 });
  const view = () => ps[0].game!.view as HosView;
  for (let i = 0; i < 400 && view().phase === 'play'; i++) {
    const v = view(), moves = legalMoves(v.board, v.turn, v.chain), move = moves[(i * 7) % moves.length], seq = v.last?.seq ?? 0;
    await ps.find((p) => p.user.id === v.players[v.turn].id)!.send('game:action', { action: { type: 'move', from: move.from, to: move.to } });
    await until('ทุกจอได้รับตาเดิน', () => ps.every((p) => ((p.game!.view as HosView).last?.seq ?? 0) > seq));
    assert.deepEqual(ps[0].game!.view, ps[1].game!.view);
  }
  assert.equal(view().phase, 'over');
  const r = await results(ps[0], 12_000);
  assert.equal(r[0].placement, 1);
  assert.equal(r[1].placement, view().winner === null ? 1 : 2);
  await leaveAll(ps);
});

test('Quiz 8 คน: ตอบพร้อมกัน เฉลยไม่หลุดก่อนเวลา และจัดอันดับ', { timeout: 120_000 }, async () => {
  const ps = await makePlayers(8);
  await startMatch(ps, 'quiz', { rounds: 5, seconds: 10 });
  const { rows } = await server.db.query('select question, choices from lenkabphuean.quiz_questions');
  const key = new Map(rows.map((r) => [r.question, r.choices[0]]));
  for (let round = 0; round < 5; round++) {
    await Promise.all(ps.map((p) => until(`ข้อ ${round + 1}`, () => (p.game!.view as QuizView).phase === 'question' && p.game!.view.round === round, 15_000)));
    await Promise.all(ps.map((p, i) => {
      const v: QuizView = p.game!.view;
      assert.equal(v.answer, null);
      assert.ok(v.players.every((x) => x.choice === null));
      const right = v.choices.indexOf(key.get(v.question));
      // ผู้เล่น i ตอบถูก (8 - i) ข้อแรก
      return p.send('game:action', { action: { type: 'answer', round, choice: i <= 5 - round ? right : (right + 1) % 4 } });
    }));
    await until('เฉลย', () => ps[7].game!.view.phase !== 'question');
    assert.notEqual(ps[7].game!.view.answer, null);
  }
  const r = await results(ps[0]);
  assert.equal(r.length, 8);
  assert.ok(r.findIndex((x) => x.playerId === ps[0].user.id) < r.findIndex((x) => x.playerId === ps[5].user.id));
  assert.equal(r[0].placement, 1);
  await leaveAll(ps);
});

test('Racing 8 คน: ส่งคำสั่งแบบเรียลไทม์ รถทุกคันวิ่งจริง และจบการแข่ง', { timeout: 120_000 }, async () => {
  const ps = await makePlayers(8);
  await startMatch(ps, 'racing', { laps: 1, track: 'meadow' });
  const first: RacingView = ps[0].game!.view;
  const track = trackById(first.trackId);
  const before = ps.map((p) => p.updates);
  const t0 = Date.now();
  let seq = 0;
  const loop = setInterval(() => {
    seq++;
    for (const p of ps) {
      const car = (p.game!.view as RacingView).cars?.find((c) => c.id === p.user.id);
      if (!car) continue;
      const aim = track.points[(car.idx + 16) % track.points.length];
      let d = Math.atan2(aim.y - car.y, aim.x - car.x) - car.angle;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      p.socket.emit('game:input', [seq, Math.abs(d) > 0.7 ? 0.2 : 1, Math.max(-1, Math.min(1, d * 3)), 0]);
    }
  }, 33);
  await sleep(6000);
  const rate = (ps[3].updates - before[3]) / ((Date.now() - t0) / 1000);
  assert.ok(rate > 12 && rate < 18, `อัปเดต ${rate.toFixed(1)} ครั้ง/วินาที`);
  assert.ok((ps[0].game!.view as RacingView).cars.every((c, i) => c.progress > first.cars[i].progress));
  ps[0].socket.emit('game:input', { bad: true });
  ps[0].socket.emit('game:input', [Number.MAX_VALUE, 'x', null, {}]);
  const r = await results(ps[0], 90_000);
  clearInterval(loop);
  assert.equal(r.length, 8);
  assert.ok(r.filter((x) => /วินาที/.test(x.detail ?? '')).length >= 6);
  await leaveAll(ps);
});

test('หลุดแล้วกลับ: ห้องและเกมเดิมยังอยู่ ส่วนคนที่ไม่กลับมาถือว่าแพ้', { timeout: 60_000 }, async () => {
  const ps = await makePlayers(3);
  const code = await startMatch(ps, 'ludo', { tokens: 4 });
  ps[1].socket.disconnect();
  await until('เห็นว่าหลุด', () => ps[0].room!.players.some((p) => !p.connected));
  ps[1].room = ps[1].game = null;
  await ps[1].connect();
  await until('กลับเข้าเกม', () => ps[1].room?.code === code && ps[1].game?.gameId === 'ludo');
  assert.ok(ps[0].room!.players.every((p) => p.connected));
  ps[2].socket.disconnect();
  await until('หมดเวลารอ', () => ps[0].room!.players.some((p) => p.left), 4000);
  await ps[1].send('room:leave');
  const r = await results(ps[0], 5000);
  assert.equal(r[0].playerId, ps[0].user.id, 'เหลือคนเดียวชนะทันที');
  assert.equal(r.length, 3);
  await ps[0].send('room:leave');
});

test('เซิร์ฟเวอร์รีสตาร์ต: เกม Ludo เล่นต่อจากเดิมได้', { timeout: 60_000 }, async () => {
  const ps = await makePlayers(2);
  const code = await startMatch(ps, 'ludo', { tokens: 2 });
  const v: LudoView = ps[0].game!.view;
  const turn = ps.find((p) => p.user.id === v.players[v.turn].id)!;
  await turn.send('game:action', { action: { type: 'roll' } });
  const rolls = (await until('ทอยแล้ว', () => (ps[0].game!.view.rollSeq > 0 ? ps[0].game!.view : null)) as LudoView).rollSeq;
  await server.close();
  server = await startServer(config, timings);
  for (const p of ps) { p.room = p.game = null; await p.connect(); }
  await until('ห้องเดิม', () => ps.every((p) => p.room?.code === code && p.room.status === 'playing' && p.game));
  assert.ok(ps[0].game!.view.rollSeq >= rolls);
  await leaveAll(ps);
});
