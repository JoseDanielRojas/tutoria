// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import {
  NotificationList,
  NotificationPreferenceList,
  PushTokenResponse,
  type Student,
} from '@tutoria/contracts';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runNotifyDispatch } from '../../jobs/notify-dispatch.ts';
import { runNotifySchedule } from '../../jobs/notify-schedule.ts';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';
import { createTestWorker, type TestWorker } from '../../testing/worker.ts';
import { notifyAchievement, notifySafetyAlert } from './privileged/notify.ts';

const local = (iso: string) => Date.parse(`${iso}-06:00`); // America/Costa_Rica
const TOKEN_G = 'ExponentPushToken[guardianA]';
const TOKEN_S = 'ExponentPushToken[studentA]';

describe.skipIf(!TEST_DATABASE_URL)('M10 notifications [BE-NOT-01..04]', () => {
  let h: Harness;
  let w: TestWorker;
  let famA: OnboardedFamily;
  let famB: OnboardedFamily;
  let sofia: Student;
  let sofiaToken: string;

  const statusOf = async (id: string) =>
    await h.db
      .selectFrom('notifications')
      .select(['status', 'error', 'scheduled_for'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
  const latest = async (type: string) =>
    (
      await h.db
        .selectFrom('notifications')
        .select('id')
        .where('family_id', '=', famA.familyId)
        .where('type', '=', type)
        .orderBy('created_at', 'desc')
        .executeTakeFirstOrThrow()
    ).id;

  beforeAll(async () => {
    h = await createHarness();
    h.clock.now = local('2027-03-01T12:00:00');
    famA = await onboardFamily(h, 'A');
    famB = await onboardFamily(h, 'B');
    sofia = await createStudent(h, famA.token);
    sofiaToken = (await studentTokenFor(h, famA, sofia.id)).token;
  });
  beforeEach(() => {
    w = createTestWorker(h);
  });
  /** Tokens expire after 1 h; re-sign them after moving the clock. */
  const refreshTokens = async () => {
    famA = { ...famA, token: await h.tokenFor(famA.userId) };
    famB = { ...famB, token: await h.tokenFor(famB.userId) };
    sofiaToken = (await studentTokenFor(h, famA, sofia.id)).token;
  };
  afterAll(async () => {
    await h.close();
  });

  describe('push tokens', () => {
    it('BE-NOT-03 a guardian registers a token; it moves to the student on the same device', async () => {
      const g = await h.request('POST', '/v1/push-tokens', {
        token: famA.token,
        body: { token: TOKEN_S, platform: 'ios' },
      });
      expect(g.status).toBe(201);
      expect(PushTokenResponse.parse(g.body).recipient).toEqual({
        kind: 'guardian',
        profileId: famA.profileId,
      });
      const s = await h.request('POST', '/v1/push-tokens', {
        token: sofiaToken,
        body: { token: TOKEN_S, platform: 'ios' },
      });
      expect(s.status).toBe(201);
      expect(PushTokenResponse.parse(s.body).recipient).toEqual({
        kind: 'student',
        studentId: sofia.id,
      });
      const rows = await h.db
        .selectFrom('push_tokens')
        .select(['profile_id', 'student_id'])
        .where('expo_token', '=', TOKEN_S)
        .execute();
      expect(rows).toEqual([{ profile_id: null, student_id: sofia.id }]);
    });

    it('BE-NOT-03 another family cannot take over a token; malformed tokens are rejected', async () => {
      const b = await h.request('POST', '/v1/push-tokens', {
        token: famB.token,
        body: { token: TOKEN_S, platform: 'ios' },
      });
      expect(b.status).toBe(409);
      const bad = await h.request('POST', '/v1/push-tokens', {
        token: famA.token,
        body: { token: 'not-a-token', platform: 'ios' },
      });
      expect(bad.status).toBe(400);
    });

    it('BE-NOT-03 DELETE removes only tokens the caller may see', async () => {
      await h.request('POST', '/v1/push-tokens', {
        token: famA.token,
        body: { token: TOKEN_G, platform: 'android' },
      });
      const path = `/v1/push-tokens/${encodeURIComponent(TOKEN_G)}`;
      expect((await h.request('DELETE', path, { token: sofiaToken })).status).toBe(204);
      expect((await h.request('DELETE', path, { token: famB.token })).status).toBe(204);
      const still = await h.db
        .selectFrom('push_tokens')
        .select('id')
        .where('expo_token', '=', TOKEN_G)
        .execute();
      expect(still).toHaveLength(1);
      expect((await h.request('DELETE', path, { token: famA.token })).status).toBe(204);
      await h.request('POST', '/v1/push-tokens', {
        token: famA.token,
        body: { token: TOKEN_G, platform: 'android' },
      });
    });
  });

  describe('preferences', () => {
    it('BE-NOT-02 a guardian sees defaults for itself and each student', async () => {
      const res = await h.request('GET', '/v1/notification-preferences', { token: famA.token });
      const { preferences } = NotificationPreferenceList.parse(res.body);
      const find = (kind: string, type: string) =>
        preferences.find((p) => p.recipient.kind === kind && p.type === type)?.enabled;
      expect(find('student', 'daily_session')).toBe(true);
      expect(find('student', 'exam_upcoming')).toBe(false);
      expect(find('guardian', 'exam_upcoming')).toBe(true);
      expect(find('guardian', 'plan_updated')).toBe(false);
    });

    it('BE-NOT-02 editable per recipient; a student edits only itself; safety stays on', async () => {
      const put = await h.request('PUT', '/v1/notification-preferences', {
        token: sofiaToken,
        body: {
          preferences: [
            {
              recipient: { kind: 'student', studentId: sofia.id },
              type: 'exam_upcoming',
              channel: 'push',
              enabled: true,
            },
          ],
        },
      });
      expect(put.status).toBe(200);
      const mine = NotificationPreferenceList.parse(put.body).preferences;
      expect(mine.every((p) => p.recipient.kind === 'student')).toBe(true);
      expect(mine.find((p) => p.type === 'exam_upcoming')?.enabled).toBe(true);
      const forGuardian = await h.request('PUT', '/v1/notification-preferences', {
        token: sofiaToken,
        body: {
          preferences: [
            {
              recipient: { kind: 'guardian', profileId: famA.profileId },
              type: 'achievement',
              channel: 'push',
              enabled: false,
            },
          ],
        },
      });
      expect(forGuardian.status).toBe(400);
      const otherFamily = await h.request('PUT', '/v1/notification-preferences', {
        token: famB.token,
        body: {
          preferences: [
            {
              recipient: { kind: 'student', studentId: sofia.id },
              type: 'daily_session',
              channel: 'push',
              enabled: false,
            },
          ],
        },
      });
      expect(otherFamily.status).toBe(400);
      const safety = await h.request('PUT', '/v1/notification-preferences', {
        token: famA.token,
        body: {
          preferences: [
            {
              recipient: { kind: 'guardian', profileId: famA.profileId },
              type: 'safety',
              channel: 'push',
              enabled: false,
            },
          ],
        },
      });
      expect(safety.status).toBe(400);
    });
  });

  describe('dispatcher', () => {
    it('BE-NOT-03 sends a due notification via Expo with ids-only data and no names', async () => {
      expect(
        await notifyAchievement(h.db, {
          familyId: famA.familyId,
          studentId: sofia.id,
          achievementId: '9b0c0a4e-1d1f-4a4b-9a77-6c3f9f0e0001',
          now: new Date(h.clock.now),
        }),
      ).toBe(1);
      const id = await latest('achievement');
      const stats = await runNotifyDispatch(w.deps);
      expect(stats.sent).toBeGreaterThanOrEqual(1);
      expect((await statusOf(id)).status).toBe('sent');
      const m = w.push.sent.find((x) => x.data['notificationId'] === id);
      expect(m?.to).toBe(TOKEN_G);
      expect(JSON.stringify(m)).not.toContain('Sofía');
      // Idempotent: nothing left to send.
      expect((await runNotifyDispatch(w.deps)).sent).toBe(0);
    });

    it('BE-NOT-03 BE-SAF-02 quiet hours reschedule to their end; high-severity safety bypasses them; abuse never notifies', async () => {
      h.clock.now = local('2027-03-01T21:00:00');
      await notifyAchievement(h.db, {
        familyId: famA.familyId,
        studentId: sofia.id,
        achievementId: '9b0c0a4e-1d1f-4a4b-9a77-6c3f9f0e0002',
        now: new Date(h.clock.now),
      });
      const achievement = await latest('achievement');
      await notifySafetyAlert(h.db, {
        familyId: famA.familyId,
        studentId: sofia.id,
        alertId: '9b0c0a4e-1d1f-4a4b-9a77-6c3f9f0e0003',
        category: 'distress',
        severity: 'high',
        now: new Date(h.clock.now),
      });
      const safety = await latest('safety');
      // BE-SAF-02 interim: an abuse alert never reaches a guardian, even at high severity.
      expect(
        await notifySafetyAlert(h.db, {
          familyId: famA.familyId,
          studentId: sofia.id,
          alertId: '9b0c0a4e-1d1f-4a4b-9a77-6c3f9f0e0004',
          category: 'abuse',
          severity: 'high',
          now: new Date(h.clock.now),
        }),
      ).toBe(0);
      expect(
        await h.db
          .selectFrom('notifications')
          .select('id')
          .where(sql<boolean>`data->>'alertId' = '9b0c0a4e-1d1f-4a4b-9a77-6c3f9f0e0004'`)
          .execute(),
      ).toEqual([]);
      await runNotifyDispatch(w.deps);
      const a = await statusOf(achievement);
      expect(a.status).toBe('scheduled');
      expect(a.scheduled_for.toISOString()).toBe(
        new Date(local('2027-03-02T06:30:00')).toISOString(),
      );
      expect((await statusOf(safety)).status).toBe('sent');
      h.clock.now = local('2027-03-02T06:31:00');
      await runNotifyDispatch(w.deps);
      expect((await statusOf(achievement)).status).toBe('sent');
    });

    it('BE-NOT-03 a student over max_notifications_per_day gets the extra one suppressed', async () => {
      h.clock.now = local('2027-03-02T12:00:00');
      await h.db
        .updateTable('students')
        .set({ max_notifications_per_day: 1 })
        .where('id', '=', sofia.id)
        .execute();
      const ids = [];
      for (const n of [1, 2]) {
        const row = await h.db
          .insertInto('notifications')
          .values({
            family_id: famA.familyId,
            recipient_student_id: sofia.id,
            channel: 'push',
            type: 'daily_session',
            title: 't',
            body: 'b',
            dedupe_key: `test-cap-${sofia.id}-${n}`,
            scheduled_for: new Date(h.clock.now - 1000 * n),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        ids.push(row.id);
      }
      await runNotifyDispatch(w.deps);
      const statuses = await Promise.all(ids.map(async (id) => (await statusOf(id)).status));
      expect(statuses.sort()).toEqual(['sent', 'suppressed']);
    });

    it('BE-NOT-04 DeviceNotRegistered disables the token; no token → failed', async () => {
      h.clock.now = local('2027-03-03T12:00:00');
      w.push.unregistered.add(TOKEN_S);
      const row = await h.db
        .insertInto('notifications')
        .values({
          family_id: famA.familyId,
          recipient_student_id: sofia.id,
          channel: 'push',
          type: 'daily_session',
          title: 't',
          body: 'b',
          dedupe_key: `test-dead-${sofia.id}`,
          scheduled_for: new Date(h.clock.now),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await runNotifyDispatch(w.deps);
      expect(await statusOf(row.id)).toMatchObject({
        status: 'failed',
        error: 'DeviceNotRegistered',
      });
      const token = await h.db
        .selectFrom('push_tokens')
        .select('disabled_at')
        .where('expo_token', '=', TOKEN_S)
        .executeTakeFirstOrThrow();
      expect(token.disabled_at).not.toBeNull();
      const second = await h.db
        .insertInto('notifications')
        .values({
          family_id: famA.familyId,
          recipient_student_id: sofia.id,
          channel: 'push',
          type: 'daily_session',
          title: 't',
          body: 'b',
          dedupe_key: `test-none-${sofia.id}`,
          scheduled_for: new Date(h.clock.now),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await runNotifyDispatch(w.deps);
      expect(await statusOf(second.id)).toMatchObject({
        status: 'failed',
        error: 'no_push_tokens',
      });
    });

    it('BE-NOT-02 a preference disabled after scheduling cancels the notification', async () => {
      const row = await h.db
        .insertInto('notifications')
        .values({
          family_id: famA.familyId,
          recipient_profile_id: famA.profileId,
          channel: 'push',
          type: 'plan_updated',
          title: 't',
          body: 'b',
          dedupe_key: `test-pref-${famA.profileId}`,
          scheduled_for: new Date(h.clock.now),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await runNotifyDispatch(w.deps);
      expect(await statusOf(row.id)).toMatchObject({
        status: 'cancelled',
        error: 'preference_disabled',
      });
    });
  });

  describe('nightly reminders', () => {
    it('BE-NOT-01 daily_session for students with study time today and exam_upcoming 3 days before', async () => {
      h.clock.now = local('2027-03-04T03:00:00');
      await refreshTokens();
      await h.request('PUT', `/v1/students/${sofia.id}/availability`, {
        token: famA.token,
        body: { slots: [{ weekday: 4, startTime: '16:00', endTime: '17:00' }] }, // Thursday
      });
      await h.request('POST', '/v1/events', {
        token: famA.token,
        body: {
          type: 'exam',
          title: 'Examen',
          startsAt: new Date(local('2027-03-07T08:00:00')).toISOString(), // Sunday
          studentIds: [sofia.id],
        },
      });
      h.clock.now = local('2027-03-04T03:05:00'); // Thursday 03:05 local
      await runNotifySchedule(w.deps);
      const rows = await h.db
        .selectFrom('notifications')
        .select([
          'type',
          'recipient_profile_id',
          'recipient_student_id',
          'scheduled_for',
          'dedupe_key',
        ])
        .where('family_id', '=', famA.familyId)
        .where('type', 'in', ['daily_session', 'exam_upcoming'])
        .where('dedupe_key', 'not like', 'test-%')
        .orderBy('type')
        .orderBy('dedupe_key')
        .execute();
      const daily = rows.filter((r) => r.type === 'daily_session');
      expect(daily).toHaveLength(1);
      expect(daily[0]?.scheduled_for.toISOString()).toBe(
        new Date(local('2027-03-04T15:50:00')).toISOString(),
      );
      const exam = rows.filter((r) => r.type === 'exam_upcoming');
      // Guardian by default; Sofía opted in earlier.
      expect(exam.map((r) => r.recipient_profile_id ?? r.recipient_student_id).sort()).toEqual(
        [famA.profileId, sofia.id].sort(),
      );
      expect(await runNotifySchedule(w.deps)).toBe(0);
    });
  });

  describe('in-app list', () => {
    it('BE-NOT-01 each caller lists only its own due notifications, newest first, paginated', async () => {
      h.clock.now = local('2027-03-05T12:00:00');
      await refreshTokens();
      const g = NotificationList.parse(
        (await h.request('GET', '/v1/notifications?limit=2', { token: famA.token })).body,
      );
      expect(g.notifications).toHaveLength(2);
      expect(g.nextBefore).not.toBeNull();
      const next = NotificationList.parse(
        (
          await h.request(
            'GET',
            `/v1/notifications?limit=50&before=${encodeURIComponent(g.nextBefore ?? '')}`,
            { token: famA.token },
          )
        ).body,
      );
      expect(next.notifications.every((n) => !g.notifications.some((x) => x.id === n.id))).toBe(
        true,
      );
      const s = NotificationList.parse(
        (await h.request('GET', '/v1/notifications', { token: sofiaToken })).body,
      );
      expect(s.notifications.length).toBeGreaterThan(0);
      expect(s.notifications.every((n) => n.type !== 'achievement')).toBe(true);
      const b = NotificationList.parse(
        (await h.request('GET', '/v1/notifications', { token: famB.token })).body,
      );
      expect(b.notifications).toHaveLength(0);
    });
  });
});
