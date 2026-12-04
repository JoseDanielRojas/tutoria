import {
  EMPTY_STUDENT_FORM,
  fromStudent,
  levelForGrade,
  toCreateStudentRequest,
  toUpdateStudentRequest,
  validateStudentForm,
  withGrade,
  type StudentFormValues,
} from './student-form';
import type { Student } from './students-api';

const CONSENTS = [
  { type: 'minor_profile' as const, version: '1.0' },
  { type: 'ai_processing' as const, version: '2.1' },
];

const filled: StudentFormValues = {
  ...EMPTY_STUDENT_FORM,
  displayName: '  Sofía ',
  birthDate: '2016-06-14',
  grade: 4,
  level: 'primary',
  interests: ['soccer', 'space'],
  avatar: 'avatar-05',
  pin: '2580',
  pinConfirm: '2580',
};

describe('M01-R05 student form rules', () => {
  it('M01-R05 derives the level from the grade until the guardian picks one', () => {
    expect(levelForGrade(1)).toBe('primary');
    expect(levelForGrade(6)).toBe('primary');
    expect(levelForGrade(7)).toBe('secondary');
    expect(levelForGrade(12)).toBe('secondary');

    const sixth = withGrade(EMPTY_STUDENT_FORM, 6);
    expect(sixth.level).toBe('primary');
    expect(withGrade(sixth, 8).level).toBe('secondary');

    const chosen = { ...sixth, level: 'advanced' as const, levelChosen: true };
    expect(withGrade(chosen, 9).level).toBe('advanced');
  });

  it('M01-R05 requires name, birth date, grade, 1-3 interests, avatar and a valid PIN', () => {
    expect(validateStudentForm(EMPTY_STUDENT_FORM)).toEqual({
      displayName: 'studentForm.name.required',
      birthDate: 'studentForm.birthDate.required',
      grade: 'studentForm.grade.required',
      interests: 'studentForm.interests.required',
      avatar: 'studentForm.avatar.required',
      pin: 'studentForm.pin.invalid',
    });
    expect(validateStudentForm(filled)).toEqual({});
    expect(validateStudentForm({ ...filled, pinConfirm: '2581' })).toHaveProperty('pin');
    expect(validateStudentForm({ ...filled, displayName: '   ' })).toHaveProperty('displayName');
  });

  it('M01-R05 school is optional, but a chosen "not listed" school needs a name', () => {
    expect(validateStudentForm({ ...filled, school: { kind: 'none' } })).toEqual({});
    expect(validateStudentForm({ ...filled, school: { kind: 'manual', name: ' ' } })).toEqual({
      school: 'studentForm.school.manualRequired',
    });
  });

  it('M01-AC13 a typed school sends schoolName and no schoolId', () => {
    const body = toCreateStudentRequest(
      { ...filled, school: { kind: 'manual', name: ' Escuelita del Valle ' } },
      CONSENTS,
    );
    expect(body.schoolName).toBe('Escuelita del Valle');
    expect(body).not.toHaveProperty('schoolId');
  });

  it('M01-AC13 a catalog school sends schoolId and no schoolName', () => {
    const body = toCreateStudentRequest(
      { ...filled, school: { kind: 'catalog', id: 'school-1', name: 'Escuela Juan Rafael Mora' } },
      CONSENTS,
    );
    expect(body.schoolId).toBe('school-1');
    expect(body).not.toHaveProperty('schoolName');
  });

  it('M01-R05 builds one request with the student, its consents and the PIN', () => {
    expect(toCreateStudentRequest(filled, CONSENTS)).toEqual({
      displayName: 'Sofía',
      birthDate: '2016-06-14',
      grade: 4,
      level: 'primary',
      primaryLanguage: 'es',
      interests: ['soccer', 'space'],
      preferences: { moreExamples: false, moreVisual: false, shortSessions: false },
      avatar: 'avatar-05',
      consents: [
        { type: 'minor_profile', version: '1.0', granted: true },
        { type: 'ai_processing', version: '2.1', granted: true },
      ],
      pin: '2580',
    });
    const full = toCreateStudentRequest(
      { ...filled, subjectIds: ['math'], interestOther: ' trenes ' },
      CONSENTS,
    );
    expect(full.subjectIds).toEqual(['math']);
    expect(full.interestOther).toBe('trenes');
  });
});

const saved: Student = {
  id: 's1',
  displayName: 'Sofía',
  birthDate: '2016-06-14',
  grade: 4,
  level: 'primary',
  schoolId: 'school-1',
  schoolName: null,
  primaryLanguage: 'es',
  interests: ['soccer'],
  interestOther: null,
  preferences: { moreExamples: true, moreVisual: false, shortSessions: false },
  avatar: 'avatar-05',
  subjectIds: ['math'],
  hasPin: true,
};

describe('M01-R15 student edit form', () => {
  it('M01-R15 fills the form from the saved student, without a PIN', () => {
    const values = fromStudent(saved, 'La escuela guardada');

    expect(values).toMatchObject({
      displayName: 'Sofía',
      birthDate: '2016-06-14',
      grade: 4,
      level: 'primary',
      levelChosen: true,
      school: { kind: 'catalog', id: 'school-1', name: 'La escuela guardada' },
      interestOther: '',
      avatar: 'avatar-05',
      pin: '',
    });
    expect(validateStudentForm(values, { pin: false })).toEqual({});
    expect(validateStudentForm(values).pin).toBe('studentForm.pin.invalid');
  });

  it('M01-R15 keeps a typed school and falls back to Spanish for an unknown language', () => {
    const values = fromStudent(
      { ...saved, schoolId: null, schoolName: 'Escuela Los Ángeles', primaryLanguage: 'fr' },
      'x',
    );

    expect(values.school).toEqual({ kind: 'manual', name: 'Escuela Los Ángeles' });
    expect(values.primaryLanguage).toBe('es');
  });

  it('M01-R15 sends every field and clears the ones left empty', () => {
    const values = {
      ...fromStudent(saved, 'x'),
      displayName: ' Sofi ',
      school: { kind: 'none' as const },
    };

    expect(toUpdateStudentRequest(values)).toEqual({
      displayName: 'Sofi',
      birthDate: '2016-06-14',
      grade: 4,
      level: 'primary',
      schoolId: null,
      schoolName: null,
      primaryLanguage: 'es',
      subjectIds: ['math'],
      interests: ['soccer'],
      interestOther: null,
      preferences: saved.preferences,
      avatar: 'avatar-05',
    });
    // Never both school fields.
    const manual = toUpdateStudentRequest({
      ...values,
      school: { kind: 'manual', name: ' Liceo ' },
    });
    expect([manual.schoolId, manual.schoolName]).toEqual([null, 'Liceo']);
  });
});
