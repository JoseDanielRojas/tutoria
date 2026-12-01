import {
  CreateStudentRequest,
  Student,
  StudentList,
  StudentPinRequest,
  UpdateStudentRequest,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireGuardian } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { idempotency } from '../../lib/idempotency.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { consentEvidence } from '../../lib/request-meta.ts';
import { parseId, parseJson } from '../../lib/validate.ts';
import {
  createStudent,
  getStudent,
  listFamilyStudents,
  setStudentPin,
  updateStudent,
} from './service.ts';

/** Students [BE-AUTH-02, BE-AUTH-03]. Guardian only. */
export function studentRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.get('/students', ...guard, async (c) => {
    const students = await listFamilyStudents(api, requireGuardian(c));
    return c.json(StudentList.parse({ students }));
  });

  r.post('/students', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardian(c);
    const body = await parseJson(c, CreateStudentRequest);
    const student = await createStudent(api, auth, body, consentEvidence(c));
    return c.json(Student.parse(student), 201);
  });

  r.get('/students/:id', ...guard, async (c) => {
    const student = await getStudent(api, requireGuardian(c), parseId(c.req.param('id')));
    return c.json(Student.parse(student));
  });

  r.patch('/students/:id', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    const body = await parseJson(c, UpdateStudentRequest);
    return c.json(Student.parse(await updateStudent(api, auth, id, body)));
  });

  r.put('/students/:id/pin', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    const { pin } = await parseJson(c, StudentPinRequest);
    await setStudentPin(api, auth, id, pin);
    return c.body(null, 204);
  });

  return r;
}
