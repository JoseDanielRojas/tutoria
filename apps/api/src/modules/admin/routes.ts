import {
  AdminBudget,
  AdminBudgetList,
  AdminCurriculumQuery,
  AdminFamilyDetail,
  AdminFamilyList,
  AdminPageQuery,
  AdminSafetyAlert,
  AdminSafetyAlertDetail,
  AdminSafetyAlertList,
  AdminSafetyAlertQuery,
  AdminUsage,
  AdminUsageQuery,
  CreateTemplateTopicRequest,
  TemplateTopic,
  TemplateTopicList,
  UpdateBudgetRequest,
  UpdateSafetyAlertRequest,
  UpdateTemplateTopicRequest,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireAdmin } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseId, parseJson, parseQuery } from '../../lib/validate.ts';
import {
  createTemplateTopic,
  deleteTemplateTopic,
  getFamily,
  getSafetyAlert,
  getUsage,
  listBudgets,
  listFamilies,
  listSafetyAlerts,
  listTemplateTopics,
  reviewSafetyAlert,
  updateBudget,
  updateTemplateTopic,
} from './service.ts';

/** Admin panel API, M12 [BE-ADM-01..06]: `profiles.role = admin` only. */
export function adminRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  // BE-ADM-02 families
  r.get('/admin/families', ...guard, async (c) => {
    const admin = requireAdmin(c);
    return c.json(
      AdminFamilyList.parse(await listFamilies(api, admin, parseQuery(c, AdminPageQuery))),
    );
  });
  r.get('/admin/families/:id', ...guard, async (c) => {
    const admin = requireAdmin(c);
    return c.json(AdminFamilyDetail.parse(await getFamily(api, admin, parseId(c.req.param('id')))));
  });

  // BE-ADM-03 AI usage
  r.get('/admin/usage', ...guard, async (c) => {
    const admin = requireAdmin(c);
    return c.json(AdminUsage.parse(await getUsage(api, admin, parseQuery(c, AdminUsageQuery))));
  });

  // BE-ADM-04 safety alerts queue
  r.get('/admin/safety-alerts', ...guard, async (c) => {
    const admin = requireAdmin(c);
    const query = parseQuery(c, AdminSafetyAlertQuery);
    return c.json(AdminSafetyAlertList.parse(await listSafetyAlerts(api, admin, query)));
  });
  r.get('/admin/safety-alerts/:id', ...guard, async (c) => {
    const admin = requireAdmin(c);
    const alert = await getSafetyAlert(api, admin, parseId(c.req.param('id')));
    return c.json(AdminSafetyAlertDetail.parse(alert));
  });
  r.patch('/admin/safety-alerts/:id', ...guard, async (c) => {
    const admin = requireAdmin(c);
    const id = parseId(c.req.param('id'));
    await parseJson(c, UpdateSafetyAlertRequest);
    return c.json(AdminSafetyAlert.parse(await reviewSafetyAlert(api, admin, id)));
  });

  // BE-ADM-05 curriculum templates
  r.get('/admin/curriculum', ...guard, async (c) => {
    requireAdmin(c);
    const topics = await listTemplateTopics(api, parseQuery(c, AdminCurriculumQuery));
    return c.json(TemplateTopicList.parse({ topics }));
  });
  r.post('/admin/curriculum/topics', ...guard, async (c) => {
    const admin = requireAdmin(c);
    const body = await parseJson(c, CreateTemplateTopicRequest);
    return c.json(TemplateTopic.parse(await createTemplateTopic(api, admin, body)), 201);
  });
  r.patch('/admin/curriculum/topics/:id', ...guard, async (c) => {
    const admin = requireAdmin(c);
    const id = parseId(c.req.param('id'));
    const body = await parseJson(c, UpdateTemplateTopicRequest);
    return c.json(TemplateTopic.parse(await updateTemplateTopic(api, admin, id, body)));
  });
  r.delete('/admin/curriculum/topics/:id', ...guard, async (c) => {
    const admin = requireAdmin(c);
    await deleteTemplateTopic(api, admin, parseId(c.req.param('id')));
    return c.body(null, 204);
  });

  // BE-ADM-06 budgets
  r.get('/admin/budgets', ...guard, async (c) => {
    const admin = requireAdmin(c);
    return c.json(
      AdminBudgetList.parse(await listBudgets(api, admin, parseQuery(c, AdminPageQuery))),
    );
  });
  r.put('/admin/budgets/:familyId', ...guard, async (c) => {
    const admin = requireAdmin(c);
    const familyId = parseId(c.req.param('familyId'));
    const body = await parseJson(c, UpdateBudgetRequest);
    return c.json(AdminBudget.parse(await updateBudget(api, admin, familyId, body)));
  });

  return r;
}
