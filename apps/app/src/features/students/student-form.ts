import type { SchoolValue } from '@/components/students/SchoolSearch';
import { pinProblem } from '@/components/students/PinFields';

import {
  DISPLAY_NAME_MAX,
  MAX_STUDENT_INTERESTS,
  type AvatarId,
  type CreateStudentRequest,
  type InterestId,
  type SchoolLevel,
  type StudentConsentType,
  type StudentPreferences,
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

export function validateStudentForm(values: StudentFormValues): StudentFormErrors {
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
  if (pinProblem(values.pin, values.pinConfirm)) errors.pin = 'studentForm.pin.invalid';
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
