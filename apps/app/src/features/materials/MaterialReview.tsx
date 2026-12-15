import type { Material } from '@tutoria/contracts';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiFailure, type M1Api } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import { PillarEditor } from '@/components/materials/PillarEditor';
import { TopicChoice, type TopicMode } from '@/components/materials/TopicChoice';
import { WarningList } from '@/components/materials/WarningList';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { PillRadioGroup } from '@/components/ui/PillRadioGroup';
import { useFamilyStudents } from '@/features/students/family-students';
import { MaterialFailed } from './MaterialFailed';
import { logger, type Logger } from '@/lib/logger';
import { glassBar, nightSky } from '@/theme/effects';
import { colors } from '@/theme/tokens';

import {
  useConfirmMaterial,
  useMaterial,
  useStudentSubjects,
  useTopic,
  useTopics,
} from './materials-api';
import {
  blurryPages,
  confirmRequest,
  detectedPillars,
  suggestedPillars,
  topicPillars,
  type Pillar,
} from './review-form';

export interface MaterialDetailProps {
  materialId: string;
  onBack: () => void;
  /** After "Confirmar": the material moved to "Listos" (M03-AC04). */
  onConfirmed: () => void;
  /** "Volver a tomar" for a blurry page, once retaking exists (M03-R13, task 11). */
  onRetake?: (pageNumber: number) => void;
  /** "Subir de nuevo" for a failed material: a new upload for its student and subject (M03-R15). */
  onUploadAgain: (material: Pick<Material, 'studentId' | 'subjectId'>) => void;
  /** The guardian's consents, when the AI processing consent was missing (M03-R15). */
  onConsents: () => void;
  api?: M3Api;
  m1?: Pick<M1Api, 'listStudents'>;
  now?: () => number;
  log?: Logger;
}

