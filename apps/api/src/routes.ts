import { Hono } from 'hono';
import type { ApiDeps } from './deps.ts';
import type { AppEnv } from './lib/hono-env.ts';
import { assessmentRoutes } from './modules/assessments/routes.ts';
import { adminRoutes } from './modules/admin/routes.ts';
import { calendarRoutes } from './modules/calendar/routes.ts';
import { consentRoutes } from './modules/consents/routes.ts';
import { curriculumRoutes } from './modules/curriculum/routes.ts';
import { conversationRoutes } from './modules/conversations/routes.ts';
import { deviceRoutes } from './modules/devices/routes.ts';
import { familyRoutes } from './modules/families/routes.ts';
import { guardianPinRoutes } from './modules/guardian-pin/routes.ts';
import { materialRoutes } from './modules/materials/routes.ts';
import { meRoutes } from './modules/me/routes.ts';
import { plannerRoutes } from './modules/planner/routes.ts';
import { notificationRoutes } from './modules/notifications/routes.ts';
import { onboardingRoutes } from './modules/onboarding/routes.ts';
import { progressRoutes } from './modules/progress/routes.ts';
import { privacyRoutes } from './modules/privacy/routes.ts';
import { safetyRoutes } from './modules/safety/routes.ts';
import { schoolRoutes } from './modules/schools/routes.ts';
import { studentSessionRoutes } from './modules/student-sessions/routes.ts';
import { studentRoutes } from './modules/students/routes.ts';
import { uploadRoutes } from './modules/uploads/routes.ts';
import { tutoringRoutes } from './modules/tutoring/routes.ts';
import { buildOpenApiDocument } from './openapi/document.ts';

/**
 * All `/v1` modules [BE-X-01]. Each route lists its own auth, rate limit and idempotency
 * middleware (a `use()` in a sub-router mounted at `/` would apply to every `/v1` route).
 */
export function v1Routes(api: ApiDeps): Hono<AppEnv> {
  const v1 = new Hono<AppEnv>();
  v1.route('/', onboardingRoutes(api));
  v1.route('/', meRoutes(api));
  v1.route('/', guardianPinRoutes(api));
  v1.route('/', studentRoutes(api));
  v1.route('/', schoolRoutes(api));
  v1.route('/', consentRoutes(api));
  v1.route('/', deviceRoutes(api));
  v1.route('/', studentSessionRoutes(api));
  v1.route('/', uploadRoutes(api));
  v1.route('/', materialRoutes(api));
  v1.route('/', curriculumRoutes(api));
  v1.route('/', tutoringRoutes(api));
  v1.route('/', assessmentRoutes(api));
  v1.route('/', progressRoutes(api));
  v1.route('/', conversationRoutes(api));
  v1.route('/', privacyRoutes(api));
  v1.route('/', safetyRoutes(api));
  v1.route('/', adminRoutes(api));
  if (api.openapi) {
    // BE-X-01: development only (createApiDeps sets `openapi` from NODE_ENV).
    let doc: Record<string, unknown> | undefined;
    v1.get('/openapi.json', (c) => c.json((doc ??= buildOpenApiDocument())));
  }
  v1.route('/', familyRoutes(api));
  v1.route('/', calendarRoutes(api));
  v1.route('/', plannerRoutes(api));
  v1.route('/', notificationRoutes(api));
  return v1;
}
