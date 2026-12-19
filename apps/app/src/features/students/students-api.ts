import type {
  AvatarId,
  InterestId,
  SchoolLevel,
  Student as ContractStudent,
} from '@tutoria/contracts';

import { appM1 } from '@/api/app';
import { ApiFailure, dataOf, offlineOrUnknown, type M1Api } from '@/api/m1';
import type { ApiError } from '@/api/errors';

export {
  AVATAR_IDS,
  INTEREST_IDS,
  MAX_STUDENT_INTERESTS,
  type AvatarId,
  type InterestId,
  type SchoolLevel,
} from '@tutoria/contracts';

// Field limits the form checks as the guardian types; the contract enforces the same ones.
/** `interestOther` (DB-18): 1-40 characters, used only in the tutor's wording. */
export const INTEREST_OTHER_MAX = 40;
/** `schoolName` (DB `students.school_name`): 1-120 characters. */
export const SCHOOL_NAME_MAX = 120;
/** `displayName` (DB-31): first name or nickname, 1-40 characters. */
export const DISPLAY_NAME_MAX = 40;
/** `GET /v1/schools?q=` needs at least this many characters. */
export const SCHOOL_QUERY_MIN = 2;

export type StudentConsentType = 'minor_profile' | 'ai_processing';

export interface SchoolSummary {
  id: string;
  name: string;
}

/** A global subject from `GET /v1/subjects` (BE-AUTH-14), as the subject chips show it. */
export interface SubjectSummary {
  id: string;
  /** Spanish name (es-CR first, like the material screens). */
  name: string;
}

export interface StudentPreferences {
  moreExamples: boolean;
  moreVisual: boolean;
  shortSessions: boolean;
}

/** `CreateStudentRequest` (BE-AUTH-02): student, its consents and the PIN in one request. */
export interface CreateStudentRequest {
  displayName: string;
  birthDate: string;
  grade: number;
  level: SchoolLevel;
  schoolId?: string;
  schoolName?: string;
  primaryLanguage: string;
  subjectIds?: string[];
  interests: InterestId[];
  interestOther?: string;
  preferences: StudentPreferences;
  avatar: AvatarId;
  consents: { type: StudentConsentType; version: string; granted: boolean }[];
  pin: string;
}

/** What the form can show after `POST /v1/students` fails (M01 design, error mapping). */
export type CreateStudentError =
  /** `VALIDATION`: e.g. a document version changed while the form was open. */
  'validation' | 'offline' | 'unknown';

export type CreateStudentResult =
  { ok: true; studentId: string } | { ok: false; error: CreateStudentError };

/** `GET /v1/schools?q=` (BE-AUTH-13). Rejects on network or server errors. */
export interface SchoolsApi {
  search(q: string): Promise<SchoolSummary[]>;
}

export interface LegalDocument {
  type: string;
  version: string;
  url: string;
}

/** Everything the add-student flow calls (M01-R05, M01-R19). */
export interface StudentsApi extends SchoolsApi {
  /** `GET /v1/legal/versions`. Rejects when the documents cannot be loaded. */
  getLegalDocuments(): Promise<LegalDocument[]>;
  /** Subject catalog for the chips. Rejects or returns `[]` when unavailable: the section hides. */
  listSubjects(): Promise<SubjectSummary[]>;
  /** `POST /v1/students` with the consents and the PIN. */
  createStudent(request: CreateStudentRequest): Promise<CreateStudentResult>;
}

/** `GET /v1/subjects` (BE-AUTH-14). Rejects when it cannot load: the subject section hides. */
const subjectCatalog = (m1: M1Api) => async (): Promise<SubjectSummary[]> =>
  (await dataOf(m1.listSubjects())).subjects.map(({ id, nameEs }) => ({ id, name: nameEs }));

const saveError = (error: ApiError): StudentSettingsError =>
  error.kind === 'validation' ? 'validation' : offlineOrUnknown(error);

/**
 * The add-student flow (M01-R05, M01-R19): schools, legal versions, the subject catalog and
 * `POST /v1/students`.
 */
