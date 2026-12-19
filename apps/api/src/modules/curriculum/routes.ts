import {
  LearningObjective,
  StudentSubjectList,
  SubjectCatalogResponse,
  TopicDetail,
  TopicList,
  TopicListQuery,
  UpdateObjectiveRequest,
  UpdateTopicRequest,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import {
  authenticate,
  requireGuardian,
  requireGuardianOrStudent,
} from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseId, parseJson } from '../../lib/validate.ts';
import {
  getTopic,
  listSubjectCatalog,
  listStudentSubjects,
  listStudentTopics,
  updateObjective,
  updateTopic,
} from './service.ts';

/** Curriculum (§4): subjects, topics and objectives. Reads G,S (self); edits guardian only. */
export function curriculumRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  // BE-AUTH-14: global subject catalog (add-student form, material review).
  r.get('/subjects', ...guard, async (c) => {
    const auth = requireGuardianOrStudent(c);
    return c.json(SubjectCatalogResponse.parse({ subjects: await listSubjectCatalog(api, auth) }));
  });

  r.get('/students/:id/subjects', ...guard, async (c) => {
    const auth = requireGuardianOrStudent(c);
    const subjects = await listStudentSubjects(api, auth, parseId(c.req.param('id')));
    return c.json(StudentSubjectList.parse({ subjects }));
  });

  r.get('/students/:id/topics', ...guard, async (c) => {
    const auth = requireGuardianOrStudent(c);
    const query = TopicListQuery.parse(c.req.query());
    const topics = await listStudentTopics(api, auth, parseId(c.req.param('id')), query);
    return c.json(TopicList.parse({ topics }));
  });

  r.get('/topics/:id', ...guard, async (c) => {
    const auth = requireGuardianOrStudent(c);
    return c.json(TopicDetail.parse(await getTopic(api, auth, parseId(c.req.param('id')))));
  });

  r.patch('/topics/:id', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    const body = await parseJson(c, UpdateTopicRequest);
    return c.json(TopicDetail.parse(await updateTopic(api, auth, id, body)));
  });

  r.patch('/objectives/:id', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    const body = await parseJson(c, UpdateObjectiveRequest);
    return c.json(LearningObjective.parse(await updateObjective(api, auth, id, body)));
  });

  return r;
}
