import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { M1Api } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { useFamilyStudents } from '@/features/students/family-students';
import { useReduceMotion } from '@/lib/use-reduce-motion';
import { confirmDestructive, type ConfirmDestructive } from '@/platform/confirm';
import { nightSky } from '@/theme/effects';
import { colors } from '@/theme/tokens';

import { useMaterial } from './materials-api';
import { progressView, type ProgressView } from './upload-progress';
import { uploadQueue, useUploadState, type UploadQueue, type UploadState } from './upload-queue';

export interface UploadProgressProps {
  /** Back to the Material tab; the upload keeps going (M03-R07). */
  onGoToMaterial: () => void;
  /** The guardian's consents, when the AI processing consent is missing (M03-R18). */
  onConsents: () => void;
  /** Opens the review once the material is ready to review (M03-R09). */
  onReview?: (materialId: string) => void;
  queue?: UploadQueue;
  confirm?: ConfirmDestructive;
  now?: () => number;
  m1?: Pick<M1Api, 'listStudents'>;
  api?: M3Api;
}

/**
 * Uploading and processing, guardian (M03-R07, R08, R18): "Subiendo página 2 de 3" with a bar,
 * then "Procesando…" while the material is polled, until it is ready to review. The guardian may
 * leave at any time; a paused upload offers "Reintentar" from the first page not uploaded.
 */
