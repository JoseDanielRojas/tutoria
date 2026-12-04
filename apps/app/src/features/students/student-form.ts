import type { SchoolValue } from '@/components/students/SchoolSearch';
import { pinProblem } from '@/components/students/PinFields';

import {
  DISPLAY_NAME_MAX,
  MAX_STUDENT_INTERESTS,
  type AvatarId,
  type CreateStudentRequest,
  type InterestId,
  type SchoolLevel,
  type Student,
  type StudentConsentType,
  type StudentPreferences,
  type UpdateStudentRequest,
} from './students-api';

export const GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export const LANGUAGES = ['es', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Everything the guardian fills in on the add-student form (M01-R05). */
export interface StudentFormValues {
  displayName: string;
  birthDate: string | null;
  grade: number | null;
  level: SchoolLevel | null;
  /** Once the guardian picks a level by hand, a grade change no longer overrides it. */
  levelChosen: boolean;
  school: SchoolValue;
  primaryLanguage: Language;
  subjectIds: string[];
  interests: InterestId[];
  interestOther: string;
  preferences: StudentPreferences;
  avatar: AvatarId | null;
  pin: string;
  pinConfirm: string;
}

export const EMPTY_STUDENT_FORM: StudentFormValues = {
  displayName: '',
  birthDate: null,
  grade: null,
  level: null,
  levelChosen: false,
  school: { kind: 'none' },
  primaryLanguage: 'es',
  subjectIds: [],
  interests: [],
  interestOther: '',
  preferences: { moreExamples: false, moreVisual: false, shortSessions: false },
  avatar: null,
  pin: '',
  pinConfirm: '',
};

/** M01 design: 1.º-6.º primaria, 7.º+ secundaria; "avanzado" is chosen by the guardian. */
export function levelForGrade(grade: number): SchoolLevel {
  return grade <= 6 ? 'primary' : 'secondary';
}

export function withGrade(values: StudentFormValues, grade: number): StudentFormValues {
  return {
    ...values,
    grade,
    level: values.levelChosen && values.level ? values.level : levelForGrade(grade),
  };
}

export type StudentFormField =
  'displayName' | 'birthDate' | 'grade' | 'school' | 'interests' | 'avatar' | 'pin';

/** i18n key per problem; only shown after the guardian tries to save. */
export type StudentFormErrors = Partial<Record<StudentFormField, string>>;

/**
 * `pin: false` for the edit form in Ajustes, where the PIN is changed on its own (M01-R15).
 */
export function validateStudentForm(
  values: StudentFormValues,
  { pin = true }: { pin?: boolean } = {},
): StudentFormErrors {
  const errors: StudentFormErrors = {};
  const name = values.displayName.trim();
  if (!name || name.length > DISPLAY_NAME_MAX) errors.displayName = 'studentForm.name.required';
  if (!values.birthDate) errors.birthDate = 'studentForm.birthDate.required';
  if (!values.grade || !values.level) errors.grade = 'studentForm.grade.required';
  if (values.school.kind === 'manual' && !values.school.name.trim()) {
    errors.school = 'studentForm.school.manualRequired';
  }
  if (values.interests.length < 1 || values.interests.length > MAX_STUDENT_INTERESTS) {
    errors.interests = 'studentForm.interests.required';
  }
  if (!values.avatar) errors.avatar = 'studentForm.avatar.required';
  if (pin && pinProblem(values.pin, values.pinConfirm)) errors.pin = 'studentForm.pin.invalid';
  return errors;
}

/**
 * The `POST /v1/students` body. Call only when `validateStudentForm` returned no errors.
 * `schoolId` and `schoolName` are never sent together; optional fields are left out when empty.
 */
export function toCreateStudentRequest(
  values: StudentFormValues,
  consents: { type: StudentConsentType; version: string }[],
): CreateStudentRequest {
  const { school } = values;
  const schoolName = school.kind === 'manual' ? school.name.trim() : '';
  const interestOther = values.interestOther.trim();
  if (!values.birthDate || !values.grade || !values.level || !values.avatar) {
    throw new Error('toCreateStudentRequest called with an incomplete form');
  }
  return {
    displayName: values.displayName.trim(),
    birthDate: values.birthDate,
    grade: values.grade,
    level: values.level,
    ...(school.kind === 'catalog' ? { schoolId: school.id } : {}),
    ...(schoolName ? { schoolName } : {}),
    primaryLanguage: values.primaryLanguage,
    ...(values.subjectIds.length ? { subjectIds: values.subjectIds } : {}),
    interests: values.interests,
    ...(interestOther ? { interestOther } : {}),
    preferences: values.preferences,
    avatar: values.avatar,
    consents: consents.map(({ type, version }) => ({ type, version, granted: true })),
    pin: values.pin,
  };
}

/**
 * The edit form for a saved student (M01-R15). `catalogSchoolName` labels a catalog school: the
 * `Student` response has its id but not its name (contract gap, see the PR).
 */
export function fromStudent(student: Student, catalogSchoolName: string): StudentFormValues {
  const language = LANGUAGES.find((l) => l === student.primaryLanguage) ?? 'es';
  let school: StudentFormValues['school'] = { kind: 'none' };
  if (student.schoolId) school = { kind: 'catalog', id: student.schoolId, name: catalogSchoolName };
  else if (student.schoolName) school = { kind: 'manual', name: student.schoolName };
  return {
    ...EMPTY_STUDENT_FORM,
    displayName: student.displayName,
    birthDate: student.birthDate,
    grade: student.grade,
    level: student.level,
    // The saved level was chosen already: a grade change does not override it.
    levelChosen: true,
    school,
    primaryLanguage: language,
    subjectIds: student.subjectIds,
    interests: student.interests,
    interestOther: student.interestOther ?? '',
    preferences: student.preferences,
    avatar: student.avatar,
  };
}

/**
 * The `PATCH /v1/students/:id` body with every form field. Call only when
 * `validateStudentForm(values, { pin: false })` returned no errors. Empty optional fields are sent
 * as `null` so that clearing them in the form clears them on the server.
 */
export function toUpdateStudentRequest(values: StudentFormValues): UpdateStudentRequest {
  const { school } = values;
  if (!values.birthDate || !values.grade || !values.level || !values.avatar) {
    throw new Error('toUpdateStudentRequest called with an incomplete form');
  }
  const interestOther = values.interestOther.trim();
  return {
    displayName: values.displayName.trim(),
    birthDate: values.birthDate,
    grade: values.grade,
    level: values.level,
    schoolId: school.kind === 'catalog' ? school.id : null,
    schoolName: school.kind === 'manual' ? school.name.trim() : null,
    primaryLanguage: values.primaryLanguage,
    subjectIds: values.subjectIds,
    interests: values.interests,
    interestOther: interestOther || null,
    preferences: values.preferences,
    avatar: values.avatar,
  };
}
