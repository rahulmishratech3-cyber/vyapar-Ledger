import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { buildVerifiedTlsOptions, stripConflictingSslParams } from './tls.ts';

declare global {
  var _postgresPool: Pool | undefined;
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
      const ssl = buildVerifiedTlsOptions(process.env['DATABASE_SSL_CA']);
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
