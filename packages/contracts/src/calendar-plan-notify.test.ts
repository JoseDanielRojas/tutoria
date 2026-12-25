import { describe, expect, it } from 'vitest';
import {
  AvailabilitySlot,
  CreateCalendarConnectionRequest,
  CreateCalendarImportRequest,
  CreateEventRequest,
  EventRangeQuery,
  PutNotificationPreferencesRequest,
  RegisterPushTokenRequest,
  UpdateFamilyRequest,
  UpdateStudyTaskRequest,
} from './index.ts';

const ID = '11111111-1111-4111-8111-111111111111';

describe('calendar contracts [BE-CAL-02] [BE-CAL-04]', () => {
  it('BE-CAL-02 manual event: endsAt must not be before startsAt', () => {
    const base = { type: 'exam', title: 'Examen', startsAt: '2027-03-10T14:00:00Z' };
    expect(CreateEventRequest.safeParse(base).success).toBe(true);
    expect(CreateEventRequest.safeParse({ ...base, endsAt: '2027-03-10T13:00:00Z' }).success).toBe(
      false,
    );
  });

  it('BE-CAL-02 events range is limited to 400 days and ordered', () => {
    const ok = { from: '2027-01-01T00:00:00Z', to: '2027-02-01T00:00:00Z' };
    expect(EventRangeQuery.safeParse(ok).success).toBe(true);
    expect(EventRangeQuery.safeParse({ from: ok.to, to: ok.from }).success).toBe(false);
    expect(EventRangeQuery.safeParse({ ...ok, to: '2029-01-01T00:00:00Z' }).success).toBe(false);
  });

  it('BE-CAL-04 import needs exactly one of uploadId or content', () => {
    const parse = (v: unknown) => CreateCalendarImportRequest.safeParse(v).success;
    expect(parse({ format: 'csv', content: 'x' })).toBe(true);
    expect(parse({ format: 'csv', uploadId: ID })).toBe(true);
    expect(parse({ format: 'csv' })).toBe(false);
    expect(parse({ format: 'ics', uploadId: ID, content: 'x' })).toBe(false);
  });

  it('BE-CAL-03 connections accept only ical_url', () => {
    const body = { provider: 'ical_url', label: 'Escuela', url: 'https://example.com/cal.ics' };
    expect(CreateCalendarConnectionRequest.safeParse(body).success).toBe(true);
    expect(
      CreateCalendarConnectionRequest.safeParse({ ...body, provider: 'cloudcampus' }).success,
    ).toBe(false);
  });
});

describe('planner contracts [BE-PLN-04] [BE-PLN-06]', () => {
  it('BE-PLN-04 availability slot end after start, HH:mm', () => {
    const parse = (v: unknown) => AvailabilitySlot.safeParse(v).success;
    expect(parse({ weekday: 1, startTime: '16:00', endTime: '17:30' })).toBe(true);
    expect(parse({ weekday: 1, startTime: '17:00', endTime: '16:00' })).toBe(false);
    expect(parse({ weekday: 7, startTime: '16:00', endTime: '17:00' })).toBe(false);
    expect(parse({ weekday: 1, startTime: '16:00:00', endTime: '17:00' })).toBe(false);
  });

  it('BE-PLN-06 task update actions', () => {
    const parse = (v: unknown) => UpdateStudyTaskRequest.safeParse(v).success;
    expect(parse({ action: 'done' })).toBe(true);
    expect(parse({ action: 'move' })).toBe(false);
    expect(parse({ action: 'move', scheduledFor: '2027-03-01T22:00:00Z' })).toBe(true);
  });
});

describe('notification contracts [BE-NOT-02]', () => {
  it('BE-NOT-02 push tokens must look like Expo tokens', () => {
    const parse = (v: unknown) => RegisterPushTokenRequest.safeParse(v).success;
    expect(parse({ token: 'ExponentPushToken[abc123]', platform: 'ios' })).toBe(true);
    expect(parse({ token: 'abc', platform: 'ios' })).toBe(false);
  });

  it('BE-NOT-02 preferences name a recipient', () => {
    const pref = {
      recipient: { kind: 'student', studentId: ID },
      type: 'daily_session',
      channel: 'push',
      enabled: false,
    };
    expect(PutNotificationPreferencesRequest.safeParse({ preferences: [pref] }).success).toBe(true);
    expect(
      PutNotificationPreferencesRequest.safeParse({
        preferences: [{ ...pref, recipient: { kind: 'student' } }],
      }).success,
    ).toBe(false);
  });

  it('BE-X-09 family update validates timezone and quiet hours', () => {
    const parse = (v: unknown) => UpdateFamilyRequest.safeParse(v).success;
    expect(parse({ timezone: 'America/Costa_Rica' })).toBe(true);
    expect(parse({ timezone: 'Mars/Base' })).toBe(false);
    expect(parse({ quietHoursStart: '25:00' })).toBe(false);
    expect(parse({})).toBe(false);
  });
});
