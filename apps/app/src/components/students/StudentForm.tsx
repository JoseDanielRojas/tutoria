import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Switch, Text, View } from 'react-native';

import { ChipMultiSelect } from '@/components/ui/ChipMultiSelect';
import { DateField } from '@/components/ui/DateField';
import { PillRadioGroup } from '@/components/ui/PillRadioGroup';
import { TextField } from '@/components/ui/TextField';
import {
  GRADES,
  LANGUAGES,
  withGrade,
  type StudentFormErrors,
  type StudentFormValues,
} from '@/features/students/student-form';
import {
  DISPLAY_NAME_MAX,
  INTEREST_OTHER_MAX,
  MAX_STUDENT_INTERESTS,
  type SchoolLevel,
  type SchoolsApi,
  type StudentPreferences,
  type SubjectSummary,
} from '@/features/students/students-api';
import { colors } from '@/theme/tokens';

import { AvatarGrid } from './AvatarGrid';
import { useInterestOptions } from './interest-options';
import { PinFields } from './PinFields';
import { SchoolSearch } from './SchoolSearch';

const LEVELS: readonly SchoolLevel[] = ['primary', 'secondary', 'advanced'];
const PREFERENCES: readonly (keyof StudentPreferences)[] = [
  'moreExamples',
  'moreVisual',
  'shortSessions',
];

/** Birth dates the picker allows: today back to 25 years ago; it opens 8 years back. */
function birthDateRange(now: Date) {
  const year = now.getFullYear();
  return {
    initial: new Date(year - 8, 0, 1),
    min: new Date(year - 25, 0, 1),
    max: new Date(year, now.getMonth(), now.getDate()),
  };
}

/**
 * `StudentForm` (M01 design): who they are, what they study, what they like, how they learn best,
 * their avatar and PIN, on one scrolling screen. Controlled: the parent owns values and errors. It
 * never asks for surname, national ID, address or photo (M01-R05).
 */
export function StudentForm({
  values,
  onChange,
  errors,
  showErrors,
  subjects,
  schoolsApi,
  withPin = true,
  now = new Date(),
}: {
  values: StudentFormValues;
  onChange: (values: StudentFormValues) => void;
  /** i18n keys per field, from `validateStudentForm`. */
  errors: StudentFormErrors;
  showErrors: boolean;
  /** Subject catalog; the section is hidden while it is empty. */
  subjects: readonly SubjectSummary[];
  schoolsApi: SchoolsApi;
  /** False in Ajustes, where the PIN is changed on its own (M01-R15). */
  withPin?: boolean;
  now?: Date;
}) {
  const { t } = useTranslation();
  const interestOptions = useInterestOptions();
  const range = birthDateRange(now);
  const set = (patch: Partial<StudentFormValues>) => onChange({ ...values, ...patch });
  const error = (field: keyof StudentFormErrors) => {
    const key = showErrors ? errors[field] : undefined;
    return key ? t(key) : undefined;
  };

  return (
    <View className="gap-s6">
      <Section title={t('studentForm.sections.who')}>
        <TextField
          label={t('studentForm.name.label')}
          hint={t('studentForm.name.hint')}
          error={error('displayName')}
          value={values.displayName}
          onChangeText={(displayName) => set({ displayName })}
          maxLength={DISPLAY_NAME_MAX}
          autoCapitalize="words"
          autoComplete="off"
        />
        <DateField
          label={t('studentForm.birthDate.label')}
          value={values.birthDate}
          onChange={(birthDate) => set({ birthDate })}
          initialDate={range.initial}
          minimumDate={range.min}
          maximumDate={range.max}
          error={error('birthDate')}
        />
        <PillRadioGroup
          label={t('studentForm.grade.label')}
          options={GRADES.map((grade) => ({
            value: grade,
            label: t('studentForm.grade.option', { grade }),
            accessibilityLabel: t('studentForm.grade.optionLong', { grade }),
          }))}
          selected={values.grade}
          onSelect={(grade) => onChange(withGrade(values, grade))}
          error={error('grade')}
        />
        {values.grade ? (
          <PillRadioGroup
            label={t('studentForm.level.label')}
            hint={t('studentForm.level.hint')}
            options={LEVELS.map((level) => ({
              value: level,
              label: t(`studentForm.level.${level}`),
            }))}
            selected={values.level}
            onSelect={(level) => set({ level, levelChosen: true })}
          />
        ) : null}
        <SchoolSearch
          value={values.school}
          onChange={(school) => set({ school })}
          api={schoolsApi}
          error={error('school')}
        />
        <PillRadioGroup
          label={t('studentForm.language.label')}
          options={LANGUAGES.map((language) => ({
            value: language,
            label: t(`studentForm.language.${language}`),
          }))}
          selected={values.primaryLanguage}
          onSelect={(primaryLanguage) => set({ primaryLanguage })}
        />
      </Section>

      {subjects.length ? (
        <Section title={t('studentForm.sections.studies')}>
          <ChipMultiSelect
            label={t('studentForm.subjects.label')}
            hint={t('studentForm.subjects.hint')}
            options={subjects.map((subject) => ({ value: subject.id, label: subject.name }))}
            selected={values.subjectIds}
            onChange={(subjectIds) => set({ subjectIds })}
          />
        </Section>
      ) : null}

      <Section title={t('studentForm.sections.likes')}>
        <ChipMultiSelect
          label={t('studentForm.interests.label')}
          hint={t('studentForm.interests.hint')}
          options={interestOptions}
          selected={values.interests}
          onChange={(interests) => set({ interests })}
          max={MAX_STUDENT_INTERESTS}
          maxHint={t('studentForm.interests.max')}
          error={error('interests')}
        />
        <TextField
          label={t('studentForm.interests.otherLabel')}
          hint={t('studentForm.interests.otherHint')}
          value={values.interestOther}
          onChangeText={(interestOther) => set({ interestOther })}
          maxLength={INTEREST_OTHER_MAX}
          autoCapitalize="sentences"
        />
      </Section>

      <Section title={t('studentForm.sections.learns')}>
        {PREFERENCES.map((key) => (
          <View key={key} className="min-h-tap flex-row items-center justify-between gap-s3">
            <Text className="font-sans flex-1 text-body text-text">
              {t(`studentForm.preferences.${key}`)}
            </Text>
            <Switch
              accessibilityLabel={t(`studentForm.preferences.${key}`)}
              value={values.preferences[key]}
              onValueChange={(on) => set({ preferences: { ...values.preferences, [key]: on } })}
              trackColor={{ false: colors['surface-3'], true: colors.focus }}
              thumbColor={colors.text}
              ios_backgroundColor={colors['surface-3']}
            />
          </View>
        ))}
      </Section>

      <AvatarGrid
        label={t('studentForm.avatar.label')}
        selected={values.avatar}
        onSelect={(avatar) => set({ avatar })}
        error={error('avatar')}
      />

      {withPin ? (
        <PinFields
          pin={values.pin}
          confirm={values.pinConfirm}
          onChange={({ pin, confirm }) => set({ pin, pinConfirm: confirm })}
          showErrors={showErrors}
        />
      ) : null}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-s4">
      <Text accessibilityRole="header" className="font-display text-row text-text">
        {title}
      </Text>
      {children}
    </View>
  );
}
