import { z } from 'zod';

/**
 * Claims the API resolves after auth and hands to Postgres as `request.jwt.claims`
 * [BE-X-03, DB-01]. Keys are snake_case because the SQL helpers read them by name:
 * `app.current_family_id()` -> `family_id`, `app.current_student_id()` -> `student_id`,
 * `app.current_app_role()` -> `app_role` (supabase/migrations/20261201000000_init.sql).
 */
// z.guid(): Postgres accepts any 8-4-4-4-12 hex uuid, not only RFC 4122 variants.
export const UserClaims = z
  .object({
    sub: z.guid(),
    app_role: z.enum(['guardian', 'student', 'admin']),
    family_id: z.guid().nullable(),
    student_id: z.guid().optional(),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (c.app_role !== 'admin' && c.family_id === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['family_id'],
        message: 'required for guardian/student',
      });
    }
    if (c.app_role === 'student' && c.student_id === undefined) {
      ctx.addIssue({ code: 'custom', path: ['student_id'], message: 'required for student' });
    }
    if (c.app_role !== 'student' && c.student_id !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['student_id'], message: 'only allowed for student' });
    }
  });
export type UserClaims = z.infer<typeof UserClaims>;