export function UploadProgress({ queue = uploadQueue, ...props }: UploadProgressProps) {
  const state = useUploadState(queue);
  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <View className="flex-1 justify-center px-s4 tablet:items-center">
        <View className="w-full gap-s5 tablet:w-[520px]">
          {state.phase === 'done' ? (
            <Processing state={state} {...props} />
          ) : (
            <Status
              view={progressView(state, undefined, (props.now ?? Date.now)())}
              queue={queue}
              {...props}
            />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

type Done = Extract<UploadState, { phase: 'done' }>;

/** Once the material exists: its status, refetched every 3 s while it is processing (M03-R08). */
function Processing({
  state,
  now = Date.now,
  api,
  m1,
  onReview,
  ...props
}: { state: Done } & Omit<UploadProgressProps, 'queue'>) {
  const { t } = useTranslation();
  const material = useMaterial('guardian', state.material.id, api ? { api, now } : { now });
  const students = useFamilyStudents(m1 ? { api: m1 } : {});
  const name = students.data?.find(({ id }) => id === state.material.studentId)?.displayName;
  return (
    <>
      <Status
        view={progressView(state, material.data, now())}
        name={name}
        review={onReview ? () => onReview(state.material.id) : undefined}
        {...props}
      />
      {material.isError ? (
        <Notice tone="error" message={t('materialProgress.statusError')} />
      ) : null}
    </>
  );
}

function Heading({
  icon,
  text,
  tone = 'text',
}: {
  icon?: SymbolViewProps['name'];
  text: string;
  tone?: 'text' | 'progress' | 'danger';
}) {
  return (
    <View className="gap-s3">
      {icon ? (
        <SymbolView name={icon} size={40} tintColor={colors[tone]} accessibilityElementsHidden />
      ) : null}
      <Text accessibilityRole="header" className="font-display text-title text-text">
        {text}
      </Text>
    </View>
  );
}

const Hint = ({ text }: { text: string }) => (
  <Text className="font-sans text-body text-text-2">{text}</Text>
);

function ProgressBar({ percent, label }: { percent: number; label: string }) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      className="h-[10px] overflow-hidden rounded-full bg-surface-3"
    >
      <View className="h-full rounded-full bg-progress" style={{ width: `${percent}%` }} />
    </View>
  );
}

function Status({
  view,
  name,
  queue = uploadQueue,
  confirm = confirmDestructive,
  onGoToMaterial,
  onConsents,
  review,
}: { view: ProgressView; name?: string | undefined; review?: (() => void) | undefined } & Pick<
  UploadProgressProps,
  'queue' | 'confirm' | 'onGoToMaterial' | 'onConsents'
>) {
  const { t } = useTranslation();
  const reduceMotion = useReduceMotion();
  const leave = (
    <Button variant="outline" label={t('materialProgress.goToMaterial')} onPress={onGoToMaterial} />
  );

  async function discard() {
    const ok = await confirm({
      title: t('materialProgress.discardConfirm.title'),
      message: t('materialProgress.discardConfirm.message'),
      confirmLabel: t('materialProgress.discardConfirm.confirm'),
      cancelLabel: t('materialProgress.discardConfirm.cancel'),
    });
    if (!ok) return;
    await queue.discard();
    onGoToMaterial();
  }

  switch (view.kind) {
    case 'idle':
      return (
        <>
          <Hint text={t('materialProgress.idle')} />
          <Button label={t('materialProgress.goToMaterial')} onPress={onGoToMaterial} />
        </>
      );
    case 'uploading':
    case 'creating':
      return (
        <>
          <Heading
            text={
              view.kind === 'uploading'
                ? t('materialProgress.uploading', { current: view.current, total: view.total })
                : t('materialProgress.creating')
            }
          />
          <ProgressBar
            percent={view.kind === 'uploading' ? view.percent : 100}
            label={t('materialProgress.uploadingA11y', {
              percent: view.kind === 'uploading' ? view.percent : 100,
            })}
          />
          <Hint text={t('materialProgress.keepOpen')} />
          {leave}
        </>
      );
    case 'paused': {
      const resumable = view.reason === 'offline' || view.reason === 'failed';
      return (
        <>
          <Heading
            icon={
              view.reason === 'offline'
                ? { ios: 'wifi.slash', android: 'wifi_off', web: 'wifi_off' }
                : { ios: 'exclamationmark.circle', android: 'error', web: 'error' }
            }
            tone="danger"
            text={t(`materialProgress.pausedTitle.${view.reason}`)}
          />
          <View className="gap-s2">
            <Hint text={t(`materialProgress.paused.${view.reason}`)} />
            <Text className="text-secondary font-sans text-text-3">
              {t('materialProgress.uploaded', { count: view.uploaded, total: view.total })}
            </Text>
          </View>
          {resumable ? (
            <Button label={t('materialProgress.retry')} onPress={() => void queue.retry()} />
          ) : view.reason === 'consentRequired' ? (
            <Button label={t('materialProgress.consents')} onPress={onConsents} />
          ) : null}
          {view.reason === 'consentRequired' || resumable ? (
            leave
          ) : (
            <Button label={t('materialProgress.goToMaterial')} onPress={onGoToMaterial} />
          )}
          <Button
            variant="text"
            label={t('materialProgress.discard')}
            onPress={() => void discard()}
          />
        </>
      );
    }
    case 'processing':
      return (
        <>
          <View className="gap-s3">
            {reduceMotion ? (
              <SymbolView
                name={{ ios: 'hourglass', android: 'hourglass_top', web: 'hourglass_top' }}
                size={40}
                tintColor={colors.progress}
                accessibilityElementsHidden
              />
            ) : (
              <ActivityIndicator size="large" color={colors.progress} className="self-start" />
            )}
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {t('materialProgress.processing')}
            </Text>
          </View>
          <Hint
            text={t(
              view.takingLong ? 'materialProgress.takingLong' : 'materialProgress.processingHint',
            )}
          />
          {leave}
        </>
      );
    case 'review':
      return (
        <>
          <Heading
            icon={{ ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' }}
            tone="progress"
            text={t('materialProgress.review')}
          />
          <Hint
            text={
              name
                ? t('materialProgress.reviewHint', { name })
                : t('materialProgress.reviewHintNoName')
            }
          />
          {review ? (
            <>
              <Button label={t('materialProgress.reviewNow')} onPress={review} />
              {leave}
            </>
          ) : (
            <Button label={t('materialProgress.goToMaterial')} onPress={onGoToMaterial} />
          )}
        </>
      );
    case 'ready':
      return (
        <>
          <Heading
            icon={{ ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' }}
            tone="progress"
            text={t('materialProgress.ready')}
          />
          <Button label={t('materialProgress.goToMaterial')} onPress={onGoToMaterial} />
        </>
      );
    case 'failed':
      return (
        <>
          <Heading
            icon={{ ios: 'exclamationmark.circle', android: 'error', web: 'error' }}
            tone="danger"
            text={t('materialProgress.failed')}
          />
          <Hint text={t('materialProgress.failedHint')} />
          <Button label={t('materialProgress.goToMaterial')} onPress={onGoToMaterial} />
        </>
      );
  }
}
