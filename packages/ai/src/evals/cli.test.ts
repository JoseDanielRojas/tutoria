import { afterEach, describe, expect, it, vi } from 'vitest';
import { main } from './cli.ts';

// Only paths that return before any API client is created are exercised here.
describe('BE-AI-06 evals CLI (no API calls)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('BE-AI-06 --dry-run validates the cases and exits 0', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await expect(main(['--dry-run', '--subject', 'math'])).resolves.toBe(0);
    expect(String(write.mock.calls[0]?.[0])).toMatch(/Loaded \d+ eval case/);
  });

  it('BE-AI-06 rejects an unknown prompt and an invalid cost cap', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await expect(main(['--prompt', 'nope'])).resolves.toBe(2);
    await expect(main(['--prompt', 'safety', '--max-usd', '0'])).resolves.toBe(2);
  });
});
