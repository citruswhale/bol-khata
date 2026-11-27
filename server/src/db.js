// Database access.
//
// In Docker we talk to a real PostgreSQL (DATABASE_URL). For local hacking and
// tests we fall back to PGlite, which is Postgres compiled to WASM: same SQL,
// no server to install. Both expose the same tiny `query(sql, params)` API.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export async function createDb({ url = process.env.DATABASE_URL, dataDir } = {}) {
  let db;
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url, max: 10 });
    // Postgres in docker may still be booting; retry for ~30s
    for (let attempt = 1; ; attempt++) {
      try {
        await pool.query('select 1');
        break;
      } catch (err) {
        if (attempt >= 30) throw err;
        console.log(`[db] waiting for postgres (${attempt}) ${err.code || err.message}`);
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    db = {
      kind: 'postgres',
      query: (sql, params = []) => pool.query(sql, params),
      exec: (sql) => pool.query(sql),
      close: () => pool.end(),
    };
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const dir = dataDir === undefined ? path.resolve(here, '../data/pglite') : dataDir;
    if (dir) fs.mkdirSync(dir, { recursive: true });
    const lite = dir ? new PGlite(dir) : new PGlite();
    await lite.waitReady;
    db = {
      kind: dir ? 'pglite' : 'pglite-memory',
      query: (sql, params = []) => lite.query(sql, params),
      exec: (sql) => lite.exec(sql),
      close: () => lite.close(),
    };
  }
  await migrate(db);
  return db;
}

async function migrate(db) {
  const sql = fs.readFileSync(path.join(here, 'schema.sql'), 'utf8');
  await db.exec(sql);
}