const confirmKey = () =>
  `confirm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/**
 * One material, guardian (design route `guardian/material/[id]`): the review when it is
 * `needs_confirmation` (M03-R09..R12), otherwise a short state and the way back.
 */
export function MaterialDetail({ materialId, onBack, ...props }: MaterialDetailProps) {
  const { t } = useTranslation();
  const { api, now = Date.now } = props;
  const material = useMaterial('guardian', materialId, api ? { api, now } : { now });

  if (material.data?.status === 'needs_confirmation') {
    return (
      <Review
        material={material.data}
        fetchedAt={material.dataUpdatedAt}
        onUrlsExpired={() => void material.refetch()}
        onBack={onBack}
        {...props}
      />
    );
  }

  if (material.data?.status === 'failed') {
    return (
      <MaterialFailed
        material={material.data}
        onBack={onBack}
        onUploadAgain={props.onUploadAgain}
        onConsents={props.onConsents}
      />
    );
  }

  const status = material.data?.status;
  const message = material.isError
    ? t('materialReview.loadError')
    : status === 'ready'
      ? t('materialReview.ready')
      : status
        ? t('materialReview.processing')
        : null;

  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <View className="flex-1 justify-center gap-s4 px-s4 tablet:mx-auto tablet:w-[520px]">
        {material.isPending ? (
          <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />
        ) : null}
        {message ? <Notice tone={material.isError ? 'error' : 'info'} message={message} /> : null}
        {material.isError ? (
          <Button label={t('materialReview.retry')} onPress={() => void material.refetch()} />
        ) : null}
        <Button variant="outline" label={t('materialReview.back')} onPress={onBack} />
      </View>
    </SafeAreaView>
  );
}

function Review({
  material,
  fetchedAt,
  onUrlsExpired,
  onBack,
  onConfirmed,
  onRetake,
  api,
  m1,
  now = Date.now,
  log = logger,
}: Omit<MaterialDetailProps, 'materialId'> & {
  material: Material;
  fetchedAt: number;
  onUrlsExpired: () => void;
}) {
  const { t } = useTranslation();
  const detection = material.detection;
  const options = api ? { api } : {};

  const [subjectId, setSubjectId] = useState<string | null>(
    detection?.subjectId ?? material.subjectId ?? null,
  );
  const [mode, setMode] = useState<TopicMode | null>(null);
  const [topicId, setTopicId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState((detection?.topicTitle ?? '').slice(0, 120));
  const [edits, setEdits] = useState<Record<string, Pillar[]>>({});
  const attempt = useRef<{ key: string; body: string } | null>(null);

  const students = useFamilyStudents(m1 ? { api: m1 } : {});
  const name = students.data?.find(({ id }) => id === material.studentId)?.displayName;
  const subjects = useStudentSubjects('guardian', material.studentId, options);
  const topics = useTopics(material.studentId, subjectId, options);
  const topic = useTopic(mode === 'existing' ? topicId : null, options);
  const confirm = useConfirmMaterial(material.id, options);

  // Pillars are kept per topic choice, so going back and forth keeps the guardian's edits.
  const editKey = mode === 'new' ? 'new' : mode === 'existing' ? topicId : null;
  const base =
    editKey === 'new'
      ? detectedPillars(detection)
      : editKey && topic.data?.id === editKey
        ? topicPillars(topic.data)
        : null;
  const pillars = editKey ? (edits[editKey] ?? base) : null;
  const setPillars = (next: Pillar[]) => {
    if (editKey) setEdits((all) => ({ ...all, [editKey]: next }));
  };

  const proposal = detection?.proposal;
  const choice =
    mode === 'new'
      ? ({ kind: 'new' } as const)
      : mode === 'existing' && topicId
        ? ({ kind: 'existing', topicId } as const)
        : null;
  const body = confirmRequest({
    subjectId,
    choice,
    newTitle,
    pillars: pillars ?? [],
    templateTopicId: subjectId === detection?.subjectId ? detection?.templateTopicId : null,
  });

  function chooseSubject(id: string) {
    setSubjectId(id);
    // Topics belong to a subject: an existing topic of the old one no longer applies.
    setTopicId(null);
  }

  function submit() {
    if (!body || confirm.isPending) return;
    const json = JSON.stringify(body);
    // A retry of the same body reuses its key; a changed body is a new request.
    if (attempt.current?.body !== json) attempt.current = { key: confirmKey(), body: json };
    confirm.mutate(
      { body, idempotencyKey: attempt.current.key },
      {
        onSuccess: () => {
          log.event('materials.confirmed', {
            materialId: material.id,
            pillarCount: body.objectives.length,
            kind: body.newTopic !== undefined ? 'new_topic' : 'existing_topic',
          });
          onConfirmed();
        },
        onError: (error) =>
          log.event('materials.confirm_failed', {
            materialId: material.id,
            kind: error instanceof ApiFailure ? error.error.kind : 'unknown',
          }),
      },
    );
  }

  const confirmError =
    confirm.error instanceof ApiFailure && confirm.error.error.kind === 'offline'
      ? t('materialReview.confirmOffline')
      : confirm.isError
        ? t('materialReview.confirmError')
        : null;
  const subjectOptions = (subjects.data ?? []).filter(
    (subject) => subject.enrolled || subject.id === subjectId,
  );

  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      className="flex-1 bg-ground"
      style={nightSky}
    >
      <ScrollView contentContainerClassName="px-s4 pb-s5 pt-s4 tablet:px-s5">
        <View className="w-full gap-s5 tablet:mx-auto tablet:w-[960px]">
          <View className="self-start">
            <Button variant="text" label={t('materialReview.back')} onPress={onBack} />
          </View>
          <View className="gap-s2">
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {t('materialReview.title')}
            </Text>
            <Text className="font-sans text-body text-text-2">{t('materialReview.intro')}</Text>
          </View>

          <View className="gap-s5 tablet:flex-row tablet:items-start">
            <View className="gap-s4 tablet:w-[320px]">
              <PageStrip
                material={material}
                fetchedAt={fetchedAt}
                now={now}
                onUrlsExpired={onUrlsExpired}
              />
              <WarningList
                warnings={detection?.warnings ?? []}
                blurryPages={blurryPages(material)}
                onRetake={onRetake}
              />
            </View>

            <View className="gap-s5 tablet:flex-1">
              {subjects.isPending ? (
                <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />
              ) : (
                <PillRadioGroup
                  label={
                    subjectId ? t('materialReview.subject') : t('materialReview.chooseSubject')
                  }
                  options={subjectOptions.map(({ id, nameEs }) => ({ value: id, label: nameEs }))}
                  selected={subjectId}
                  onSelect={chooseSubject}
                />
              )}

              {subjectId ? (
                <TopicChoice
                  mode={mode}
                  onMode={setMode}
                  suggestedMode={proposal?.action === 'existing_topic' ? 'existing' : 'new'}
                  suggestedTopicId={
                    proposal?.action === 'existing_topic' && subjectId === detection?.subjectId
                      ? proposal.topicId
                      : null
                  }
                  topics={topics.data}
                  topicsLoading={topics.isPending}
                  topicsError={topics.isError}
                  topicId={topicId}
                  onTopic={setTopicId}
                  newTitle={newTitle}
                  onNewTitle={setNewTitle}
                />
              ) : null}

              {mode === 'existing' && topicId && topic.isPending ? (
                <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />
              ) : null}
              {mode === 'existing' && topicId && topic.isError ? (
                <Notice tone="error" message={t('materialReview.topicError')} />
              ) : null}

              {pillars ? (
                <PillarEditor
                  pillars={pillars}
                  suggestions={suggestedPillars(detection, pillars)}
                  studentName={name}
                  onRename={(key, title) =>
                    setPillars(pillars.map((p) => (p.key === key ? { ...p, title } : p)))
                  }
                  onRemove={(key) => setPillars(pillars.filter((p) => p.key !== key))}
                  onAdd={(pillar) =>
                    setPillars([
                      ...pillars,
                      pillar ?? {
                        key: `added-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
                        title: '',
                      },
                    ])
                  }
                />
              ) : null}
            </View>
          </View>
        </View>
      </ScrollView>

      <View style={glassBar} className="gap-s2 px-s4 py-s3 tablet:px-s5">
        <View className="w-full gap-s2 tablet:mx-auto tablet:w-[640px]">
          {confirmError ? <Notice tone="error" message={confirmError} /> : null}
          {!choice ? (
            <Text className="text-center font-sans text-caption text-text-2">
              {t('materialReview.confirmHint')}
            </Text>
          ) : null}
          <Button
            label={t('materialReview.confirm')}
            onPress={submit}
            disabled={!body || confirm.isPending}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

