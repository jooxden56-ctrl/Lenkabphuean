import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`ต้องตั้งค่า ${name} (ดูตัวอย่างใน .env.example)`);
  return value;
}

export interface Config {
  port: number;
  databaseUrl: string;
  databaseSsl: 'off' | 'verify' | 'no-verify';
  databaseCa?: string;
  redisUrl: string;
  cookieSecure: boolean;
  trustProxy: number;
  /** ชื่อผู้ใช้ของผู้ดูแล (ตัวพิมพ์เล็ก) */
  admins: string[];
}

export const loadConfig = (): Config => ({
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: required('DATABASE_URL'),
  databaseSsl: process.env.DATABASE_SSL === '1' ? 'verify'
    : process.env.DATABASE_SSL === 'no-verify' ? 'no-verify' : 'off',
  // บางโฮสต์เก็บค่าหลายบรรทัดไม่ได้ จึงยอมรับ \n แบบตัวอักษรด้วย
  databaseCa: process.env.DATABASE_CA_CERT?.replaceAll('\\n', '\n') || undefined,
  redisUrl: required('REDIS_URL'),
  cookieSecure: process.env.COOKIE_SECURE === '1',
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  admins: (process.env.ADMIN_USERNAMES ?? '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean),
});
