import {
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type CompiledQuery,
  type DatabaseConnection,
  type Driver,
  type QueryResult,
} from 'kysely';

export interface RecordedQuery {
  sql: string;
  parameters: readonly unknown[];
}

/** Kysely instance whose driver records SQL instead of talking to Postgres (unit tests only). */
export function createRecordingDb<DBT>(): { db: Kysely<DBT>; queries: RecordedQuery[] } {
  const queries: RecordedQuery[] = [];
  const connection: DatabaseConnection = {
    executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
      queries.push({ sql: query.sql, parameters: query.parameters });
      return Promise.resolve({ rows: [] });
    },
    streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
      throw new Error('not supported');
    },
  };
  const record = (text: string): Promise<void> => {
    queries.push({ sql: text, parameters: [] });
    return Promise.resolve();
  };
  const driver: Driver = {
    init: () => Promise.resolve(),
    acquireConnection: () => Promise.resolve(connection),
    beginTransaction: () => record('begin'),
    commitTransaction: () => record('commit'),
    rollbackTransaction: () => record('rollback'),
    releaseConnection: () => Promise.resolve(),
    destroy: () => Promise.resolve(),
  };
  const db = new Kysely<DBT>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => driver,
      createIntrospector: (k) => new PostgresIntrospector(k),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
  return { db, queries };
}
