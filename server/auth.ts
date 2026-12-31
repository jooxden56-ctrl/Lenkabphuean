import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Config } from './config.ts';
import type { Cache } from './redis.ts';
import { UserError } from './errors.ts';

const COOKIE = 'lkp_session';
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const N = 16384, R = 8, P = 1, KEY = 32;

const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password.normalize('NFKC'), salt, KEY, { N, r: R, p: P }, (err, key) => (err ? reject(err) : resolve(key)));
});

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}

// ใช้เทียบเมื่อไม่พบผู้ใช้ เพื่อให้เวลาตอบไม่บอกใบ้ว่าชื่อนี้มีอยู่จริงหรือไม่
const DUMMY = await hashPassword(randomBytes(16).toString('hex'));

export async function verifyPassword(password: string, stored: string | undefined) {
  const [, salt, key] = (stored ?? DUMMY).split('$');
  const actual = await derive(password, Buffer.from(salt, 'base64'));
  return timingSafeEqual(actual, Buffer.from(key, 'base64')) && stored !== undefined;
}

export const sessionKey = (token: string) => createHash('sha256').update(token).digest('hex');

export function readToken(cookieHeader: string | undefined): string | null {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]+)`).exec(cookieHeader ?? '');
  return m ? m[1] : null;
}

export class Sessions {
  private redis: Cache;
  private config: Config;
  constructor(redis: Cache, config: Config) {
    this.redis = redis;
    this.config = config;
  }

  async start(res: Response, userId: string) {
    const token = randomBytes(32).toString('base64url');
    await this.redis.set(`sess:${sessionKey(token)}`, `${userId} ${Date.now()}`, 'EX', SESSION_SECONDS);
    res.cookie(COOKIE, token, {
      httpOnly: true, sameSite: 'lax', secure: this.config.cookieSecure, path: '/', maxAge: SESSION_SECONDS * 1000,
    });
  }

  async userIdFor(cookieHeader: string | undefined): Promise<string | null> {
    const token = readToken(cookieHeader), saved = token && await this.redis.get(`sess:${sessionKey(token)}`);
    if (!saved) return null;
    // เซสชันรุ่นก่อนไม่มีเวลาเริ่ม ถือว่าเก่าที่สุด
    const [userId, at = '0'] = saved.split(' ');
    const cut = await this.redis.get(`sess-cut:${userId}`);
    return cut && Number(at) < Number(cut) ? null : userId;
  }

  /** ออกจากระบบทุกเครื่องของบัญชีนี้ */
  async endAll(userId: string) {
    await this.redis.set(`sess-cut:${userId}`, String(Date.now()), 'EX', SESSION_SECONDS);
  }

  async end(req: Request, res: Response): Promise<string | null> {
    const token = readToken(req.headers.cookie);
    res.clearCookie(COOKIE, { path: '/' });
    if (!token) return null;
    await this.redis.del(`sess:${sessionKey(token)}`);
    return sessionKey(token);
  }

  require = async (req: Request, res: Response, next: NextFunction) => {
    const userId = await this.userIdFor(req.headers.cookie);
    if (!userId) throw new UserError('กรุณาเข้าสู่ระบบ', 401);
    res.locals.userId = userId;
    next();
  };
}

/** ปฏิเสธคำขอที่ส่งมาจากเว็บอื่น */
export function sameOrigin(origin: string | undefined, host: string | undefined) {
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
