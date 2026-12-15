import type { MaterialSummary } from '@tutoria/contracts';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { M1Api } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import { MaterialRow } from '@/components/materials/MaterialRow';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { PillRadioGroup } from '@/components/ui/PillRadioGroup';
import { useFamilyStudents } from '@/features/students/family-students';
import { colors } from '@/theme/tokens';

import { groupMaterials, groupOf, timeAgo } from './material-list';
import { isTakingLong, useMaterials, useStudentSubjects } from './materials-api';
import { nightSky } from '@/theme/effects';

export interface MaterialTabProps {
  onAddStudent: () => void;
  /** Opens the new-upload screen for the student shown. */
  onUpload: (studentId: string) => void;
  /** Opens a material (review or processing screen); rows are not pressable without it. */
  onOpen?: (material: MaterialSummary) => void;
  m1?: Pick<M1Api, 'listStudents'>;
  api?: M3Api;
  now?: () => number;
  /** The family's time zone for dates past a week; the device's when absent. */
  timeZone?: string;
}

/**
 * The guardian's Material tab (M03-R01): one student at a time, their materials grouped "Para
 * revisar", "Procesando", "Listos" and "Con problema", newest first. The list refreshes itself
 * while something is processing (M03-R08), from the same cache entry as the tab dot (M03-R02).
 */
export function MaterialTab({
  onAddStudent,
  onUpload,
  onOpen,
  m1,
  api,
  now,
  timeZone,
}: MaterialTabProps) {
  const { t } = useTranslation();
  const students = useFamilyStudents(m1 ? { api: m1 } : {});
  const [chosen, setChosen] = useState<string | null>(null);

  const list = students.data ?? [];
  const student = list.find(({ id }) => id === chosen) ?? list[0];

  return (
    <SafeAreaView edges={['top', 'left', 'right']} className="flex-1 bg-ground" style={nightSky}>
      <ScrollView contentContainerClassName="px-s4 py-s5 tablet:px-s5">
        {/* One readable column from tablet width up (design: max 720 px, FE-X-06). */}
        <View className="w-full gap-s4 tablet:mx-auto tablet:w-[720px]">
          <Text accessibilityRole="header" className="font-display text-title text-text">
            {t('nav.guardian.material')}
          </Text>
          {students.isPending ? (
            <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />
          ) : null}
          {students.isError ? (
            <View className="gap-s3">
              <Notice tone="error" message={t('materials.studentsError')} />
              <View className="self-start">
                <Button
                  variant="outline"
                  label={t('common.retry')}
                  onPress={() => void students.refetch()}
                />
              </View>
            </View>
          ) : null}
          {students.isSuccess && !student ? (
            <View className="gap-s3">
              <Notice message={t('materials.noStudents')} />
              <View className="self-start">
                <Button
                  variant="outline"
                  label={t('materials.addStudent')}
                  onPress={onAddStudent}
                />
              </View>
            </View>
          ) : null}
          {student && list.length > 1 ? (
            <PillRadioGroup
              label={t('materials.student')}
              options={list.map(({ id, displayName }) => ({ value: id, label: displayName }))}
              selected={student.id}
              onSelect={setChosen}
            />
          ) : null}
          {student ? (
            <Button
              label={t('materials.upload')}
              onPress={() => onUpload(student.id)}
              icon={
                <SymbolView
                  name={{ ios: 'plus', android: 'add', web: 'add' }}
                  size={20}
                  tintColor={colors['on-primary']}
                />
              }
            />
          ) : null}
          {student ? (
            <StudentMaterials
              key={student.id}
              studentId={student.id}
              name={student.displayName}
              onOpen={onOpen}
              api={api}
              now={now}
              timeZone={timeZone}
            />
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function StudentMaterials({
  studentId,
  name,
  onOpen,
  api,
  now = Date.now,
  timeZone,
}: {
  studentId: string;
  name: string;
  onOpen: ((material: MaterialSummary) => void) | undefined;
  api: M3Api | undefined;
  now: (() => number) | undefined;
  timeZone: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const options = api ? { api, now } : { now };
  const materials = useMaterials('guardian', studentId, options);
  const subjects = useStudentSubjects('guardian', studentId, options);

  if (materials.isPending) {
    return <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />;
  }
  if (materials.isError) {
    return (
      <View className="gap-s3">
        <Notice tone="error" message={t('materials.loadError')} />
        <View className="self-start">
          <Button
            variant="outline"
            label={t('common.retry')}
            onPress={() => void materials.refetch()}
          />
        </View>
      </View>
    );
  }
  const groups = groupMaterials(materials.data);
  if (groups.length === 0) return <Notice message={t('materials.empty', { name })} />;

  const subjectName = (id: string | null) =>
    subjects.data?.find((subject) => subject.id === id)?.nameEs ?? null;

  const ago = (iso: string) => {
    const when = timeAgo(iso, now());
    if (when.key === 'justNow') return t('materials.ago.justNow');
    if (when.key === 'date') {
      const date = new Intl.DateTimeFormat(i18n.language, {
        day: 'numeric',
        month: 'short',
        timeZone,
      }).format(new Date(when.iso));
      return t('materials.ago.date', { date });
    }
    return t(`materials.ago.${when.key}`, { count: when.count });
  };

  const describe = (material: MaterialSummary) => {
    const subject = subjectName(material.subjectId);
    const title = material.title ?? subject ?? t('materials.noSubject');
    if (groupOf(material) === 'processing') {
      const meta = isTakingLong(material, now())
        ? t('materials.takingLong')
        : t('materials.reading');
      return { title, meta };
    }
    const parts = [
      material.title && subject ? subject : null,
      t('materials.pages', { count: material.pageCount }),
      ago(material.createdAt),
    ];
    return { title, meta: parts.filter((part) => part !== null).join(' · ') };
  };

  return (
    <View className="gap-s5">
      {groups.map(({ group, items }) => (
        <View key={group} className="gap-s2">
          <Text
            accessibilityRole="header"
            className="font-sans-semibold text-caption uppercase tracking-[0.8px] text-text-2"
          >
            {t(`materials.groups.${group}`)}
          </Text>
          {items.map((material) => {
            const { title, meta } = describe(material);
            return (
              <MaterialRow
                key={material.id}
                kind={material.kind}
                group={group}
                title={title}
                meta={meta}
                {...(onOpen ? { onPress: () => onOpen(material) } : {})}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}
