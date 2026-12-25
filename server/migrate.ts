import { loadConfig } from './config.ts';
import { connectDb, migrate } from './db.ts';

const db = connectDb(loadConfig());
await migrate(db);
await db.end();
