import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { buildVerifiedTlsOptions, loadConfiguredCaCert, stripConflictingSslParams } from './tls.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function createFailingPool(message: string): Pool {
  const err = new Error(message);
  const pool = new Pool({ max: 0, idleTimeoutMillis: 1 });
  pool.connect = ((...args: unknown[]) => {
    const maybeCb = args[args.length - 1];
    if (typeof maybeCb === 'function') {
      (maybeCb as (e: Error) => void)(err);
      return;
    }
    return Promise.reject(err);
  }) as Pool['connect'];
  pool.query = ((...args: unknown[]) => {
    const maybeCb = args[args.length - 1];
    if (typeof maybeCb === 'function') {
      (maybeCb as (e: Error) => void)(err);
      return;
    }
    return Promise.reject(err);
  }) as Pool['query'];
  return pool;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = process.env['DATABASE_URL']?.trim();
    if (databaseUrl) {
      let cleanUrl = databaseUrl;
      try {
        cleanUrl = stripConflictingSslParams(new URL(databaseUrl));
      } catch {
        // Leave connectionString as-is so pg reports any malformed URL clearly
      }

      let ssl: { rejectUnauthorized: true; ca?: string[] };
      try {
        ssl = buildVerifiedTlsOptions(loadConfiguredCaCert(cleanUrl));
      } catch (error) {
        const rawMsg = error instanceof Error ? error.message : 'Invalid DATABASE_SSL_CA value.';
        const cleanMsg = rawMsg.startsWith('INVALID_URL:')
          ? rawMsg.slice('INVALID_URL:'.length)
          : rawMsg;
        const friendlyMsg = `Invalid DATABASE_SSL_CA environment variable: ${cleanMsg}`;
        console.error(friendlyMsg);
        global._postgresPool = createFailingPool(friendlyMsg);
        return global._postgresPool;
      }

      global._postgresPool = new Pool({
        connectionString: cleanUrl,
        ssl,
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env['SQL_HOST'],
        user: process.env['SQL_USER'],
        password: process.env['SQL_PASSWORD'],
        database: process.env['SQL_DB_NAME'],
        max: 10,
        connectionTimeoutMillis: 15000,
      });
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });

