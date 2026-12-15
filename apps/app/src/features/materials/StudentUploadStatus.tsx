import * as Speech from 'expo-speech';
import { SymbolView } from 'expo-symbols';
import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProgressBar } from '@/components/materials/ProgressBar';
import { Button } from '@/components/ui/Button';
import { confirmDestructive, type ConfirmDestructive } from '@/platform/confirm';
import { nightSky } from '@/theme/effects';
import { colors } from '@/theme/tokens';

import { progressView } from './upload-progress';
import { uploadQueue, useUploadState, type UploadQueue } from './upload-queue';

const speakAloud = (text: string, language: string) => {
  void Speech.stop();
  Speech.speak(text, { language });
};

export interface StudentUploadStatusProps {
  onUploadAnother: () => void;
  onGoHome: () => void;
  /** `CONSENT_REQUIRED` in student mode: the blocked state (M03-R18, M01-R16). */
  onBlocked: () => void;
  queue?: UploadQueue;
  confirm?: ConfirmDestructive;
  speak?: (text: string, language: string) => void;
}

/**
 * Student upload, after "Subir" (M03-R16, design screen 6): the progress while the pages go up,
 * then "¡Listo! Tu encargado lo va a revisar". Processing and the review stay with the guardian:
 * nothing here leads to them (M03-AC07).
 */
export function StudentUploadStatus({
  onUploadAnother,
  onGoHome,
  onBlocked,
  queue = uploadQueue,
  confirm = confirmDestructive,
  speak = speakAloud,
}: StudentUploadStatusProps) {
  const { t, i18n } = useTranslation();
  const state = useUploadState(queue);
  // The time only matters for processing, which a student never sees.
  const view = progressView(state, undefined, 0);
  const blocked = view.kind === 'paused' && view.reason === 'consentRequired';

  useEffect(() => {
    if (blocked) onBlocked();
  }, [blocked, onBlocked]);

  const home = <Button variant="outline" label={t('materialStudent.goHome')} onPress={onGoHome} />;

  async function discard() {
    const ok = await confirm({
      title: t('materialStudent.discardConfirm.title'),
      message: t('materialStudent.discardConfirm.message'),
      confirmLabel: t('materialStudent.discardConfirm.confirm'),
      cancelLabel: t('materialStudent.discardConfirm.cancel'),
    });
    if (!ok) return;
    await queue.discard();
    onGoHome();
  }

  let body: ReactNode;
  if (state.phase === 'done') {
    const title = t('materialStudent.doneTitle');
    const text = t('materialStudent.doneBody');
    body = (
      <>
        <View className="items-center gap-s4">
          <View className="h-[96px] w-[96px] items-center justify-center rounded-full bg-progress">
            <SymbolView
              name={{ ios: 'checkmark', android: 'check', web: 'check' }}
              size={52}
              tintColor={colors['on-progress']}
              accessibilityElementsHidden
            />
          </View>
          <Text
            accessibilityRole="header"
            className="text-center font-cinematic text-title uppercase text-text"
          >
            {title}
          </Text>
          <Text className="text-center font-sans text-body text-text">{text}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('pinPad.listen')}
            onPress={() => speak(`${title} ${text}`, i18n.language)}
            className="min-h-tap flex-row items-center gap-s2 rounded-full border-2 border-line px-s3 active:bg-surface-2"
          >
            <SymbolView
              name={{ ios: 'speaker.wave.2.fill', android: 'volume_up', web: 'volume_up' }}
              size={18}
              tintColor={colors.text}
            />
            <Text className="text-secondary font-sans-semibold text-text">
              {t('pinPad.listen')}
            </Text>
          </Pressable>
        </View>
        <Button label={t('materialStudent.uploadAnother')} onPress={onUploadAnother} />
        {home}
      </>
    );
  } else if (view.kind === 'uploading' || view.kind === 'creating') {
    const percent = view.kind === 'uploading' ? view.percent : 100;
    body = (
      <>
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {view.kind === 'uploading'
            ? t('materialProgress.uploading', { current: view.current, total: view.total })
            : t('materialProgress.creating')}
        </Text>
        <ProgressBar percent={percent} label={t('materialProgress.uploadingA11y', { percent })} />
        <Text className="font-sans text-body text-text-2">{t('materialStudent.keepOpen')}</Text>
        {home}
      </>
    );
  } else if (view.kind === 'paused' && !blocked) {
    const resumable = view.reason === 'offline' || view.reason === 'failed';
    const reason =
      view.reason === 'offline' || view.reason === 'failed' || view.reason === 'rejected'
        ? view.reason
        : 'aiBudgetExceeded';
    body = (
      <>
        <View className="gap-s3">
          <SymbolView
            name={
              view.reason === 'offline'
                ? { ios: 'wifi.slash', android: 'wifi_off', web: 'wifi_off' }
                : { ios: 'exclamationmark.circle', android: 'error', web: 'error' }
            }
            size={40}
            tintColor={colors.danger}
            accessibilityElementsHidden
          />
          <Text accessibilityRole="header" className="font-display text-title text-text">
            {t(`materialStudent.paused.${reason}`)}
          </Text>
        </View>
        {resumable ? (
          <Button label={t('materialStudent.retry')} onPress={() => void queue.retry()} />
        ) : null}
        {home}
        <Button
          variant="text"
          label={t('materialStudent.discard')}
          onPress={() => void discard()}
        />
      </>
    );
  } else if (view.kind === 'idle') {
    body = (
      <>
        <Text className="font-sans text-body text-text-2">{t('materialStudent.idle')}</Text>
        <Button label={t('materialStudent.goHome')} onPress={onGoHome} />
      </>
    );
  } else {
    body = <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />;
  }

  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <View className="flex-1 justify-center px-s4 tablet:items-center">
        <View className="w-full gap-s5 tablet:w-[520px]">{body}</View>
      </View>
    </SafeAreaView>
  );
}
