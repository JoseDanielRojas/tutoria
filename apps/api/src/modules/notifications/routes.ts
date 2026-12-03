import {
  ExpoPushToken,
  NotificationList,
  NotificationListQuery,
  NotificationPreferenceList,
  PushTokenResponse,
  PutNotificationPreferencesRequest,
  RegisterPushTokenRequest,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, getAuth } from '../../lib/auth/middleware.ts';
import { AppError } from '../../lib/errors.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseJson } from '../../lib/validate.ts';
import {
  addPushToken,
  listNotifications,
  listPreferences,
  putPreferences,
  removePushToken,
} from './service.ts';

/** Notifications (M10) [BE-NOT-01..04]: push tokens, preferences and the in-app list. */
export function notificationRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.post('/push-tokens', ...guard, async (c) => {
    const body = await parseJson(c, RegisterPushTokenRequest);
    return c.json(PushTokenResponse.parse(await addPushToken(api, getAuth(c), body)), 201);
  });

  r.delete('/push-tokens/:token', ...guard, async (c) => {
    const token = ExpoPushToken.safeParse(c.req.param('token'));
    if (!token.success) throw new AppError('NOT_FOUND');
    await removePushToken(api, getAuth(c), token.data);
    return c.body(null, 204);
  });

  r.get('/notification-preferences', ...guard, async (c) => {
    const preferences = await listPreferences(api, getAuth(c));
    return c.json(NotificationPreferenceList.parse({ preferences }));
  });

  r.put('/notification-preferences', ...guard, async (c) => {
    const { preferences } = await parseJson(c, PutNotificationPreferencesRequest);
    const updated = await putPreferences(api, getAuth(c), preferences);
    return c.json(NotificationPreferenceList.parse({ preferences: updated }));
  });

  r.get('/notifications', ...guard, async (c) => {
    const query = NotificationListQuery.parse(c.req.query());
    return c.json(NotificationList.parse(await listNotifications(api, getAuth(c), query)));
  });

  return r;
}
