import {
  CalendarConnection,
  CalendarConnectionList,
  CalendarImportPreview,
  CalendarSyncQueued,
  ConfirmCalendarImportRequest,
  ConfirmCalendarImportResponse,
  CreateCalendarConnectionRequest,
  CreateCalendarImportRequest,
  CreateEventRequest,
  CreateSchoolTermRequest,
  EventRangeQuery,
  FamilyEventsQuery,
  SchoolEvent,
  SchoolEventList,
  SchoolTerm,
  SchoolTermList,
  UpdateEventRequest,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, getAuth, requireGuardian } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { idempotency } from '../../lib/idempotency.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseId, parseJson } from '../../lib/validate.ts';
import {
  createConnection,
  deleteConnection,
  listConnections,
  requestSync,
} from './connections.service.ts';
import {
  createEvent,
  deleteEvent,
  listFamilyEvents,
  listStudentEvents,
  updateEvent,
} from './events.service.ts';
import { confirmImport, createImport, getImport } from './imports.service.ts';
import { createTerm, listTerms } from './terms.service.ts';

/** School calendar (M2) [BE-CAL-01..04]: events, connections, imports and terms. */
export function calendarRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  // Events
  r.get('/students/:id/events', ...guard, async (c) => {
    const id = parseId(c.req.param('id'));
    const range = EventRangeQuery.parse(c.req.query());
    const events = await listStudentEvents(api, getAuth(c), id, range);
    return c.json(SchoolEventList.parse({ events }));
  });

  r.get('/events', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const events = await listFamilyEvents(api, auth, FamilyEventsQuery.parse(c.req.query()));
    return c.json(SchoolEventList.parse({ events }));
  });

  r.post('/events', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardian(c);
    const body = await parseJson(c, CreateEventRequest);
    return c.json(SchoolEvent.parse(await createEvent(api, auth, body)), 201);
  });

  r.patch('/events/:id', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    const body = await parseJson(c, UpdateEventRequest);
    return c.json(SchoolEvent.parse(await updateEvent(api, auth, id, body)));
  });

  r.delete('/events/:id', ...guard, async (c) => {
    await deleteEvent(api, requireGuardian(c), parseId(c.req.param('id')));
    return c.body(null, 204);
  });

  // Connections (iCal URL)
  r.get('/calendar-connections', ...guard, async (c) => {
    const connections = await listConnections(api, requireGuardian(c));
    return c.json(CalendarConnectionList.parse({ connections }));
  });

  r.post('/calendar-connections', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardian(c);
    const body = await parseJson(c, CreateCalendarConnectionRequest);
    return c.json(CalendarConnection.parse(await createConnection(api, auth, body)), 201);
  });

  r.post('/calendar-connections/:id/sync', ...guard, async (c) => {
    await requestSync(api, requireGuardian(c), parseId(c.req.param('id')));
    return c.json(CalendarSyncQueued.parse({ queued: true }), 202);
  });

  r.delete('/calendar-connections/:id', ...guard, async (c) => {
    await deleteConnection(api, requireGuardian(c), parseId(c.req.param('id')));
    return c.body(null, 204);
  });

  // File imports: preview → confirm
  r.post('/calendar-imports', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const body = await parseJson(c, CreateCalendarImportRequest);
    return c.json(CalendarImportPreview.parse(await createImport(api, auth, body)), 201);
  });

  r.get('/calendar-imports/:id', ...guard, async (c) => {
    const preview = await getImport(api, requireGuardian(c), parseId(c.req.param('id')));
    return c.json(CalendarImportPreview.parse(preview));
  });

  r.post('/calendar-imports/:id/confirm', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    const body = await parseJson(c, ConfirmCalendarImportRequest);
    return c.json(ConfirmCalendarImportResponse.parse(await confirmImport(api, auth, id, body)));
  });

  // School terms
  r.get('/school-terms', ...guard, async (c) => {
    const terms = await listTerms(api, requireGuardian(c));
    return c.json(SchoolTermList.parse({ terms }));
  });

  r.post('/school-terms', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardian(c);
    const body = await parseJson(c, CreateSchoolTermRequest);
    return c.json(SchoolTerm.parse(await createTerm(api, auth, body)), 201);
  });

  return r;
}
