import { createLogger, type LogSink } from './logger';
import { scrubBreadcrumb } from './scrub';

const PII = [
  'Sofía',
  'Ramírez',
  'ana@example.com',
  '2016-03-01',
  '1234',
  'Acepto que mi hijo',
  'mi respuesta',
];

function capture() {
  const events: Parameters<LogSink>[0][] = [];
  return { logger: createLogger((event) => events.push(event)), events };
}

describe('M01-R18 app logger', () => {
  it('M01-AC12 sends no name, email, birth date, PIN or consent text', () => {
    const { logger, events } = capture();
    logger.event('student.created', {
      studentId: 'stu_1',
      displayName: 'Sofía',
      lastName: 'Ramírez',
      email: 'ana@example.com',
      birthDate: '2016-03-01',
      pin: '1234',
      consentText: 'Acepto que mi hijo use la app',
      answer: 'mi respuesta',
      message: 'Sofía ana@example.com',
    });
    logger.event('api.error', { route: '/v1/schools?q=Sofía', status: 400, code: 'validation' });
    const sent = JSON.stringify(events);
    for (const value of PII) expect(sent).not.toContain(value);
    expect(events).toEqual([
      { name: 'student.created', data: { studentId: 'stu_1' } },
      { name: 'api.error', data: { route: '/v1/schools', status: 400, code: 'validation' } },
    ]);
  });

  it('M01-AC12 replaces an event name that is not a dotted identifier', () => {
    const { logger, events } = capture();
    logger.event('Sofía entró');
    logger.event('ana@example.com');
    logger.event('sofia');
    expect(events.map((e) => e.name)).toEqual([
      'log.invalid_name',
      'log.invalid_name',
      'log.invalid_name',
    ]);
  });

  it('M01-AC12 the breadcrumb scrubber keeps logger event names and drops other app messages', () => {
    expect(scrubBreadcrumb({ category: 'app', message: 'api.error' }).message).toBe('api.error');
    expect(scrubBreadcrumb({ category: 'app', message: 'Sofía' }).message).toBeUndefined();
    expect(scrubBreadcrumb({ category: 'console', message: 'api.error' }).message).toBeUndefined();
  });
});
