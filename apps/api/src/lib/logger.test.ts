import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger, safeErrorFields } from './logger.ts';

function capture() {
  const lines: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _enc, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });
  return { logger: createLogger({ level: 'info' }, sink), lines };
}

describe('BE-X-06 logger privacy', () => {
  it('BE-X-06 removes bodies, text, names, emails and auth headers', () => {
    const { logger, lines } = capture();
    logger.info(
      {
        studentId: 's1',
        body: { text: 'hola' },
        text: 'mensaje',
        email: 'ana@example.com',
        displayName: 'Sofía',
        req: { headers: { authorization: 'Bearer abc' } },
      },
      'x',
    );
    const out = lines.join('');
    expect(out).toContain('"studentId":"s1"');
    for (const leaked of ['hola', 'mensaje', 'ana@example.com', 'Sofía', 'Bearer abc']) {
      expect(out).not.toContain(leaked);
    }
  });

  it('BE-X-06 safeErrorFields drops the error message', () => {
    const fields = safeErrorFields(new Error('contains ana@example.com'));
    expect(fields.errName).toBe('Error');
    expect(JSON.stringify(fields)).not.toContain('ana@example.com');
  });
});
