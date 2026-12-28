import { describe, expect, it } from 'vitest';
import { DEFAULT_ENABLED, isEnabled, isLocked } from './preferences.ts';
import { bypassesQuietHours, quietHoursEnd, startOfLocalDay } from './timing.ts';

const TZ = 'America/Costa_Rica'; // UTC-6
const QUIET = { start: '20:00:00', end: '06:30:00' };
const at = (localIso: string) => new Date(`${localIso}-06:00`);

describe('quiet hours [BE-NOT-03] [BE-X-09]', () => {
  it('BE-NOT-03 evening inside wrapped quiet hours ends next morning', () => {
    expect(quietHoursEnd(at('2027-03-01T21:15:00'), TZ, QUIET)?.toISOString()).toBe(
      at('2027-03-02T06:30:00').toISOString(),
    );
  });

  it('BE-NOT-03 early morning inside quiet hours ends the same morning', () => {
    expect(quietHoursEnd(at('2027-03-02T05:00:00'), TZ, QUIET)?.toISOString()).toBe(
      at('2027-03-02T06:30:00').toISOString(),
    );
  });

  it('BE-NOT-03 daytime is outside quiet hours; equal start and end disables them', () => {
    expect(quietHoursEnd(at('2027-03-02T16:00:00'), TZ, QUIET)).toBeNull();
    expect(quietHoursEnd(at('2027-03-02T06:30:00'), TZ, QUIET)).toBeNull();
    expect(
      quietHoursEnd(at('2027-03-02T23:00:00'), TZ, { start: '00:00', end: '00:00' }),
    ).toBeNull();
  });

  it('BE-NOT-03 non-wrapping quiet hours (13:00-14:00)', () => {
    const q = { start: '13:00', end: '14:00' };
    expect(quietHoursEnd(at('2027-03-02T13:30:00'), TZ, q)?.toISOString()).toBe(
      at('2027-03-02T14:00:00').toISOString(),
    );
    expect(quietHoursEnd(at('2027-03-02T14:00:00'), TZ, q)).toBeNull();
  });

  it('BE-X-09 local day starts at local midnight', () => {
    expect(startOfLocalDay(at('2027-03-02T01:00:00'), TZ).toISOString()).toBe(
      '2027-03-02T06:00:00.000Z',
    );
  });

  it('BE-NOT-03 only high-severity safety bypasses quiet hours', () => {
    expect(bypassesQuietHours('safety', { severity: 'high' })).toBe(true);
    expect(bypassesQuietHours('safety', { severity: 'medium' })).toBe(false);
    expect(bypassesQuietHours('exam_upcoming', { severity: 'high' })).toBe(false);
  });
});

describe('notification preferences [BE-NOT-02]', () => {
  const guardian = { kind: 'guardian', profileId: 'p1' } as const;
  const student = { kind: 'student', studentId: 's1' } as const;

  it('BE-NOT-02 defaults: student daily_session; guardian exams, achievements, pillars, safety, notices', () => {
    expect(DEFAULT_ENABLED.student).toEqual(['daily_session']);
    expect(isEnabled([], student, 'daily_session')).toBe(true);
    expect(isEnabled([], student, 'exam_upcoming')).toBe(false);
    expect(isEnabled([], guardian, 'exam_upcoming')).toBe(true);
    expect(isEnabled([], guardian, 'daily_session')).toBe(false);
    expect(isEnabled([], guardian, 'plan_updated')).toBe(false);
  });

  it('BE-NOT-02 a stored row overrides the default for that recipient only', () => {
    const rows = [
      {
        recipient_profile_id: null,
        recipient_student_id: 's1',
        type: 'daily_session',
        channel: 'push' as const,
        enabled: false,
      },
    ];
    expect(isEnabled(rows, student, 'daily_session')).toBe(false);
    expect(isEnabled(rows, { kind: 'student', studentId: 's2' }, 'daily_session')).toBe(true);
  });

  it('BE-SAF-02 guardian safety alerts stay on', () => {
    const rows = [
      {
        recipient_profile_id: 'p1',
        recipient_student_id: null,
        type: 'safety',
        channel: 'push' as const,
        enabled: false,
      },
    ];
    expect(isLocked(guardian, 'safety')).toBe(true);
    expect(isEnabled(rows, guardian, 'safety')).toBe(true);
  });
});
