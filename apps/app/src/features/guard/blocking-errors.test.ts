import { onBlockingError, reportBlockingError } from './blocking-errors';

describe('M01-R14 M01-R16 blocking API errors', () => {
  it('M01-R16 delivers a reported error to every subscriber until it unsubscribes', () => {
    const first = jest.fn();
    const second = jest.fn();
    const stopFirst = onBlockingError(first);
    const stopSecond = onBlockingError(second);
    const error = { code: 'CONSENT_REQUIRED', consent: 'ai_processing', studentId: 's1' } as const;

    reportBlockingError(error);
    stopFirst();
    reportBlockingError({ code: 'DEVICE_REVOKED' });
    stopSecond();

    expect(first.mock.calls).toEqual([[error]]);
    expect(second.mock.calls).toEqual([[error], [{ code: 'DEVICE_REVOKED' }]]);
  });

  it('M01-R14 does nothing when nobody listens', () => {
    expect(() => reportBlockingError({ code: 'DEVICE_REVOKED' })).not.toThrow();
  });
});
