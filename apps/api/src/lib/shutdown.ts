import { safeErrorFields, type Logger } from './logger.ts';

/** The parts of `node:http` Server used on shutdown (http2 servers lack closeIdleConnections). */
export interface ClosableServer {
  close(callback?: (err?: Error) => void): unknown;
  closeIdleConnections?: () => void;
}

export interface ShutdownDeps {
  server: ClosableServer;
  db: { destroy(): Promise<void> };
  logger: Logger;
  /** Hard deadline after which the pool is destroyed and the process exits anyway. */
  timeoutMs?: number;
  exit?: (code: number) => void;
}

export const SHUTDOWN_TIMEOUT_MS = 10_000;

/**
 * Graceful shutdown: stop accepting connections, drop idle keep-alive sockets, wait for
 * in-flight requests, then close the DB pool. Long-lived connections (e.g. SSE streams) must
 * not block a deploy, so after `timeoutMs` the pool is destroyed and the process exits with 1.
 * Returns an idempotent handler for SIGTERM/SIGINT.
 */
export function createShutdown({
  server,
  db,
  logger,
  timeoutMs = SHUTDOWN_TIMEOUT_MS,
  exit = (code) => process.exit(code),
}: ShutdownDeps): (signal: string) => void {
  let shuttingDown = false;
  let finished = false;

  const finish = (code: number): void => {
    if (finished) return;
    finished = true;
    exit(code);
  };

  const closeDb = (): void => {
    db.destroy().then(
      () => finish(0),
      (err: unknown) => {
        logger.error(safeErrorFields(err), 'db close failed');
        finish(1);
      },
    );
  };

  return (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'api shutting down');

    const timer = setTimeout(() => {
      logger.warn({ timeoutMs }, 'shutdown timed out; forcing exit');
      // pool.end() waits for checked-out clients, which may be the ones still hanging:
      // start it, but do not wait for it.
      db.destroy().catch((err: unknown) => logger.error(safeErrorFields(err), 'db close failed'));
      finish(1);
    }, timeoutMs);
    timer.unref();

    server.close(() => {
      clearTimeout(timer);
      closeDb();
    });
    server.closeIdleConnections?.();
  };
}
