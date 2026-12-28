import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { PinFields, pinProblem } from '@/components/students/PinFields';
import { StudentForm } from '@/components/students/StudentForm';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { SettingsFrame } from '@/components/ui/SettingsFrame';
import { materialKeys } from '@/features/materials/materials-api';
import { colors } from '@/theme/tokens';

import { studentsKey } from './family-students';
import {
  fromStudent,
  toUpdateStudentRequest,
  validateStudentForm,
  type StudentFormValues,
} from './student-form';
import {
  studentSettingsApi,
  type StudentSettingsApi,
  type StudentSettingsError,
  type SubjectSummary,
} from './students-api';
import { card } from '@/theme/effects';

type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'notFound' }
  | { status: 'ready'; name: string };

type Outcome = { tone: 'info' | 'error'; key: string } | null;

const ERROR_KEY: Record<StudentSettingsError | 'review', string> = {
  review: 'studentForm.review',
  validation: 'studentEdit.errors.validation',
  offline: 'studentEdit.errors.offline',
  unknown: 'studentEdit.errors.unknown',
};

export interface StudentEditProps {
  studentId: string;
  onBack?: () => void;
  api?: StudentSettingsApi;
}

/**
 * Ajustes > a student (M01-R15): the same `StudentForm` as when the student was added, without its
 * PIN, saved with `PATCH /v1/students/:id`; and, on its own, a new student PIN for
 * `PUT /v1/students/:id/pin`. Consents are changed in Autorizaciones, not here.
 */
export function StudentEdit({ studentId, onBack, api = studentSettingsApi }: StudentEditProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [values, setValues] = useState<StudentFormValues | null>(null);
  const [subjects, setSubjects] = useState<SubjectSummary[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Outcome>(null);
  const [pin, setPin] = useState({ pin: '', confirm: '' });
  const [showPinErrors, setShowPinErrors] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [pinOutcome, setPinOutcome] = useState<Outcome>(null);

  const fetchStudent = useCallback(() => {
    let active = true;
    api.getStudent(studentId).then(
      (student) => {
        if (!active) return;
        if (!student) {
          setLoad({ status: 'notFound' });
          return;
        }
        setValues(fromStudent(student, t('studentEdit.catalogSchool')));
        setLoad({ status: 'ready', name: student.displayName });
      },
      () => {
        if (active) setLoad({ status: 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, [api, studentId, t]);

  useEffect(fetchStudent, [fetchStudent]);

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

  const name = load.status === 'ready' ? load.name : '';

  async function save() {
    if (!values) return;
    setShowErrors(true);
    setSaved(null);
    if (Object.keys(validateStudentForm(values, { pin: false })).length) {
      setSaved({ tone: 'error', key: ERROR_KEY.review });
      return;
    }
    setSaving(true);
    const request = toUpdateStudentRequest(values);
    const result = await api
      .updateStudent(studentId, request)
      .catch(() => ({ ok: false as const, error: 'unknown' as const }));
    setSaving(false);
    if (!result.ok) {
      setSaved({ tone: 'error', key: ERROR_KEY[result.error] });
      return;
    }
    // Material shows the name and offers the subjects: it must not keep the old ones.
    void queryClient.invalidateQueries({ queryKey: studentsKey });
    void queryClient.invalidateQueries({ queryKey: materialKeys.subjects(studentId) });
    setLoad({ status: 'ready', name: request.displayName ?? name });
    setSaved({ tone: 'info', key: 'studentEdit.saved' });
  }

  async function changePin() {
    setShowPinErrors(true);
    setPinOutcome(null);
    if (pinProblem(pin.pin, pin.confirm)) return;
    setSavingPin(true);
    const result = await api
      .setStudentPin(studentId, pin.pin)
      .catch(() => ({ ok: false as const, error: 'unknown' as const }));
    setSavingPin(false);
    if (!result.ok) {
      setPinOutcome({ tone: 'error', key: ERROR_KEY[result.error] });
      return;
    }
    // The PIN leaves the screen's memory as soon as it is saved.
    setPin({ pin: '', confirm: '' });
    setShowPinErrors(false);
    setPinOutcome({ tone: 'info', key: 'studentEdit.pin.changed' });
  }

  let content;
  if (load.status === 'loading') {
    content = <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />;
  } else if (load.status === 'error') {
    content = (
      <View className="gap-s4">
        <Notice tone="error" message={t('studentEdit.loadError')} />
        <Button
          label={t('common.retry')}
          onPress={() => {
            setLoad({ status: 'loading' });
            fetchStudent();
          }}
        />
      </View>
    );
  } else if (load.status === 'notFound' || !values) {
    content = <Notice tone="info" message={t('studentEdit.notFound')} />;
  } else {
    content = (
      <View className="gap-s6">
        <StudentForm
          values={values}
          onChange={setValues}
          errors={validateStudentForm(values, { pin: false })}
          showErrors={showErrors}
          subjects={subjects}
          schoolsApi={api}
          withPin={false}
        />
        <View className="gap-s3">
          {saved ? <Notice tone={saved.tone} message={t(saved.key)} /> : null}
          <Button label={t('studentEdit.save')} loading={saving} onPress={() => void save()} />
        </View>

        <View style={card} className="gap-s4 rounded-card bg-surface-1 p-s4">
          <PinFields
            pin={pin.pin}
            confirm={pin.confirm}
            onChange={setPin}
            showErrors={showPinErrors}
            title={t('studentEdit.pin.title', { name })}
            hint={t('studentEdit.pin.hint', { name })}
          />
          {pinOutcome ? (
            <Notice tone={pinOutcome.tone} message={t(pinOutcome.key, { name })} />
          ) : null}
          <Button
            variant="outline"
            label={t('studentEdit.pin.action')}
            loading={savingPin}
            onPress={() => void changePin()}
          />
        </View>
      </View>
    );
  }

  return (
    <SettingsFrame title={name || t('studentEdit.title')} onBack={onBack}>
      {content}
    </SettingsFrame>
  );
}
