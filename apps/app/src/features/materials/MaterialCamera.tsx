import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FrameGuide } from '@/components/materials/FrameGuide';
import { Button } from '@/components/ui/Button';
import { logger, type Logger } from '@/lib/logger';
import { confirmDestructive, type ConfirmDestructive } from '@/platform/confirm';
import { isDarkPhoto, type IsDarkPhoto } from '@/platform/photo-darkness';
import { deleteFile, type DeleteFile } from '@/platform/upload';
import { colors } from '@/theme/tokens';

import type { PickedPage } from './prepare-image';

type Photo = Extract<PickedPage, { kind: 'image' }>;

export interface MaterialCameraProps {
  /** Pages the tray still has room for (1-10). */
  maxPages: number;
  onDone: (pages: PickedPage[]) => void;
  onCancel: () => void;
  isDark?: IsDarkPhoto;
  confirm?: ConfirmDestructive;
  removeFile?: DeleteFile;
  openSettings?: () => void;
  log?: Logger;
  /** Student mode: the text says "tú" (M03-R16, R19). */
  student?: boolean;
}

/** A calm full-screen message on the camera stage with its way forward. */
function StageMessage({
  title,
  body,
  children,
}: {
  title?: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <SafeAreaView className="flex-1 bg-stage">
      <View className="flex-1 justify-center px-s4 tablet:items-center">
        <View className="w-full gap-s5 tablet:w-[480px]">
          <View className="gap-s3">
            {title ? (
              <Text accessibilityRole="header" className="font-display text-title text-text">
                {title}
              </Text>
            ) : null}
            <Text className="font-sans text-body text-text-2">{body}</Text>
          </View>
          {children}
        </View>
      </View>
    </SafeAreaView>
  );
}

/**
 * The in-app camera (M03-R05, R17): a page-frame guide, several pages in a row with a counter,
 * a dark-photo warning where exposure data exists, and "Listo (n)". Photos stay on the device
 * until the upload; discarded ones are deleted at once (M03-R20).
 */
