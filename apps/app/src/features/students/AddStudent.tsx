import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, View } from 'react-native';

import { ConsentCard } from '@/components/onboarding/ConsentCard';
import { OnboardingFrame } from '@/components/onboarding/OnboardingFrame';
import type { OnboardingStep } from '@/components/onboarding/OnboardingProgress';
import { StudentForm } from '@/components/students/StudentForm';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { colors } from '@/theme/tokens';

import type { CreatedStudent } from './created-student';
import { studentsKey } from './family-students';
import {
  EMPTY_STUDENT_FORM,
  toCreateStudentRequest,
  validateStudentForm,
  type StudentFormValues,
} from './student-form';
import {
  studentsApi,
  type CreateStudentError,
  type LegalDocument,
  type StudentConsentType,
  type StudentsApi,
  type SubjectSummary,
} from './students-api';

/** Per-student consents, in display order (M01-R04 student step). */
const STUDENT_CONSENTS: readonly { type: StudentConsentType; key: string }[] = [
  { type: 'minor_profile', key: 'minorProfile' },
  { type: 'ai_processing', key: 'aiProcessing' },
];

type Documents =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; byType: Map<StudentConsentType, LegalDocument> };

const ERROR_KEY: Record<CreateStudentError | 'review', string> = {
  review: 'studentForm.review',
  validation: 'auth.errors.unknown',
  offline: 'auth.errors.offline',
  unknown: 'auth.errors.unknown',
};

export interface AddStudentProps {
  /** Onboarding step 4 shows the progress track; the guardian's "Agregar estudiante" does not. */
  step?: OnboardingStep;
  title: string;
  body?: string;
  continueLabel?: string;
  onCreated: (student: CreatedStudent) => void;
  onBack?: () => void;
  openDocument: (url: string) => void;
  api?: StudentsApi;
}

/**
 * Add a student (M01-R05, M01-R19): `StudentForm`, then the student's own consent cards
 * (`minor_profile`, `ai_processing`) naming the student. "Continuar" stays disabled until both are
 * checked; the rest of the form is checked on press. One `POST /v1/students` carries the student,
 * its consents and the PIN, so the student is never created without them.
 */
export function AddStudent({
  step,
  title,
  body,
  continueLabel,
  onCreated,
  onBack,
  openDocument,
  api = studentsApi,
}: AddStudentProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<StudentFormValues>(EMPTY_STUDENT_FORM);
  const [showErrors, setShowErrors] = useState(false);
  const [subjects, setSubjects] = useState<SubjectSummary[]>([]);
  const [documents, setDocuments] = useState<Documents>({ status: 'loading' });
  const [checked, setChecked] = useState<Record<StudentConsentType, boolean>>({
    minor_profile: false,
    ai_processing: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<CreateStudentError | 'review' | null>(null);

  // Fetch only: the state starts as `loading`, and `reload` sets it before a later fetch.
  const fetchDocuments = useCallback(() => {
    api
      .getLegalDocuments()
      .then((docs) => {
        const byType = new Map<StudentConsentType, LegalDocument>();
        for (const { type } of STUDENT_CONSENTS) {
          const doc = docs.find((d) => d.type === type);
          if (doc) byType.set(type, doc);
        }
        // Without both documents the guardian cannot give an informed consent.
        setDocuments(
          byType.size === STUDENT_CONSENTS.length
            ? { status: 'ready', byType }
            : { status: 'error' },
        );
      })
      .catch(() => setDocuments({ status: 'error' }));
  }, [api]);

  useEffect(fetchDocuments, [fetchDocuments]);

  useEffect(() => {
    let active = true;
    api.listSubjects().then(
      (list) => {
        if (active) setSubjects(list);
      },
      () => undefined, // Subjects are optional: the section stays hidden.
    );
    return () => {
      active = false;
    };
  }, [api]);

  const reload = () => {
    setDocuments({ status: 'loading' });
    fetchDocuments();
  };

  const errors = validateStudentForm(values);
  const allChecked = STUDENT_CONSENTS.every(({ type }) => checked[type]);
  const name = values.displayName.trim() || t('studentConsents.nameFallback');

  async function submit() {
    if (documents.status !== 'ready' || !allChecked) return;
    setShowErrors(true);
    if (Object.keys(errors).length) {
      setError('review');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const request = toCreateStudentRequest(
        values,
        STUDENT_CONSENTS.map(({ type }) => ({
          type,
          version: documents.byType.get(type)?.version ?? '',
        })),
      );
      const result = await api.createStudent(request);
      if (result.ok) {
        // The screens that list the family's students must include this one.
        void queryClient.invalidateQueries({ queryKey: studentsKey });
        onCreated({
          id: result.studentId,
          displayName: request.displayName,
          avatar: request.avatar,
        });
        return;
      }
      // A changed document version is the likely validation cause: reload what is shown.
      if (result.error === 'validation') reload();
      setError(result.error);
    } catch {
      setError('unknown');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <OnboardingFrame
      step={step}
      title={title}
      body={body}
      onContinue={() => void submit()}
      continueLabel={continueLabel}
      continueLoading={submitting}
      continueDisabled={documents.status !== 'ready' || !allChecked}
      onBack={onBack}
      footerNotice={error ? <Notice tone="error" message={t(ERROR_KEY[error])} /> : null}
    >
      <StudentForm
        values={values}
        onChange={setValues}
        errors={errors}
        showErrors={showErrors}
        subjects={subjects}
        schoolsApi={api}
      />

      <View className="gap-s4 pt-s4">
        <Text accessibilityRole="header" className="font-display text-row text-text">
          {t('studentConsents.title')}
        </Text>
        <Text className="font-sans text-body text-text-2">{t('studentConsents.body')}</Text>

        {documents.status === 'loading' ? (
          <View className="items-center py-s6">
            <ActivityIndicator color={colors.text} />
          </View>
        ) : null}

        {documents.status === 'error' ? (
          <View className="gap-s3">
            <Notice tone="error" message={t('studentConsents.loadError')} />
            <Button variant="outline" label={t('common.retry')} onPress={reload} />
          </View>
        ) : null}

        {documents.status === 'ready'
          ? STUDENT_CONSENTS.map(({ type, key }) => {
              const doc = documents.byType.get(type);
              if (!doc) return null;
              return (
                <ConsentCard
                  key={type}
                  title={t(`studentConsents.documents.${key}.title`)}
                  version={doc.version}
                  summary={t(`studentConsents.documents.${key}.summary`, { name })}
                  acceptLabel={t(`studentConsents.documents.${key}.accept`, { name })}
                  checked={checked[type]}
                  onChange={(value) => setChecked((prev) => ({ ...prev, [type]: value }))}
                  onReadFull={() => openDocument(doc.url)}
                />
              );
            })
          : null}
      </View>
    </OnboardingFrame>
  );
}
