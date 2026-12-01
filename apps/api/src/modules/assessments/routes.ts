import {
  AnswerRequest,
  AnswerResponse,
  Assessment,
  CreateAssessmentRequest,
} from '@tutoria/contracts';
import { Hono, type Context } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import type { AuthContext } from '../../lib/auth/context.ts';
import { authenticate, getAuth, requireStudent } from '../../lib/auth/middleware.ts';
import { AppError } from '../../lib/errors.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { idempotency } from '../../lib/idempotency.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseId, parseJson } from '../../lib/validate.ts';
import { answerQuestion, createAssessment, getAssessment, submitAssessment } from './service.ts';

/** Guardian or student with a family (G,S endpoints). */
export function requireFamilyMember(
  c: Context<AppEnv>,
): Extract<AuthContext, { kind: 'guardian' | 'student' }> {
  const auth = getAuth(c);
  if (auth.kind !== 'guardian' && auth.kind !== 'student') throw new AppError('FORBIDDEN');
  return auth;
}

/** Assessments [BE-GRD-01..07] (specs/backend.md §4). */
export function assessmentRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.post('/assessments', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireStudent(c);
    const body = await parseJson(c, CreateAssessmentRequest);
    return c.json(Assessment.parse(await createAssessment(api, auth, body)), 201);
  });

  r.get('/assessments/:id', ...guard, async (c) => {
    const auth = requireFamilyMember(c);
    const view = await getAssessment(api, auth, parseId(c.req.param('id')));
    return c.json(Assessment.parse(view));
  });

  r.put('/assessments/:id/answers/:questionId', ...guard, async (c) => {
    const auth = requireStudent(c);
    const id = parseId(c.req.param('id'));
    const questionId = parseId(c.req.param('questionId'));
    const { input } = await parseJson(c, AnswerRequest);
    return c.json(AnswerResponse.parse(await answerQuestion(api, auth, id, questionId, input)));
  });

  r.post('/assessments/:id/submit', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireStudent(c);
    const view = await submitAssessment(api, auth, parseId(c.req.param('id')));
    return c.json(Assessment.parse(view));
  });

  return r;
}
