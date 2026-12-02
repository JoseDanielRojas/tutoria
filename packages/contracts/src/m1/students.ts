// Students (BE-AUTH-02, BE-AUTH-03). Contract change: reviewed by both developers.
import { z } from 'zod';
import {
  AvatarId,
  Id,
  InterestId,
  IsoDate,
  IsoDateTime,
  MAX_STUDENT_INTERESTS,
  Pin,
  SchoolLevel,
} from './common.ts';
import { ConsentGrant } from './consents.ts';

export const StudentPreferences = z
  .object({
    moreExamples: z.boolean().optional(),
    moreVisual: z.boolean().optional(),
    shortSessions: z.boolean().optional(),
  })
  .strict();
export type StudentPreferences = z.infer<typeof StudentPreferences>;

/** Free-text school name typed by a guardian (DB `students.school_name`, 1-120 chars). */
export const SchoolName = z.string().trim().min(1).max(120);

/**
 * 1-3 distinct interest ids (M01-R05, BE-AUTH-02). Required on create; on `PATCH` the same rule
 * applies when the field is sent.
 */
export const StudentInterests = z
  .array(InterestId)
  .min(1)
  .max(MAX_STUDENT_INTERESTS)
  .refine((ids) => new Set(ids).size === ids.length, 'Duplicate interest');

/**
 * Free-text extra interest (M01-R05, DB-18), 1-40 chars. Student content: used only as wording in
 * tutor prompts, never for cover art, never logged.
 */
export const InterestOther = z.string().trim().min(1).max(40);

/** `schoolId` and `schoolName` are alternatives (DB check `students_school_id_or_name`). */
function oneSchoolField(v: { schoolId?: string | null; schoolName?: string | null }): boolean {
  return v.schoolId == null || v.schoolName == null;
}
const ONE_SCHOOL_FIELD = { message: 'Send schoolId or schoolName, not both', path: ['schoolName'] };

const StudentFields = {
  /** First name or nickname only (DB-31). */
  displayName: z.string().trim().min(1).max(40),
  birthDate: IsoDate,
  grade: z.number().int().min(1).max(13),
  level: SchoolLevel,
  /** Catalog school (`GET /v1/schools?q=`). Setting it clears `schoolName`. */
  schoolId: Id.nullable().optional(),
  /**
   * Free-text school when it is not in the catalog (M01-R05). Setting it clears `schoolId`.
   * Sending both non-null is `VALIDATION`.
   */
  schoolName: SchoolName.nullable().optional(),
  primaryLanguage: z.string().min(2).max(10).optional(),
  interests: StudentInterests.optional(),
  /** `null` on `PATCH` clears it. */
  interestOther: InterestOther.nullable().optional(),
  preferences: StudentPreferences.optional(),
  avatar: AvatarId,
  weeklyGoalMinutes: z.number().int().min(0).max(3000).nullable().optional(),
  /** Global subject ids (`subjects`), stored for the current school year. */
  subjectIds: z.array(Id).max(20).optional(),
};

/**
 * `POST /v1/students` body. `consents` must include `minor_profile` granted (BE-AUTH-02).
 * `pin`, when present, is hashed and stored in the same transaction as the student, so the
 * add-student form is one atomic request (BE-AUTH-03 still sets or changes it later).
 */
export const CreateStudentRequest = z
  .object({
    ...StudentFields,
    interests: StudentInterests,
    consents: z.array(ConsentGrant).min(1).max(4),
    pin: Pin.optional(),
  })
  .strict()
  .refine(oneSchoolField, ONE_SCHOOL_FIELD);
export type CreateStudentRequest = z.infer<typeof CreateStudentRequest>;

/** `PATCH /v1/students/:id` body. */
export const UpdateStudentRequest = z
  .object(StudentFields)
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Empty update')
  .refine(oneSchoolField, ONE_SCHOOL_FIELD);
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
  /** Free-text school; non-null only when `schoolId` is null. */
  schoolName: z.string().nullable(),
  primaryLanguage: z.string(),
  /**
   * Interest ids. 1-3 for students created through the API; the DB check (DB-18) allows an empty
   * array, so the response type does not require one.
   */
  interests: z.array(InterestId).max(MAX_STUDENT_INTERESTS),
  /** Free-text extra interest; `null` when not set. */
  interestOther: z.string().nullable(),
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
