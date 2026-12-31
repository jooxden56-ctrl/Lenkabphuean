import { createServer, type IncomingMessage } from 'node:http';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Server } from 'socket.io';
import type { Config } from './config.ts';
import { connectDb, migrate } from './db.ts';
import { connectRedis } from './redis.ts';
import { Sessions, sameOrigin } from './auth.ts';
import { UserError } from './errors.ts';
import { Push } from './push.ts';
import { sharePage } from './share.ts';
import { apiRoutes } from './routes/api.ts';
import { RoomManager, type RoomTimings } from './realtime/rooms.ts';
import { attachSockets } from './realtime/sockets.ts';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));

export async function startServer(config: Config, timings?: RoomTimings, options: { fetch?: typeof fetch } = {}) {
  const db = connectDb(config);
  const redis = connectRedis(config.redisUrl);
  await migrate(db);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  const http = createServer(app);
  const io = new Server(http, {
    maxHttpBufferSize: 16_384,
    // เบราว์เซอร์ส่งคุกกี้ไปกับ WebSocket เสมอ จึงต้องตรวจว่ามาจากเว็บของเราเอง
    allowRequest: (req: IncomingMessage, done: (err: string | null, ok: boolean) => void) =>
      done(null, sameOrigin(req.headers.origin, req.headers.host)),
  });

  const sessions = new Sessions(redis, config);
  const rooms = new RoomManager(io, db, redis, timings);
  await rooms.restore();
  const push = new Push(db, options.fetch);
  attachSockets(io, { db, redis, sessions, rooms, push });

  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    next();
  });
  app.get('/healthz', async (_req, res) => {
    await Promise.all([db.query('select 1'), redis.ping()]);
    res.json({ ok: true });
  });
  // ผลเกมเดี่ยวคือรายการกดทั้งรอบ จึงใหญ่กว่าคำขออื่น
  app.use('/api/solo', express.json({ limit: '256kb' }));
  app.use('/api', express.json({ limit: '16kb' }), apiRoutes({ db, redis, sessions, rooms, io, push, admins: config.admins }));
  app.use('/api', () => { throw new UserError('ไม่พบสิ่งที่เรียก', 404); });
  app.use(express.static(DIST, { index: false, setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache') }));
  app.get(/.*/, async (req, res) => { res.type('html').set('Cache-Control', 'no-cache').send(await sharePage(db, DIST, req)); });

  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    // status 4xx จาก express.json เช่น JSON ผิดรูปแบบ
    const status = err.status ?? 500;
    if (status >= 500) console.error('[http]', err);
    res.status(status).json({ error: err instanceof UserError ? err.message : status < 500 ? 'คำขอไม่ถูกต้อง' : 'ระบบขัดข้อง ลองใหม่อีกครั้ง' });
  });

  await new Promise<void>((resolve) => http.listen(config.port, resolve));
  const address = http.address();
  const port = typeof address === 'object' && address ? address.port : config.port;

  return {
    port, db, redis,
    async close() {
      await rooms.shutdown();
      await io.close();
      await new Promise((resolve) => { http.close(resolve); http.closeAllConnections(); });
      await db.end();
      await redis.quit();
    },
  };
}
