import { Redis } from 'ioredis';
import { UserError } from './errors.ts';

export type Cache = InstanceType<typeof Redis>;

export function connectRedis(url: string): Cache {
  const redis = new Redis(url);
  redis.on('error', (err: Error) => console.error('[redis]', err.message));
  return redis;
}

/** จำกัดจำนวนครั้งต่อช่วงเวลา นับใน Redis */
export async function rateLimit(redis: Cache, key: string, max: number, seconds: number, message = 'ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่') {
  const k = `rl:${key}`;
  const count = await redis.incr(k);
  if (count === 1) await redis.expire(k, seconds);
  if (count > max) throw new UserError(message, 429);
}
