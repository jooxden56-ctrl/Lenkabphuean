import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';
import type { Config } from './config.ts';

export type Db = InstanceType<typeof pg.Pool>;
export type Tx = Pick<Db, 'query'>;

export function connectDb(config: Config): Db {
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: 10,
    ssl: config.databaseSsl === 'off' ? undefined : { rejectUnauthorized: config.databaseSsl === 'verify' },
  });
  pool.on('error', (err: Error) => console.error('[db]', err.message));
  return pool;
}

export async function transaction<T>(db: Db, run: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('begin');
    const out = await run(client);
    await client.query('commit');
    return out;
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function migrate(db: Db) {
  const dir = new URL('./migrations/', import.meta.url);
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  await transaction(db, async (tx) => {
    // กันสองโปรเซสรัน migration พร้อมกัน
    await tx.query('select pg_advisory_xact_lock(727001)');
    await tx.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
    const done = new Set((await tx.query('select name from schema_migrations')).rows.map((r) => r.name));
    for (const file of files) {
      if (done.has(file)) continue;
      await tx.query(await readFile(new URL(file, dir), 'utf8'));
      await tx.query('insert into schema_migrations (name) values ($1)', [file]);
      console.log('[db] migrated', file);
    }
  });
}