export function MaterialCamera({
  maxPages,
  onDone,
  onCancel,
  isDark = isDarkPhoto,
  confirm = confirmDestructive,
  removeFile = deleteFile,
  openSettings = () => void Linking.openSettings(),
  log = logger,
  student = false,
}: MaterialCameraProps) {
  const { t } = useTranslation();
  const context = student ? 'student' : undefined;
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [dark, setDark] = useState<Photo | null>(null);

  const full = photos.length >= maxPages;
  const next = Math.min(photos.length + 1, maxPages);

  async function shoot() {
    if (!camera.current || busy || full || dark) return;
    setBusy(true);
    try {
      const shot = await camera.current.takePictureAsync({ quality: 1, exif: true });
      const photo: Photo = { kind: 'image', uri: shot.uri, width: shot.width, height: shot.height };
      if (await isDark({ ...photo, exif: shot.exif })) setDark(photo);
      else setPhotos((taken) => [...taken, photo]);
    } catch {
      log.event('materials.camera_capture_failed');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (photos.length > 0) {
      const discard = await confirm({
        title: t('materialCamera.discard.title'),
        message: t('materialCamera.discard.message', { count: photos.length, context }),
        confirmLabel: t('materialCamera.discard.confirm'),
        cancelLabel: t('materialCamera.discard.cancel'),
      });
      if (!discard) return;
      photos.forEach((photo) => void removeFile(photo.uri));
    }
    onCancel();
  }

  if (!permission) {
    return (
      <View className="flex-1 items-center justify-center bg-stage">
        <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />
      </View>
    );
  }
  if (!permission.granted) {
    const blocked = !permission.canAskAgain;
    return (
      <StageMessage
        title={t('materialCamera.permission.title')}
        body={
          blocked
            ? t('materialCamera.permission.deniedBody', { context })
            : t('materialCamera.permission.body')
        }
      >
        {blocked ? (
          Platform.OS === 'web' ? null : (
            <Button label={t('materialCamera.permission.settings')} onPress={openSettings} />
          )
        ) : (
          <Button
            label={t('materialCamera.permission.allow')}
            onPress={() => void requestPermission()}
          />
        )}
        <Button variant="outline" label={t('materialCamera.back')} onPress={onCancel} />
      </StageMessage>
    );
  }
  if (failed) {
    return (
      <StageMessage body={t('materialCamera.error', { context })}>
        <Button label={t('materialCamera.back')} onPress={onCancel} />
      </StageMessage>
    );
  }

  const last = photos.at(-1);
  return (
    <View className="flex-1 bg-stage">
      <CameraView
        ref={camera}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        facing="back"
        onCameraReady={() => setReady(true)}
        onMountError={() => {
          log.event('materials.camera_mount_failed');
          setFailed(true);
        }}
      />
      <SafeAreaView className="flex-1">
        <View className="items-center gap-s1 bg-stage/70 px-s4 py-s3">
          <Text accessibilityRole="header" className="font-sans-semibold text-body text-text">
            {full ? t('materialCamera.full') : t('materialCamera.guide', { n: next })}
          </Text>
          <Text className="text-secondary text-center font-sans text-text-2">
            {t('materialUpload.reminder', { context })}
          </Text>
        </View>
        <FrameGuide />
        <View className="flex-row items-center justify-between bg-stage/70 px-s4 py-s4">
          <View className="w-[112px] items-start">
            <Button
              variant="text"
              label={t('materialCamera.cancel')}
              onPress={() => void cancel()}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('materialCamera.shutter', { n: next })}
            accessibilityState={{ disabled: !ready || busy || full, busy }}
            disabled={!ready || busy || full || dark !== null}
            onPress={() => void shoot()}
            className={`h-[76px] w-[76px] items-center justify-center rounded-full border-4 ${
              !ready || full ? 'border-line' : 'border-text'
            }`}
          >
            {busy ? (
              <ActivityIndicator color={colors.text} />
            ) : (
              <View
                className={`h-[60px] w-[60px] rounded-full ${
                  !ready || full ? 'bg-surface-3' : 'bg-text active:bg-text-2'
                }`}
              />
            )}
          </Pressable>
          <View className="w-[112px] flex-row items-center justify-end gap-s2">
            {last ? (
              <Image
                accessibilityLabel={t('materialCamera.lastPhoto', { count: photos.length })}
                source={{ uri: last.uri }}
                contentFit="cover"
                style={{ width: 36, height: 48, borderRadius: 6 }}
              />
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('materialCamera.done', { count: photos.length })}
              accessibilityState={{ disabled: photos.length === 0 }}
              disabled={photos.length === 0}
              onPress={() => onDone(photos)}
              className={`min-h-tap justify-center rounded-full px-s3 ${
                photos.length === 0 ? 'bg-surface-3' : 'bg-primary active:bg-primary-press'
              }`}
            >
              <Text
                className={`font-sans-semibold text-secondary ${
                  photos.length === 0 ? 'text-text-2' : 'text-on-primary'
                }`}
              >
                {t('materialCamera.done', { count: photos.length })}
              </Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
      {dark ? (
        <View
          accessibilityViewIsModal
          className="absolute bottom-0 left-0 right-0 gap-s4 rounded-t-card bg-surface-1 px-s4 pb-s6 pt-s5"
        >
          <View className="flex-row items-center gap-s3">
            <Image
              source={{ uri: dark.uri }}
              contentFit="cover"
              style={{ width: 48, height: 64, borderRadius: 8 }}
              accessible={false}
            />
            <Text
              accessibilityRole="alert"
              className="flex-1 font-sans-semibold text-body text-text"
            >
              {t('materialCamera.dark.title')}
            </Text>
          </View>
          <Button
            label={t('materialCamera.dark.retake')}
            onPress={() => {
              void removeFile(dark.uri);
              setDark(null);
            }}
          />
          <Button
            variant="outline"
            label={t('materialCamera.dark.keep')}
            onPress={() => {
              setPhotos((taken) => [...taken, dark]);
              setDark(null);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}
