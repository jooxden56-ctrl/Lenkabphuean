import { loadConfig } from './config.ts';
import { startServer } from './app.ts';

const server = await startServer(loadConfig());
console.log(`เปิดที่ http://localhost:${server.port}`);

let closing = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, async () => {
    if (closing) return;
    closing = true;
    await server.close();
    process.exit(0);
  });
}