/**
 * The page thumbnails, blurry ones marked (M03-R12); tap to enlarge. Signed URLs last 10
 * minutes, so the material is refetched shortly before the first one expires (M03-R09).
 */
function PageStrip({
  material,
  fetchedAt,
  now,
  onUrlsExpired,
}: {
  material: Material;
  fetchedAt: number;
  now: () => number;
  onUrlsExpired: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(null);
  const blurry = new Set(blurryPages(material));
  const pages = [...material.pages].sort((a, b) => a.pageNumber - b.pageNumber);
  const total = pages.length;
  const soonest = Math.min(...pages.map((page) => Date.parse(page.urlExpiresAt)));
  const refreshAt = soonest - 30_000;

  useEffect(() => {
    // Data fetched after the refresh point already has the newest URLs the server gives.
    if (!Number.isFinite(refreshAt) || refreshAt <= fetchedAt) return;
    const timer = setTimeout(onUrlsExpired, Math.max(refreshAt - now(), 0));
    return () => clearTimeout(timer);
  }, [refreshAt, fetchedAt, now, onUrlsExpired]);

  const shown = pages.find((page) => page.pageNumber === open);

  return (
    <View className="gap-s2">
      <Text accessibilityRole="header" className="font-sans-semibold text-body text-text">
        {t('materialReview.pages')}
      </Text>
      <View className="flex-row flex-wrap gap-s2">
        {pages.map((page) => {
          const flagged = blurry.has(page.pageNumber);
          return (
            <Pressable
              key={page.pageNumber}
              accessibilityRole="imagebutton"
              accessibilityLabel={t(
                flagged ? 'materialReview.pageBlurryA11y' : 'materialReview.pageA11y',
                { n: page.pageNumber, total },
              )}
              onPress={() => setOpen(page.pageNumber)}
              className={`overflow-hidden rounded-control ${
                flagged ? 'border-[3px] border-reinforce' : 'border border-line'
              }`}
            >
              <Image
                source={{ uri: page.url }}
                style={{ width: 72, height: 96 }}
                contentFit="cover"
                accessible={false}
              />
              <View className="absolute bottom-0 left-0 right-0 flex-row items-center justify-center gap-s1 bg-stage/80 py-[2px]">
                {flagged ? (
                  <SymbolView
                    name={{ ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' }}
                    size={12}
                    tintColor={colors.reinforce}
                    accessibilityElementsHidden
                  />
                ) : null}
                <Text className="font-sans-semibold text-caption text-text">{page.pageNumber}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Modal
        visible={shown !== undefined}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(null)}
      >
        <SafeAreaView className="flex-1 bg-stage">
          <View className="flex-row justify-end px-s3 py-s2">
            <Button
              variant="text"
              label={t('materialReview.closePage')}
              onPress={() => setOpen(null)}
            />
          </View>
          {shown ? (
            <Image
              source={{ uri: shown.url }}
              style={{ flex: 1 }}
              contentFit="contain"
              accessibilityLabel={t('materialReview.pageA11y', { n: shown.pageNumber, total })}
            />
          ) : null}
        </SafeAreaView>
      </Modal>
    </View>
  );
}
