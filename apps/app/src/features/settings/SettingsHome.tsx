import type { Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, View } from 'react-native';

import { StudentAvatar } from '@/components/students/StudentAvatar';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/ListRow';
import { Notice } from '@/components/ui/Notice';
import { SettingsFrame } from '@/components/ui/SettingsFrame';
import {
  checklistVisibilityStore,
  type ChecklistVisibilityStore,
} from '@/features/setup/checklist-visibility';
import {
  studentSettingsApi,
  type Student,
  type StudentSettingsApi,
} from '@/features/students/students-api';
import { colors } from '@/theme/tokens';
import { card } from '@/theme/effects';

type Students = { status: 'loading' } | { status: 'error' } | { status: 'ready'; list: Student[] };

export interface SettingsHomeProps {
  onNavigate: (href: Href) => void;
  store?: ChecklistVisibilityStore;
  api?: Pick<StudentSettingsApi, 'listStudents'>;
}

/**
 * Ajustes (M01-R15), grouped lists: the students (each opens its edit screen) with "Agregar
 * estudiante", which reaches the same add-student flow as the home (M01-R19); devices and
 * consents; the guardian PIN and the initial setup.
 */
export function SettingsHome({
  onNavigate,
  store = checklistVisibilityStore,
  api = studentSettingsApi,
}: SettingsHomeProps) {
  const { t } = useTranslation();
  const [students, setStudents] = useState<Students>({ status: 'loading' });

  const fetchStudents = useCallback(() => {
    let active = true;
    api.listStudents().then(
      (list) => {
        if (active) setStudents({ status: 'ready', list });
      },
      () => {
        if (active) setStudents({ status: 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, [api]);

  useEffect(fetchStudents, [fetchStudents]);

  return (
    <SettingsFrame title={t('nav.guardian.settings')}>
      <View className="gap-s3">
        <Text accessibilityRole="header" className="font-display text-row text-text">
          {t('guardianSettings.students')}
        </Text>
        {students.status === 'loading' ? (
          <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />
        ) : null}
        {students.status === 'error' ? (
          <View className="gap-s3">
            <Notice tone="error" message={t('guardianSettings.studentsError')} />
            <View className="self-start">
              <Button
                variant="outline"
                label={t('common.retry')}
                onPress={() => {
                  setStudents({ status: 'loading' });
                  fetchStudents();
                }}
              />
            </View>
          </View>
        ) : null}
        <View style={card} className="gap-s1 rounded-card bg-surface-1 p-s2">
          {students.status === 'ready'
            ? students.list.map((student) => (
                <ListRow
                  key={student.id}
                  label={student.displayName}
                  hint={t('studentForm.grade.optionLong', { grade: student.grade })}
                  leading={
                    <StudentAvatar
                      avatar={student.avatar}
                      iconSize={20}
                      className="h-[40px] w-[40px]"
                    />
                  }
                  onPress={() =>
                    onNavigate({
                      pathname: '/guardian/settings/students/[id]',
                      params: { id: student.id },
                    })
                  }
                />
              ))
            : null}
          <ListRow
            label={t('guardianSettings.addStudent')}
            icon={{ ios: 'person.badge.plus', android: 'person_add', web: 'person_add' }}
            onPress={() => onNavigate('/guardian/students/new')}
          />
        </View>
      </View>
      <View style={card} className="gap-s1 rounded-card bg-surface-1 p-s2">
        <ListRow
          label={t('guardianSettings.devices')}
          hint={t('guardianSettings.devicesHint')}
          icon={{ ios: 'ipad.and.iphone', android: 'devices', web: 'devices' }}
          onPress={() => onNavigate('/guardian/settings/devices')}
        />
        <ListRow
          label={t('guardianSettings.consents')}
          hint={t('guardianSettings.consentsHint')}
          icon={{ ios: 'checkmark.shield', android: 'verified_user', web: 'verified_user' }}
          onPress={() => onNavigate('/guardian/settings/consents')}
        />
      </View>
      <View style={card} className="gap-s1 rounded-card bg-surface-1 p-s2">
        <ListRow
          label={t('guardianSettings.guardianPin')}
          hint={t('guardianSettings.guardianPinHint')}
          icon={{ ios: 'lock', android: 'lock', web: 'lock' }}
          onPress={() => onNavigate('/guardian/settings/guardian-pin')}
        />
        <ListRow
          label={t('guardianSettings.setup')}
          hint={t('guardianSettings.setupHint')}
          icon={{ ios: 'checklist', android: 'checklist', web: 'checklist' }}
          onPress={() => {
            // Shown again even if storage fails: the flag only hides a panel.
            void store
              .setHidden(false)
              .catch(() => undefined)
              .then(() => onNavigate('/guardian'));
          }}
        />
      </View>
    </SettingsFrame>
  );
}
