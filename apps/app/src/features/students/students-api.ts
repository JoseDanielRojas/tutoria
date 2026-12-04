// Local mirrors of the M1 student contract (JoseDanielRojas/tutoria#8, `packages/contracts/src/m1`).
// Task 1 replaces them with imports from `@tutoria/contracts` once #8 is merged.

/** Illustrated avatar set (`AVATAR_IDS`). Placeholders until the illustrations land. */
export const AVATAR_IDS = [
  'avatar-01',
  'avatar-02',
  'avatar-03',
  'avatar-04',
  'avatar-05',
  'avatar-06',
  'avatar-07',
  'avatar-08',
  'avatar-09',
  'avatar-10',
  'avatar-11',
  'avatar-12',
] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];

/** Fixed interest list (`INTEREST_IDS`): each id picks the cover art, so the set is closed. */
export const INTEREST_IDS = [
  'soccer',
  'animals',
  'space',
  'dinosaurs',
  'music',
  'art',
  'video-games',
  'cooking',
  'nature',
  'robots',
  'dance',
  'superheroes',
] as const;
export type InterestId = (typeof INTEREST_IDS)[number];
export const MAX_STUDENT_INTERESTS = 3;

/** `interestOther` (DB-18): 1-40 characters, used only in the tutor's wording. */
export const INTEREST_OTHER_MAX = 40;
/** `schoolName` (DB `students.school_name`): 1-120 characters. */
export const SCHOOL_NAME_MAX = 120;
/** `displayName` (DB-31): first name or nickname, 1-40 characters. */
export const DISPLAY_NAME_MAX = 40;
/** `GET /v1/schools?q=` needs at least this many characters. */
export const SCHOOL_QUERY_MIN = 2;

export type SchoolLevel = 'primary' | 'secondary' | 'advanced';
export type StudentConsentType = 'minor_profile' | 'ai_processing';

export interface SchoolSummary {
  id: string;
  name: string;
}

/** A global subject (`subjects`). Shape proposed for `GET /v1/subjects`, not in the contract yet. */
export interface SubjectSummary {
  id: string;
  /** Name in the guardian's locale. */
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

/** Until task 1 provides the API client: search always fails, so the guardian types the name. */
export const pendingSchoolsApi: SchoolsApi = {
  search: () => Promise.reject(new Error('Schools API not wired yet (M01 task 1)')),
};

/** Until task 1: the documents cannot load (the step shows its retry state). */
export const pendingStudentsApi: StudentsApi = {
  ...pendingSchoolsApi,
  getLegalDocuments: () =>
    Promise.reject(new Error('GET /v1/legal/versions arrives with the API client (M01 task 1)')),
  listSubjects: () => Promise.reject(new Error('GET /v1/subjects is not in the contract yet')),
  createStudent: async () => ({ ok: false, error: 'unknown' }),
};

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
 * Students in Ajustes (M01-R15). Task 1 wires it to the API client:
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

const studentsNotWired = () => Promise.reject(new Error('Students API is wired in M01 task 1'));

export const pendingStudentSettingsApi: StudentSettingsApi = {
  ...pendingSchoolsApi,
  listStudents: studentsNotWired,
  getStudent: studentsNotWired,
  listSubjects: studentsNotWired,
  updateStudent: studentsNotWired,
  setStudentPin: studentsNotWired,
};
