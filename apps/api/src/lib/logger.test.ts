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
  it('BE-X-06 M01-R05 removes bodies, text, names, emails, interestOther and auth headers', () => {
    const { logger, lines } = capture();
    logger.info(
      {
        studentId: 's1',
        body: { text: 'hola' },
        text: 'mensaje',
        email: 'ana@example.com',
        displayName: 'Sofía',
        interestOther: 'volcanes',
        student: { interest_other: 'caballos' },
        req: { headers: { authorization: 'Bearer abc' } },
      },
      'x',
    );
    const out = lines.join('');
    expect(out).toContain('"studentId":"s1"');
    for (const leaked of [
      'hola',
      'mensaje',
      'ana@example.com',
      'Sofía',
      'volcanes',
      'caballos',
      'Bearer abc',
    ]) {
      expect(out).not.toContain(leaked);
    }
  });

  it('BE-X-06 removes content keys at any depth, in any casing', () => {
    const { logger, lines } = capture();
    logger.info(
      {
        sessionId: 'sess1',
        session: { last: { text: 'deep-text', turn: { answer: 'deep-answer', turnId: 't1' } } },
        items: [{ content: 'array-content', itemId: 'i1' }, { transcript: 'array-transcript' }],
        profile: { birth_date: '2015-01-01', birthDate: '2015-02-02', Display_Name: 'Sofía' },
        a: { b: { c: { d: { e: { message: 'very-deep-message' } } } } },
        auth: { accessToken: 'tok-1', client_secret: 'sec-1', pin: '1234' },
      },
      'x',
    );
    const out = lines.join('');
    for (const kept of ['"sessionId":"sess1"', '"turnId":"t1"', '"itemId":"i1"']) {
      expect(out).toContain(kept);
    }
    for (const leaked of [
      'deep-text',
      'deep-answer',
      'array-content',
      'array-transcript',
      '2015-01-01',
      '2015-02-02',
      'Sofía',
      'very-deep-message',
      'tok-1',
      'sec-1',
      '1234',
    ]) {
      expect(out).not.toContain(leaked);
    }
  });

  it('BE-X-06 redacts child logger bindings', () => {
    const { logger, lines } = capture();
    logger
      .child({ studentId: 's2', student: { name: 'Ana' } })
      .child({ turnId: 't2', email: 'grandchild@example.com' })
      .info('x');
    const out = lines.join('');
    expect(out).toContain('"studentId":"s2"');
    expect(out).toContain('"turnId":"t2"');
    expect(out).not.toContain('Ana');
    expect(out).not.toContain('grandchild@example.com');
  });

  it('BE-X-06 truncates over-deep values and survives cycles', () => {
    type Node = { child?: Node; email?: string };
    const root: Node = {};
    let node = root;
    for (let i = 0; i < 20; i++) node = node.child = {};
    node.email = 'bottom@example.com';
    const cyclic: Record<string, unknown> = { id: 'c1' };
    cyclic.self = cyclic;
    const { logger, lines } = capture();
    logger.info({ root, cyclic }, 'x');
    const out = lines.join('');
    expect(out).not.toContain('bottom@example.com');
    expect(out).toContain('[Truncated]');
    expect(out).toContain('[Circular]');
  });

  it('BE-X-06 safeErrorFields drops the error message', () => {
    const fields = safeErrorFields(new Error('contains ana@example.com'));
    expect(fields.errName).toBe('Error');
    expect(JSON.stringify(fields)).not.toContain('ana@example.com');
  });
});
