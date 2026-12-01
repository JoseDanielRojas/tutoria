// Students (BE-AUTH-02, BE-AUTH-03). Contract change: reviewed by both developers.
import { z } from 'zod';
import { AvatarId, Id, IsoDate, IsoDateTime, Pin, SchoolLevel } from './common.ts';
import { ConsentGrant } from './consents.ts';

export const StudentPreferences = z
  .object({
    moreExamples: z.boolean().optional(),
    moreVisual: z.boolean().optional(),
    shortSessions: z.boolean().optional(),
  })
  .strict();
export type StudentPreferences = z.infer<typeof StudentPreferences>;

const StudentFields = {
  /** First name or nickname only (DB-31). */
  displayName: z.string().trim().min(1).max(40),
  birthDate: IsoDate,
  grade: z.number().int().min(1).max(13),
  level: SchoolLevel,
  schoolId: Id.nullable().optional(),
  primaryLanguage: z.string().min(2).max(10).optional(),
  interests: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  preferences: StudentPreferences.optional(),
  avatar: AvatarId,
  weeklyGoalMinutes: z.number().int().min(0).max(3000).nullable().optional(),
  /** Global subject ids (`subjects`), stored for the current school year. */
  subjectIds: z.array(Id).max(20).optional(),
};

/** `POST /v1/students` body. `consents` must include `minor_profile` granted (BE-AUTH-02). */
export const CreateStudentRequest = z
  .object({ ...StudentFields, consents: z.array(ConsentGrant).min(1).max(4) })
  .strict();
export type CreateStudentRequest = z.infer<typeof CreateStudentRequest>;

/** `PATCH /v1/students/:id` body. */
export const UpdateStudentRequest = z
  .object(StudentFields)
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Empty update');
export type UpdateStudentRequest = z.infer<typeof UpdateStudentRequest>;

/** `PUT /v1/students/:id/pin` body (BE-AUTH-03). */
export const StudentPinRequest = z.object({ pin: Pin }).strict();
export type StudentPinRequest = z.infer<typeof StudentPinRequest>;

/** A student as returned to guardians (and to the student itself in `GET /v1/me`). */
export const Student = z.object({
  id: Id,
  displayName: z.string(),
  birthDate: IsoDate,
  grade: z.number().int(),
  level: SchoolLevel,
  schoolId: Id.nullable(),
  primaryLanguage: z.string(),
  interests: z.array(z.string()),
  preferences: StudentPreferences,
  avatar: AvatarId.nullable(),
  weeklyGoalMinutes: z.number().int().nullable(),
  subjectIds: z.array(Id),
  /** Whether a student PIN is set. The hash itself never leaves the server. */
  hasPin: z.boolean(),
  createdAt: IsoDateTime,
});
export type Student = z.infer<typeof Student>;

/** `GET /v1/students` response. */
export const StudentList = z.object({ students: z.array(Student) });
export type StudentList = z.infer<typeof StudentList>;
