import { useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  Ack, ChatMessage, DirectMessage, Friend, GameMeta, GameUpdate, Invite, LobbyRoom, PublicUser, RoomView,
} from '../shared/types.ts';

interface State {
  ready: boolean;
  loadError: string | null;
  me: PublicUser | null;
  games: GameMeta[];
  online: boolean;
  /** undefined = ยังไม่รู้ว่าค้างอยู่ในห้องหรือไม่ */
  room: RoomView | null | undefined;
  game: GameUpdate | null;
  lobby: LobbyRoom[];
  friends: Friend[];
  invites: Invite[];
  toast: { id: number; text: string; tone: 'error' | 'info' } | null;
}

let state: State = {
  ready: false, loadError: null, me: null, games: [], online: false, room: undefined, game: null,
  lobby: [], friends: [], invites: [], toast: null,
};
const listeners = new Set<() => void>();
export const getState = () => state;
export function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export function useStore<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state));
}

// ── เวลาเซิร์ฟเวอร์ ─────────────────────────────────────────────────
// ค่าที่น้อยที่สุดของ (เวลาที่ได้รับ - เวลาที่ส่ง) คือแพ็กเก็ตที่หน่วงน้อยสุด จึงใกล้เคียงความจริงที่สุด
let offset = Infinity;
export function noteServerTime(now: number) { offset = Math.min(offset, Date.now() - now); }
export const serverNow = () => Date.now() - (offset === Infinity ? 0 : offset);

// ── ข้อความแจ้ง ─────────────────────────────────────────────────────
let toastId = 0;
export function toast(text: string, tone: 'error' | 'info' = 'info') {
  const id = ++toastId;
  setState({ toast: { id, text, tone } });
  setTimeout(() => { if (state.toast?.id === id) setState({ toast: null }); }, 4000);
}
export const report = (err: unknown) => toast(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด', 'error');

// ── HTTP ────────────────────────────────────────────────────────────
export class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}
export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new HttpError('ต่อเซิร์ฟเวอร์ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && state.me) signedOut();
    throw new HttpError(data.error ?? 'ระบบขัดข้อง ลองใหม่อีกครั้ง', res.status);
  }
  return data as T;
}

// ── Socket.IO ───────────────────────────────────────────────────────
export const socket: Socket = io({ autoConnect: false, transports: ['websocket', 'polling'] });

export async function send<T = unknown>(event: string, payload: unknown = {}): Promise<T> {
  let reply: Ack<T>;
  try {
    reply = await socket.timeout(8000).emitWithAck(event, payload);
  } catch {
    throw new Error('เซิร์ฟเวอร์ไม่ตอบ ลองใหม่อีกครั้ง');
  }
  if (!reply.ok) throw new Error(reply.error);
  return reply.data;
}

export const refreshFriends = () => api<Friend[]>('GET', '/friends').then((friends) => setState({ friends })).catch(() => {});

let watchingLobby = false;
export function watchLobby(on: boolean) {
  watchingLobby = on;
  if (!socket.connected) return;
  if (on) send<LobbyRoom[]>('lobby:watch').then((lobby) => setState({ lobby })).catch(() => {});
  else send('lobby:unwatch').catch(() => {});
}

socket.on('connect', async () => {
  setState({ online: true });
  offset = Infinity;
  try {
    const { inRoom } = await send<{ inRoom: boolean }>('hello');
    if (!inRoom) setState({ room: null, game: null });
  } catch (err) { report(err); }
  if (watchingLobby) watchLobby(true);
  void refreshFriends();
});
socket.on('disconnect', (reason: string) => {
  setState({ online: false });
  // เซิร์ฟเวอร์ตัดเอง เช่น ออกจากระบบจากแท็บอื่น ให้ตรวจสอบบัญชีอีกครั้ง
  if (reason === 'io server disconnect') void boot();
});
socket.on('connect_error', (err: Error) => {
  setState({ online: false });
  if (err.message === 'unauthorized') signedOut();
});
socket.on('room:state', (room: RoomView | null) => {
  const fresh = !room || room.status === 'lobby' || (room.status === 'playing' && state.room?.status !== 'playing');
  // เกมใหม่จะส่ง state มาหลังสถานะห้องเสมอ
  setState(fresh ? { room, game: null } : { room });
});
socket.on('room:chat', (m: ChatMessage) => {
  const { room } = state;
  if (room && !room.chat.some((c) => c.id === m.id)) setState({ room: { ...room, chat: [...room.chat, m].slice(-60) } });
});
socket.on('room:kicked', () => toast('หัวหน้าห้องนำคุณออกจากห้อง'));
socket.on('game:state', (game: GameUpdate) => {
  noteServerTime(game.now);
  // Mini Racing ส่งวินาทีละ 15 ครั้งและวาดเองผ่าน socket โดยตรง ไม่ต้องปลุก React ทุกครั้ง
  if (game.gameId === 'racing' && state.game?.gameId === 'racing') state.game = game;
  else setState({ game });
});
socket.on('lobby:rooms', (lobby: LobbyRoom[]) => setState({ lobby }));
socket.on('friends:changed', () => void refreshFriends());
socket.on('me:changed', () => void api<PublicUser>('GET', '/me').then((me) => setState({ me })).catch(() => {}));
socket.on('invite', (invite: Invite) => {
  setState({ invites: [...state.invites.filter((i) => i.code !== invite.code), invite].slice(-3) });
  setTimeout(() => setState({ invites: state.invites.filter((i) => i !== invite) }), 60_000);
});
socket.on('dm', (m: DirectMessage) => { if (m.senderId !== state.me?.id) void refreshFriends(); });

export function signedIn(me: PublicUser) {
  setState({ me, room: undefined });
  socket.connect();
}
export function signedOut() {
  socket.disconnect();
  setState({ me: null, room: null, game: null, friends: [], invites: [], lobby: [] });
}
export async function boot() {
  try {
    setState({ loadError: null });
    const games = await api<GameMeta[]>('GET', '/games');
    const me = await api<PublicUser>('GET', '/me').catch((err: HttpError) => {
      if (err.status === 401) return null;
      throw err;
    });
    setState({ games });
    if (me) signedIn(me);
    else signedOut();
    setState({ ready: true });
  } catch (err) {
    setState({ loadError: (err as Error).message });
  }
}
