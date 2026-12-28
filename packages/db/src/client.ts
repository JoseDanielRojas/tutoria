import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import type { DB } from './generated/types.ts';

export type Db = Kysely<DB>;

export interface CreateDbOptions {
  connectionString: string;
  /** Max pool size. Default 10. */
  max?: number;
}

/** Creates the Kysely client. One per process; call `db.destroy()` on shutdown. */
export function createDb({ connectionString, max = 10 }: CreateDbOptions): Db {
  const pool = new pg.Pool({ connectionString, max });
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}

/** Cheap connectivity check for readiness probes [BE-X-10]. */
export async function pingDb(db: Kysely<DB>): Promise<void> {
  await sql`select 1`.execute(db);
}