export function createStudentsApi(m1: M1Api): StudentsApi {
  return {
    search: async (q) => (await dataOf(m1.searchSchools(q))).schools,
    getLegalDocuments: async () => (await dataOf(m1.legalVersions())).documents,
    listSubjects: subjectCatalog(m1),
    async createStudent(request) {
      const result = await m1.createStudent(request);
      return result.ok
        ? { ok: true, studentId: result.data.id }
        : { ok: false, error: saveError(result.error) };
    },
  };
}

/** `Student` as `GET /v1/students` and `GET /v1/students/:id` return it to the guardian. */
export interface Student {
  id: string;
  displayName: string;
  /** `YYYY-MM-DD`. */
  birthDate: string;
  grade: number;
  level: SchoolLevel;
  schoolId: string | null;
  /** Free-text school; non-null only when `schoolId` is null. */
  schoolName: string | null;
  primaryLanguage: string;
  interests: InterestId[];
  interestOther: string | null;
  preferences: StudentPreferences;
  avatar: AvatarId | null;
  subjectIds: string[];
  /** Whether a student PIN is set. The hash never leaves the server. */
  hasPin: boolean;
}

/**
 * `UpdateStudentRequest` (`PATCH /v1/students/:id`). `null` clears a field; `schoolId` and
 * `schoolName` are never both non-null.
 */
export interface UpdateStudentRequest {
  displayName?: string;
  birthDate?: string;
  grade?: number;
  level?: SchoolLevel;
  schoolId?: string | null;
  schoolName?: string | null;
  primaryLanguage?: string;
  interests?: InterestId[];
  interestOther?: string | null;
  preferences?: StudentPreferences;
  avatar?: AvatarId;
  subjectIds?: string[];
}

export type StudentSettingsError = 'validation' | 'offline' | 'unknown';

export type SaveResult = { ok: true } | { ok: false; error: StudentSettingsError };

/**
 * Students in Ajustes (M01-R15):
 * - `listStudents`: `GET /v1/students`;
 * - `getStudent`: `GET /v1/students/:id`, `null` on `NOT_FOUND`;
 * - `updateStudent`: `PATCH /v1/students/:id`;
 * - `setStudentPin`: `PUT /v1/students/:id/pin` (BE-AUTH-03). The PIN is never stored or logged.
 * Reads reject when they cannot load.
 */
export interface StudentSettingsApi extends SchoolsApi {
  listStudents(): Promise<Student[]>;
  getStudent(id: string): Promise<Student | null>;
  listSubjects(): Promise<SubjectSummary[]>;
  updateStudent(id: string, request: UpdateStudentRequest): Promise<SaveResult>;
  setStudentPin(id: string, pin: string): Promise<SaveResult>;
}

/** The contract leaves each preference optional; the form shows all three switches. */
function toStudent({ preferences, ...student }: ContractStudent): Student {
  return {
    ...student,
    preferences: {
      moreExamples: preferences.moreExamples ?? false,
      moreVisual: preferences.moreVisual ?? false,
      shortSessions: preferences.shortSessions ?? false,
    },
  };
}

/** Students in Ajustes (M01-R15). `getStudent` is `null` on `NOT_FOUND`. */
export function createStudentSettingsApi(m1: M1Api): StudentSettingsApi {
  return {
    search: async (q) => (await dataOf(m1.searchSchools(q))).schools,
    listStudents: async () => (await dataOf(m1.listStudents())).students.map(toStudent),
    async getStudent(id) {
      const result = await m1.getStudent(id);
      if (result.ok) return toStudent(result.data);
      if (result.error.kind === 'notFound') return null;
      throw new ApiFailure(result.error);
    },
    listSubjects: subjectCatalog(m1),
    async updateStudent(id, request) {
      const result = await m1.updateStudent(id, request);
      return result.ok ? { ok: true } : { ok: false, error: saveError(result.error) };
    },
    async setStudentPin(id, pin) {
      const result = await m1.setStudentPin(id, pin);
      return result.ok ? { ok: true } : { ok: false, error: saveError(result.error) };
    },
  };
}

export const studentsApi = createStudentsApi(appM1);
export const studentSettingsApi = createStudentSettingsApi(appM1);
