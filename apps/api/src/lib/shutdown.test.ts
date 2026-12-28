import { Writable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from './logger.ts';
import { createShutdown, type ClosableServer } from './shutdown.ts';

function setup(destroy: () => Promise<void> = () => Promise.resolve()) {
  const sink = new Writable({ write: (_c, _e, cb) => cb() });
  let onClosed: (() => void) | undefined;
  const server = {
    close: vi.fn((cb?: () => void) => {
      onClosed = cb;
    }),
    closeIdleConnections: vi.fn(),
  } satisfies ClosableServer;
  const db = { destroy: vi.fn(destroy) };
  const exit = vi.fn<(code: number) => void>();
  const shutdown = createShutdown({
    server,
    db,
    logger: createLogger({ level: 'silent' }, sink),
    timeoutMs: 10_000,
    exit,
  });
  return { shutdown, server, db, exit, finishClose: () => onClosed?.() };
}

describe('graceful shutdown (specs/backend.md NFR availability)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('closes idle connections, then the pool, and exits 0', async () => {
    const { shutdown, server, db, exit, finishClose } = setup();
    shutdown('SIGTERM');
    expect(server.close).toHaveBeenCalledOnce();
    expect(server.closeIdleConnections).toHaveBeenCalledOnce();
    expect(db.destroy).not.toHaveBeenCalled();
    finishClose();
    await vi.runAllTimersAsync();
    expect(db.destroy).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  it('forces exit after 10 s when connections stay open', async () => {
    const { shutdown, db, exit } = setup(() => new Promise<void>(() => undefined));
    shutdown('SIGTERM');
    await vi.advanceTimersByTimeAsync(9_999);
    expect(exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(db.destroy).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('ignores repeated signals', () => {
    const { shutdown, server } = setup();
    shutdown('SIGTERM');
    shutdown('SIGINT');
    expect(server.close).toHaveBeenCalledOnce();
  });

  it('exits 1 when the pool fails to close', async () => {
    const { shutdown, exit, finishClose } = setup(() => Promise.reject(new Error('boom')));
    shutdown('SIGTERM');
    finishClose();
    await vi.runAllTimersAsync();
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });
});
